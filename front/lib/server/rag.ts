import fs from "node:fs/promises";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

export type RagHit = {
  source: string;
  chunkId: string;
  score: number;
  text: string;
};

export type KnowledgeFile = {
  source: string;
  pathSegments: string[];
  embeddedContent?: string;
};

export type RagRetrievalOptions = {
  topK?: number;
  goal?: string;
  mealStyle?: string;
  foodRestrictions?: string;
};

type KnowledgeChunk = {
  source: string;
  chunkId: string;
  title: string;
  text: string;
  tokens: string[];
};

export const PROFILE_KNOWLEDGE_FILES: KnowledgeFile[] = [
  {
    source: "knowledge/profile/canteen-menu.md",
    pathSegments: ["knowledge", "profile", "canteen-menu.md"],
    embeddedContent: process.env.NUTRICHAT_PROFILE_CANTEEN_KNOWLEDGE
  },
  {
    source: "knowledge/profile/takeout-menu.md",
    pathSegments: ["knowledge", "profile", "takeout-menu.md"],
    embeddedContent: process.env.NUTRICHAT_PROFILE_TAKEOUT_KNOWLEDGE
  }
];

const chunkCache = new Map<string, Promise<KnowledgeChunk[]>>();

const IMPORTANT_PHRASES = [
  "减脂",
  "增肌",
  "维持",
  "食堂",
  "外卖",
  "便利店",
  "高蛋白",
  "少油",
  "少汁",
  "清淡",
  "主食",
  "蔬菜",
  "早餐",
  "午餐",
  "晚餐",
  "加餐",
  "训练",
  "恢复",
  "预算",
  "省钱"
];

function unique<T>(values: T[]) {
  return Array.from(new Set(values));
}

function tokenize(value: string) {
  const normalized = value.toLowerCase().replace(/\s+/g, " ");
  const tokens: string[] = [];

  for (const word of normalized.match(/[a-z0-9]+(?:\.[0-9]+)?/g) || []) {
    tokens.push(word);
  }

  for (const sequence of normalized.match(/[\u3400-\u9fff]+/g) || []) {
    if (sequence.length <= 5) {
      tokens.push(sequence);
    }

    for (const size of [2, 3]) {
      for (let index = 0; index <= sequence.length - size; index += 1) {
        tokens.push(sequence.slice(index, index + size));
      }
    }
  }

  for (const phrase of IMPORTANT_PHRASES) {
    if (normalized.includes(phrase)) {
      tokens.push(phrase);
    }
  }

  return tokens;
}

