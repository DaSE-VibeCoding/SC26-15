import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectDirectory = path.dirname(fileURLToPath(import.meta.url));
const profileKnowledgeDirectory = path.resolve(projectDirectory, "..", "knowledge", "profile");
const dynamicKnowledgeDirectory = path.resolve(projectDirectory, "..", "knowledge", "adjustment");

function readProfileKnowledge(fileName) {
  return fs.readFileSync(path.join(profileKnowledgeDirectory, fileName), "utf8");
}

function readDynamicKnowledge(fileName) {
  return fs.readFileSync(path.join(dynamicKnowledgeDirectory, fileName), "utf8");
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  env: {
    NUTRICHAT_PROFILE_CANTEEN_KNOWLEDGE: readProfileKnowledge("canteen-menu.md"),
    NUTRICHAT_PROFILE_TAKEOUT_KNOWLEDGE: readProfileKnowledge("takeout-menu.md"),
    NUTRICHAT_DYNAMIC_STRATEGY_KNOWLEDGE: readDynamicKnowledge("diet-strategy.md"),
    NUTRICHAT_DYNAMIC_CANTEEN_KNOWLEDGE: readDynamicKnowledge("canteen-menu.md"),
    NUTRICHAT_DYNAMIC_TAKEOUT_KNOWLEDGE: readDynamicKnowledge("takeout-menu.md")
  }
};

export default nextConfig;
