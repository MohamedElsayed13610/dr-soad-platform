import { NextResponse, type NextRequest } from "next/server";

/**
 * Route guard only (docs/ARCHITECTURE.md §6.1). Redirects anonymous users to /login, admins to
 * /admin, students to /dashboard. The parent portal (/parent/*) has its own session cookie and its
 * own login page, /parent/login (Phase R4). The backend enforces every real permission itself on
 * every request — this never grants access, it only avoids a flash of the wrong shell.
 *
 * The access-token JWT is read without verifying its signature (this runs on the edge and never
 * makes a trust decision from it) — just enough to know the role for routing.
 */

const PUBLIC_PATHS = ["/", "/login", "/parent/login"];

function decodeRole(token: string): "admin" | "student" | "parent" | null {
  try {
    const [, payload] = token.split(".");
    if (!payload) return null;
    const json = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return json.role === "admin" || json.role === "student" || json.role === "parent" ? json.role : null;
  } catch {
    return null;
  }
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_PATHS.includes(pathname) || pathname.startsWith("/api") || pathname.startsWith("/_next")) {
    return NextResponse.next();
  }

  if (pathname === "/parent" || pathname.startsWith("/parent/")) {
    const parentToken = request.cookies.get("parent_access_token")?.value;
    if ((parentToken ? decodeRole(parentToken) : null) !== "parent") {
      return NextResponse.redirect(new URL("/parent/login", request.url));
    }
    return NextResponse.next();
  }

  const token = request.cookies.get("access_token")?.value;
  const role = token ? decodeRole(token) : null;

  if (!role) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }
  if (role === "parent") {
    // A session left by the old parent login (phone + password): parents sign in on their page now.
    return NextResponse.redirect(new URL("/parent/login", request.url));
  }
  if (role === "admin" && !pathname.startsWith("/admin") && pathname !== "/change-password") {
    return NextResponse.redirect(new URL("/admin", request.url));
  }
  if (role === "student" && pathname.startsWith("/admin")) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  return NextResponse.next();
}

// Static files in public/ (the landing photo, icons) are never routed: a logged-out visitor on
// the landing page must be able to load /dr-soad.png without being redirected to /login.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:png|jpe?g|svg|webp|ico)$).*)"],
};
