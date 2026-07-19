import { NextRequest, NextResponse } from "next/server";
import { ACCESS_COOKIE_NAME, getAccessConfig, verifyAccessToken } from "@/lib/access";

function unauthorizedResponse(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ ok: false, error: "请先输入访问码后再使用 NutriChat。" }, { status: 401 });
  }

  const redirectUrl = request.nextUrl.clone();
  redirectUrl.pathname = "/";
  redirectUrl.searchParams.set("access", "required");

  return NextResponse.redirect(redirectUrl);
}

export async function middleware(request: NextRequest) {
  const { cookieSecret, isConfigured } = getAccessConfig();
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const isAllowed = isConfigured && (await verifyAccessToken(token, cookieSecret));

  if (!isAllowed) {
    return unauthorizedResponse(request);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/adjustment/:path*",
    "/progress/:path*",
    "/nutrition/:path*",
    "/profile/:path*",
    "/api/profile-plan/:path*",
    "/api/dynamic-adjust/:path*"
  ]
};
