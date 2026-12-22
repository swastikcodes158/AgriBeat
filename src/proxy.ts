import { NextResponse, type NextRequest } from "next/server";
import { canAccessAdminDashboard } from "@/lib/routing";
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/sessionCookie";

function isSecureRequest(request: NextRequest): boolean {
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) {
    return proto.split(",")[0].trim().toLowerCase() === "https";
  }
  return request.url.startsWith("https://");
}

function redirectToLoginAndClearCookie(request: NextRequest): NextResponse {
  const response = NextResponse.redirect(new URL("/", request.url));
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: isSecureRequest(request),
  });
  return response;
}

/**
 * Next.js 16 Proxy (replaces deprecated middleware.ts).
 * Enforces signed HttpOnly cookie authentication & RBAC on /admin, /field, and /api/admin/*.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isApiAdmin =
    pathname === "/api/admin" || pathname.startsWith("/api/admin/");
  const isAdminPage = pathname === "/admin" || pathname.startsWith("/admin/");

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  if (!session || session.access_status.trim().toLowerCase() !== "active") {
    if (isApiAdmin) {
      return NextResponse.json(
        { error: "Unauthorized: Valid active session required." },
        { status: 401 }
      );
    }
    return redirectToLoginAndClearCookie(request);
  }

  // RBAC: Only ZONAL_HEAD / ZH / ZM / ADMIN / TBM / SO_SA may access /admin or /api/admin/*
  if (isApiAdmin || isAdminPage) {
    if (!canAccessAdminDashboard(session.designation)) {
      if (isApiAdmin) {
        return NextResponse.json(
          { error: "Forbidden: Admin privileges required." },
          { status: 403 }
        );
      }
      return NextResponse.redirect(new URL("/field", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/field/:path*", "/api/admin/:path*"],
};
