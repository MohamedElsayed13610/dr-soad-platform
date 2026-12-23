// Two kinds of session live side by side in one browser (Phase R4): the student / admin one
// (cookies on /api/v1/auth, page /login) and the parent portal's own (cookies on
// /api/v1/parent/auth, page /parent/login). A request refreshes and signs in within its own kind.
// No runtime imports, so the unit tests can load it directly.

export interface SessionScope {
  /** Where a 401 is renewed (POST). */
  refreshPath: string;
  /** Where the browser goes when the session is over. */
  loginPage: string;
}

const STUDENT: SessionScope = { refreshPath: "/auth/refresh", loginPage: "/login" };
const PARENT: SessionScope = { refreshPath: "/parent/auth/refresh", loginPage: "/parent/login" };

/** The scope of an API path such as "/parent/overview?child_id=3" or "/me/dashboard". */
export function sessionScope(apiPath: string): SessionScope {
  return apiPath === "/parent" || apiPath.startsWith("/parent/") || apiPath.startsWith("/parent?") ? PARENT : STUDENT;
}

/** Endpoints whose 401 means "wrong details / no session", not "the access token expired". */
export const NO_REFRESH_PATHS: ReadonlySet<string> = new Set([
  "/auth/login",
  "/auth/refresh",
  "/auth/logout",
  "/parent/auth/login",
  "/parent/auth/refresh",
  "/parent/auth/logout",
]);
