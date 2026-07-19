import { ACCESS_COOKIE_NAME, getAccessConfig, getAccessSession, getCookieValue } from "@/lib/access";
import { jsonResponse } from "@/lib/dify";

const DEFAULT_DAILY_LIMIT = 20;

type RateLimitRecord = {
  dateKey: string;
  count: number;
};

const dailyUsage = new Map<string, RateLimitRecord>();

function getChinaDateKey() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

function getClientIp(request: Request) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  );
}

function getDailyLimit() {
  const rawLimit = Number(process.env.NUTRICHAT_DAILY_API_LIMIT);

  return Number.isFinite(rawLimit) && rawLimit > 0 ? Math.floor(rawLimit) : DEFAULT_DAILY_LIMIT;
}

export async function enforceDailyApiLimit(request: Request) {
  const { cookieSecret, isConfigured } = getAccessConfig();

  if (!isConfigured) {
    return null;
  }

  const token = getCookieValue(request.headers.get("cookie"), ACCESS_COOKIE_NAME);
  const session = await getAccessSession(token, cookieSecret);

  if (!session || session.role === "admin") {
    return null;
  }

  const dateKey = getChinaDateKey();
  const clientIp = getClientIp(request);
  const usageKey = `${dateKey}:${clientIp}`;
  const current = dailyUsage.get(usageKey);
  const limit = getDailyLimit();
  const count = current?.dateKey === dateKey ? current.count : 0;

  if (count >= limit) {
    return jsonResponse(
      {
        ok: false,
        error: `今日体验次数已用完。普通访问每天最多调用 ${limit} 次，管理员访问不受限制。`
      },
      429
    );
  }

  dailyUsage.set(usageKey, {
    dateKey,
    count: count + 1
  });

  return null;
}
