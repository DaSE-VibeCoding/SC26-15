import { NextResponse } from "next/server";
import { ACCESS_COOKIE_NAME, ACCESS_MAX_AGE_SECONDS, createAccessToken, getAccessConfig } from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AccessRequest = {
  accessCode?: string;
  remember?: boolean;
};

export async function POST(request: Request) {
  const { accessCode, adminAccessCode, cookieSecret, isConfigured } = getAccessConfig();

  if (!isConfigured) {
    return NextResponse.json(
      {
        ok: false,
        error: "访问码环境变量未配置，请先设置 NUTRICHAT_ACCESS_CODE 和 NUTRICHAT_ACCESS_COOKIE_SECRET。"
      },
      { status: 500 }
    );
  }

  const body = (await request.json()) as AccessRequest;
  const isVisitor = body.accessCode === accessCode;
  const isAdmin = Boolean(adminAccessCode && body.accessCode === adminAccessCode);

  if (!body.accessCode || (!isVisitor && !isAdmin)) {
    return NextResponse.json({ ok: false, error: "访问码不正确，请检查后再试。" }, { status: 401 });
  }

  const token = await createAccessToken(cookieSecret, isAdmin ? "admin" : "visitor");
  const response = NextResponse.json({ ok: true });
  const shouldRemember = body.remember !== false;

  response.cookies.set({
    name: ACCESS_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: shouldRemember ? ACCESS_MAX_AGE_SECONDS : 60 * 60 * 24
  });

  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });

  response.cookies.set({
    name: ACCESS_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0
  });

  return response;
}
