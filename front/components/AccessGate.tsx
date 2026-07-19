"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const ACCESS_HISTORY_KEY = "nutrichat_access_code_history";

export function AccessGate() {
  const router = useRouter();
  const [accessCode, setAccessCode] = useState("");
  const [status, setStatus] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [savedCodes, setSavedCodes] = useState<string[]>([]);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  useEffect(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(ACCESS_HISTORY_KEY) || "[]");
      if (Array.isArray(parsed)) {
        setSavedCodes(parsed.filter((item): item is string => typeof item === "string" && item.trim() !== ""));
      }
    } catch {
      setSavedCodes([]);
    }
  }, []);

  function rememberAccessCode(code: string) {
    const normalizedCode = code.trim();

    if (!normalizedCode) {
      return;
    }

    const nextCodes = [normalizedCode, ...savedCodes.filter((item) => item !== normalizedCode)].slice(0, 5);
    setSavedCodes(nextCodes);
    localStorage.setItem(ACCESS_HISTORY_KEY, JSON.stringify(nextCodes));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setStatus("");

    try {
      const response = await fetch("/api/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessCode, remember: true })
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };

      if (!response.ok || !data.ok) {
        setStatus(data.error || "访问码不正确，请检查后再试。");
        return;
      }

      rememberAccessCode(accessCode);
      setStatus("验证成功，正在进入 NutriChat...");
      router.push("/dashboard");
      router.refresh();
    } catch {
      setStatus("网络连接失败，请稍后重试。");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="access-gate" onSubmit={handleSubmit}>
      <label htmlFor="access-code">访问码</label>
      <div className="access-row">
        <div className="access-input-wrap">
          <input
            id="access-code"
            type="password"
            value={accessCode}
            onFocus={() => setIsHistoryOpen(savedCodes.length > 0)}
            onBlur={() => window.setTimeout(() => setIsHistoryOpen(false), 120)}
            onChange={(event) => setAccessCode(event.target.value)}
            placeholder="请输入演示访问码"
            autoComplete="current-password"
            name="nutrichat-access-code"
            required
          />
          {isHistoryOpen && savedCodes.length > 0 ? (
            <div className="access-history" role="listbox" aria-label="历史访问码">
              {savedCodes.map((code, index) => (
                <button
                  type="button"
                  key={`${code}-${index}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    setAccessCode(code);
                    setIsHistoryOpen(false);
                  }}
                >
                  <span>已保存访问码 {index + 1}</span>
                  <strong>{code.length > 4 ? `•••• ${code.slice(-4)}` : "••••"}</strong>
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "验证中..." : "进入 NutriChat"}
        </button>
      </div>
      <p>{status || "用于课程展示和小范围体验。"}</p>
    </form>
  );
}
