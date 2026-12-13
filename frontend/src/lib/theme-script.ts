// Runs before paint (inlined in <head>) so there is no flash of the wrong theme.
// 1. Light/dark: a per-viewer localStorage preference (students may switch only this — SPEC §2);
//    without one, globals.css follows the OS setting.
// 2. Colour theme: the CSS variables BrandingEffect cached on the last visit, so a returning
//    visitor never sees the default plum flash before /public/branding answers.
// Wrapped in try/catch: must never throw in a private window or when storage is blocked.
export const THEME_STORAGE_KEY = "ds-theme";
export const BRAND_VARS_STORAGE_KEY = "ds-brand-vars";

export const themeBootstrapScript = `
(function () {
  try {
    var root = document.documentElement;
    var stored = localStorage.getItem("${THEME_STORAGE_KEY}");
    if (stored === "light" || stored === "dark") {
      root.setAttribute("data-theme", stored);
    }
    var vars = JSON.parse(localStorage.getItem("${BRAND_VARS_STORAGE_KEY}") || "null");
    if (vars && typeof vars === "object") {
      for (var k in vars) {
        if (k.indexOf("--") === 0 && /^#[0-9a-fA-F]{6}$/.test(vars[k])) root.style.setProperty(k, vars[k]);
      }
    }
  } catch (e) {}
})();
`;