function splitMarkdownByHeading(markdown: string, source: string) {
  return markdown
    .split(/(?=^##\s+)/gm)
    .map((text) => text.trim())
    .filter((text) => text.startsWith("## "))
    .map((text, index): KnowledgeChunk => {
      const title = text.match(/^##\s+(.+)$/m)?.[1]?.trim() || `chunk-${index + 1}`;
      return {
        source,
        chunkId: `${path.basename(source, ".md")}-${index + 1}`,
        title,
        text,
        tokens: tokenize(text)
      };
    });
}

async function pathExists(filePath: string) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function resolveKnowledgePath(pathSegments: string[]) {
  const candidates = unique(
    [
      process.cwd(),
      path.resolve(process.cwd(), ".."),
      path.resolve(process.cwd(), "../.."),
      process.env.INIT_CWD || ""
    ]
      .filter(Boolean)
      .map((root) => path.join(root, ...pathSegments))
  );

  for (const candidate of candidates) {
    if (await pathExists(candidate)) {
      return candidate;
    }
  }

  throw new Error(`knowledge_file_not_found:${pathSegments.join("/")}`);
}

async function loadKnowledgeFile(file: KnowledgeFile) {
  const cacheKey = file.pathSegments.join("/");
  const cached = chunkCache.get(cacheKey);

  if (cached) {
    return cached;
  }

  const loading = (async () => {
    if (file.embeddedContent?.trim()) {
      return splitMarkdownByHeading(file.embeddedContent, file.source);
    }

    const filePath = await resolveKnowledgePath(file.pathSegments);
    const markdown = await fs.readFile(filePath, "utf8");
    return splitMarkdownByHeading(markdown, file.source);
  })();

  chunkCache.set(cacheKey, loading);

  try {
    return await loading;
  } catch (error) {
    chunkCache.delete(cacheKey);
    throw error;
  }
}

function countTokens(tokens: string[]) {
  const counts = new Map<string, number>();
  for (const token of tokens) {
    counts.set(token, (counts.get(token) || 0) + 1);
  }
  return counts;
}

function extractRestrictionTerms(value: string) {
  return unique(
    value
      .replace(/乳糖不耐受?/g, "牛奶 奶制品")
      .replace(/海鲜过敏/g, "海鲜 鱼 虾")
      .replace(/不吃|不喝|不喜欢|忌口|过敏|避免|无/g, " ")
      .split(/[\s,，、/；;]+/)
      .map((item) => item.trim())
      .filter((item) => item.length >= 1)
  );
}

function getDocumentFrequency(chunks: KnowledgeChunk[]) {
  const frequency = new Map<string, number>();

  for (const chunk of chunks) {
    for (const token of unique(chunk.tokens)) {
      frequency.set(token, (frequency.get(token) || 0) + 1);
    }
  }

  return frequency;
}

function getContextBoost(chunk: KnowledgeChunk, options: RagRetrievalOptions) {
  const mealStyle = options.mealStyle || "";
  const goal = options.goal || "";
  const text = chunk.text;
  let boost = 0;

  if (mealStyle.includes("食堂") && chunk.source.includes("食堂")) {
    boost += 1.2;
  }

  if ((mealStyle.includes("外卖") || mealStyle.includes("便利店")) && chunk.source.includes("外卖")) {
    boost += 1.2;
  }

  if (goal.includes("减脂")) {
    if (/是否适合减脂：(很适合|较适合|适合)/.test(text)) boost += 1;
    if (/是否适合减脂：(不适合|不太适合)/.test(text)) boost -= 1.5;
  }

  if (goal.includes("增肌")) {
    if (/是否适合增肌：(很适合|较适合|适合)/.test(text)) boost += 1;
    if (/是否适合增肌：(不适合|不太适合)/.test(text)) boost -= 1;
  }

  const restrictions = extractRestrictionTerms(options.foodRestrictions || "");
  for (const restriction of restrictions) {
    if (text.includes(restriction)) {
      boost -= 2.5;
    }
  }

  return boost;
}

export async function retrieveMarkdownKnowledge(
  query: string,
  files: KnowledgeFile[],
  options: RagRetrievalOptions = {}
): Promise<RagHit[]> {
  const chunks = (await Promise.all(files.map(loadKnowledgeFile))).flat();
  if (!chunks.length) {
    return [];
  }

  const queryTokens = tokenize(query);
  const queryCounts = countTokens(queryTokens);
  const documentFrequency = getDocumentFrequency(chunks);
  const averageDocumentLength = chunks.reduce((sum, chunk) => sum + chunk.tokens.length, 0) / chunks.length;
  const k1 = 1.5;
  const b = 0.75;

  const hits = chunks.map((chunk) => {
    const tokenCounts = countTokens(chunk.tokens);
    let score = 0;

    for (const [token, queryFrequency] of queryCounts) {
      const termFrequency = tokenCounts.get(token) || 0;
      if (!termFrequency) continue;

      const documentsWithTerm = documentFrequency.get(token) || 0;
      const inverseDocumentFrequency = Math.log(1 + (chunks.length - documentsWithTerm + 0.5) / (documentsWithTerm + 0.5));
      const lengthNormalization =
        termFrequency + k1 * (1 - b + b * (chunk.tokens.length / Math.max(averageDocumentLength, 1)));
      score +=
        inverseDocumentFrequency * ((termFrequency * (k1 + 1)) / lengthNormalization) * Math.min(queryFrequency, 3);
    }

    if (query.includes(chunk.title)) {
      score += 2;
    }

    score += getContextBoost(chunk, options);

    return {
      source: chunk.source,
      chunkId: chunk.chunkId,
      score: Math.round(score * 1_000_000) / 1_000_000,
      text: chunk.text
    } satisfies RagHit;
  });

  return hits
    .filter((hit) => hit.score > 0)
    .sort((left, right) => right.score - left.score || left.chunkId.localeCompare(right.chunkId))
    .slice(0, Math.max(1, options.topK || 6));
}

export function buildProfileRetrievalQuery(input: {
  goal: string;
  targetCalories: number;
  activityLevel: string;
  mealStyle?: string;
  dietPreference?: string;
  foodRestrictions?: string;
}) {
  return [
    input.goal,
    `${input.targetCalories}千卡`,
    input.activityLevel,
    input.mealStyle,
    input.dietPreference,
    input.foodRestrictions,
    "早餐 午餐 晚餐 加餐",
    "蛋白质 主食 蔬菜 真实菜品 替代方案"
  ]
    .filter(Boolean)
    .join(" ");
}

export async function retrieveProfileKnowledge(
  query: string,
  options: RagRetrievalOptions = {}
) {
  return retrieveMarkdownKnowledge(query, PROFILE_KNOWLEDGE_FILES, options);
}

export type RagLibrary = "profile" | "dynamic";

type LibraryDocument = {
  source: string;
  chunkId: string;
  text: string;
  terms: string[];
};

const libraryPaths: Record<RagLibrary, string[]> = {
  profile: ["knowledge", "profile"],
  dynamic: ["knowledge", "adjustment"]
};

const embeddedDynamicKnowledge = [
  {
    source: "diet-strategy.md",
    content: process.env.NUTRICHAT_DYNAMIC_STRATEGY_KNOWLEDGE
  },
  {
    source: "canteen-menu.md",
    content: process.env.NUTRICHAT_DYNAMIC_CANTEEN_KNOWLEDGE
  },
  {
    source: "takeout-menu.md",
    content: process.env.NUTRICHAT_DYNAMIC_TAKEOUT_KNOWLEDGE
  }
];

let cachedLibraryDocuments: Partial<Record<RagLibrary, LibraryDocument[]>> = {};

function findProjectRoot(library: RagLibrary) {
  const relativeDirectory = libraryPaths[library];
  const candidates = [
    process.cwd(),
    path.resolve(process.cwd(), ".."),
    path.resolve(process.cwd(), "../.."),
    process.env.INIT_CWD || ""
  ].filter(Boolean);

  return unique(candidates).find((candidate) => {
    try {
      readdirSync(path.join(candidate, ...relativeDirectory));
      return true;
    } catch {
      return false;
    }
  });
}

function tokenizeLibraryText(text: string) {
  const chineseTerms = text.match(/[\u4e00-\u9fff]{2,}/g) ?? [];
  const latinTerms = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const terms = new Set<string>([...chineseTerms, ...latinTerms]);

  for (const term of chineseTerms) {
    for (let index = 0; index < term.length - 1; index += 1) {
      terms.add(term.slice(index, index + 2));
    }
  }

  return [...terms];
}

function chunkLibraryMarkdown(source: string, content: string) {
  return content
    .split(/(?=^#{1,3}\s)/m)
    .map((section) => section.trim())
    .filter(Boolean)
    .map((text, index): LibraryDocument => ({
      source,
      chunkId: `${source}-${index + 1}`,
      text,
      terms: tokenizeLibraryText(text)
    }));
}

function loadLibraryDocuments(library: RagLibrary) {
  if (cachedLibraryDocuments[library]) {
    return cachedLibraryDocuments[library] ?? [];
  }

  if (library === "dynamic") {
    const embeddedDocuments = embeddedDynamicKnowledge
      .filter((file): file is { source: string; content: string } => Boolean(file.content?.trim()))
      .flatMap((file) => chunkLibraryMarkdown(file.source, file.content));

    if (embeddedDocuments.length) {
      cachedLibraryDocuments[library] = embeddedDocuments;
      return embeddedDocuments;
    }
  }

  const root = findProjectRoot(library);
  if (!root) {
    cachedLibraryDocuments[library] = [];
    return [];
  }

  const directory = path.join(root, ...libraryPaths[library]);
  const documents = readdirSync(directory)
    .filter((file) => file.endsWith(".md"))
    .flatMap((file) => chunkLibraryMarkdown(file, readFileSync(path.join(directory, file), "utf8")));

  cachedLibraryDocuments[library] = documents;
  return documents;
}

/**
 * Synchronous token-overlap retrieval used by the dynamic adjustment engine.
 * The profile engine retains its richer asynchronous BM25-style retrieval
 * above; both APIs share this module so the two backend PRs can coexist.
 */
export function retrieveKnowledge(library: RagLibrary, query: string, topK = 3): RagHit[] {
  const queryTerms = tokenizeLibraryText(query);
  if (!queryTerms.length) {
    return [];
  }

  const querySet = new Set(queryTerms);
  return loadLibraryDocuments(library)
    .map((document) => {
      const overlap = document.terms.filter((term) => querySet.has(term)).length;
      const score = overlap / Math.sqrt(Math.max(document.terms.length, 1) * querySet.size);
      return {
        source: document.source,
        chunkId: document.chunkId,
        score,
        text: document.text
      };
    })
    .filter((hit) => hit.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, topK);
}

export function resetRagCacheForTest() {
  cachedLibraryDocuments = {};
}
