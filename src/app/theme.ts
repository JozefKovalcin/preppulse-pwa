import type { NutritionPhase, ThemePreference } from "../domain/types";

export const THEME_STORAGE_KEY = "preppulse-theme";

export const LIGHT_THEME_COLOR = "#E8E3D9";
export const DARK_THEME_COLOR = "#141413";

export function readStoredTheme(storage: Storage = localStorage): ThemePreference {
  try {
    const raw = storage.getItem(THEME_STORAGE_KEY);
    if (raw === "dark" || raw === "light" || raw === "system") return raw;
  } catch {
    // fallback to default warm light paper mode
  }
  return "light";
}

export function saveStoredTheme(
  theme: ThemePreference,
  storage: Storage = localStorage
): void {
  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore quota/private-mode errors
  }
}

export function resolveEffectiveTheme(theme: ThemePreference): "dark" | "light" {
  if (theme === "dark" || theme === "light") return theme;
  if (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  ) {
    return "dark";
  }
  return "light";
}

export function applyThemeAndPhase(
  theme: ThemePreference,
  phase: NutritionPhase = "cut"
): void {
  if (typeof document === "undefined") return;
  const effective = resolveEffectiveTheme(theme);
  document.documentElement.dataset.theme = effective;
  document.documentElement.dataset.phase = phase;
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute(
      "content",
      effective === "dark" ? DARK_THEME_COLOR : LIGHT_THEME_COLOR
    );
  }
}
