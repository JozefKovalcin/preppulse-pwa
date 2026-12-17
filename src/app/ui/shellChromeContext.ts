import { createContext, useContext, useSyncExternalStore } from "react";

export const DESKTOP_MEDIA_QUERY = "(min-width: 960px)";

function subscribeDesktopQuery(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const query = window.matchMedia(DESKTOP_MEDIA_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getDesktopSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
}

export function useIsDesktopViewport(): boolean {
  return useSyncExternalStore(
    subscribeDesktopQuery,
    getDesktopSnapshot,
    () => false
  );
}

export interface ShellChromeContextValue {
  hasAppShell: boolean;
  isDesktop: boolean;
  effectiveTheme: "light" | "dark";
  toggleTheme(): void;
}

export const ShellChromeContext = createContext<ShellChromeContextValue>({
  hasAppShell: false,
  isDesktop: false,
  effectiveTheme: "light",
  toggleTheme: () => {}
});

export function useShellChrome(): ShellChromeContextValue {
  return useContext(ShellChromeContext);
}
