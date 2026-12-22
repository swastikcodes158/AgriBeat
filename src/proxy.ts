import { NextResponse, type NextRequest } from "next/server";
import { canAccessAdminDashboard } from "@/lib/routing";
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/sessionCookie";

function redirectToLoginAndClearCookie(request: NextRequest): NextResponse {
  const response = NextResponse.redirect(new URL("/", request.url));
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: process.env.NODE_ENV === "production",
  });
  return response;
}

/**
 * Next.js 16 Proxy (replaces deprecated middleware.ts).
 * Enforces signed HttpOnly cookie authentication and RBAC before rendering /admin or /field.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  const session = await verifySessionToken(token);
  if (!session || session.access_status.trim().toLowerCase() !== "active") {
    return redirectToLoginAndClearCookie(request);
  }

  // RBAC: Only ZONAL_HEAD / ZH / ZM / ADMIN / TBM / SO_SA may access /admin
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    if (!canAccessAdminDashboard(session.designation)) {
      return NextResponse.redirect(new URL("/field", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/field/:path*"],
};
