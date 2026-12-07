import type { NutritionPhase, ThemePreference } from "../domain/types";

export const THEME_STORAGE_KEY = "preppulse-theme";

export function readStoredTheme(storage: Storage = localStorage): ThemePreference {
  try {
    const raw = storage.getItem(THEME_STORAGE_KEY);
    if (raw === "dark" || raw === "light" || raw === "system") return raw;
  } catch {
    // fallback to dark default matching reference design
  }
  return "dark";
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
    window.matchMedia("(prefers-color-scheme: light)").matches
  ) {
    return "light";
  }
  return "dark";
}

export function applyThemeAndPhase(
  theme: ThemePreference,
  phase: NutritionPhase = "cut"
): void {
  if (typeof document === "undefined") return;
  const effective = resolveEffectiveTheme(theme);
  document.documentElement.dataset.theme = effective;
  document.documentElement.dataset.phase = phase;
}
