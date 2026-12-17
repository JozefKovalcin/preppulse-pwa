import { Moon, Sun } from "lucide-react";
import { useState } from "react";
import {
  applyThemeAndPhase,
  readStoredTheme,
  resolveEffectiveTheme,
  saveStoredTheme
} from "../theme";
import { SyncBadge } from "./SyncBadge";
import { useShellChrome } from "./shellChromeContext";

interface ThemeToggleProps {
  effectiveTheme: "light" | "dark";
  onToggle(): void;
  compact?: boolean;
}

export function ThemeToggle({
  effectiveTheme,
  onToggle,
  compact = false
}: ThemeToggleProps) {
  const isDark = effectiveTheme === "dark";
  const nextLabel = isDark
    ? "Prepnúť na svetlý režim"
    : "Prepnúť na tmavý režim";

  return (
    <button
      type="button"
      className={compact ? "theme-toggle theme-toggle-compact" : "theme-toggle"}
      aria-label={nextLabel}
      title={nextLabel}
      onClick={onToggle}
    >
      {isDark ? (
        <Sun size={16} aria-hidden="true" />
      ) : (
        <Moon size={16} aria-hidden="true" />
      )}
      {!compact && <span>Režim: {isDark ? "Tmavý" : "Svetlý"}</span>}
    </button>
  );
}

export function MobileHeaderTools() {
  const { hasAppShell, isDesktop, effectiveTheme, toggleTheme } = useShellChrome();
  const [standaloneTheme, setStandaloneTheme] = useState<"light" | "dark">(() =>
    resolveEffectiveTheme(readStoredTheme())
  );

  if (hasAppShell && isDesktop) {
    return null;
  }

  const activeTheme = hasAppShell ? effectiveTheme : standaloneTheme;
  const handleToggle = hasAppShell
    ? toggleTheme
    : () => {
        const next = activeTheme === "dark" ? "light" : "dark";
        saveStoredTheme(next);
        applyThemeAndPhase(next);
        setStandaloneTheme(next);
      };

  return (
    <div className="mobile-header-tools">
      <SyncBadge />
      <ThemeToggle
        effectiveTheme={activeTheme}
        onToggle={handleToggle}
        compact
      />
    </div>
  );
}
