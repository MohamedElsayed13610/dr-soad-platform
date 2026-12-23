import { expect, test, type Page } from "@playwright/test";
import { ADMIN, STUDENT } from "./support";

/**
 * PHASE-R R6: every main screen at 1280 and 390, light and dark. For each one the page must not
 * scroll sideways, must not log console errors, and its screenshot goes to
 * e2e/.artifacts/screens/<who>-<width>-<theme>-<page>.png for a look by eye.
 */

const SIZES = [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
] as const;
const THEMES = ["light", "dark"] as const;
const THEME_KEY = "ds-theme"; // lib/theme-script.ts THEME_STORAGE_KEY

const SCREENS = {
  public: ["/", "/login", "/parent/login"],
  admin: [
    "/admin", "/admin/students", "/admin/groups", "/admin/lessons", "/admin/exams", "/admin/bank", "/admin/live",
    "/admin/attendance", "/admin/reports", "/admin/announcements", "/admin/settings", "/admin/settings/appearance",
  ],
  student: ["/dashboard", "/lessons", "/live", "/exams", "/mistakes", "/analytics", "/notifications", "/profile"],
} as const;

type Who = keyof typeof SCREENS;

async function signIn(page: Page, who: Who) {
  if (who === "public") return;
  const account = who === "admin" ? ADMIN : STUDENT;
  await page.goto("/login");
  await page.locator("#identifier").fill(account.identifier);
  await page.locator("#password").fill(account.password);
  await page.getByRole("button", { name: "ادخل", exact: true }).click();
  await page.waitForURL(who === "admin" ? /\/admin$/ : /\/dashboard$/);
}

async function shoot(page: Page, who: Who, theme: (typeof THEMES)[number], width: number, path: string) {
  await page.goto(path);
  await page.getByRole("heading").first().waitFor();
  await page.waitForLoadState("networkidle");
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sideways, `${path} at ${width} (${theme}) scrolls sideways by ${sideways}px`).toBeLessThanOrEqual(0);
  const slug = path === "/" ? "home" : path.slice(1).replace(/\//g, "-");
  await page.screenshot({ path: `e2e/.artifacts/screens/${who}-${width}-${theme}-${slug}.png`, fullPage: true });
}

for (const who of Object.keys(SCREENS) as Who[]) {
  for (const theme of THEMES) {
    test(`${who} screens, ${theme}`, async ({ browser }) => {
      for (const size of SIZES) {
        const context = await browser.newContext({ viewport: size, colorScheme: theme, locale: "ar-EG" });
        await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [THEME_KEY, theme] as const);
        const page = await context.newPage();
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(String(e)));
        page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
        try {
          await signIn(page, who);
          for (const path of SCREENS[who]) {
            await test.step(`${path} at ${size.width}`, () => shoot(page, who, theme, size.width, path));
          }
          expect(await page.locator("html").getAttribute("data-theme")).toBe(theme);
          expect(errors, `console errors at ${size.width} (${theme})`).toEqual([]);
        } finally {
          await context.close();
        }
      }
    });
  }
}
