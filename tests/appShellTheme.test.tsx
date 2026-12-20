import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/app/App";
import {
  applyThemeAndPhase,
  readStoredTheme,
  saveStoredTheme
} from "../src/app/theme";
import { AuthGate } from "../src/app/ui/AuthGate";
import { ToastProvider } from "../src/app/ui/Toast";
import { useToast } from "../src/app/ui/toastContext";

function ToastTrigger() {
  const { showToast } = useToast();
  return (
    <button type="button" onClick={() => showToast("Záznam bol uložený ✓")}>
      Spustiť toast
    </button>
  );
}

describe("PrepPulse theme & phase attributes", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-phase");
  });

  it("defaults to warm light paper mode and persists dark/light switches to localStorage", () => {
    expect(readStoredTheme()).toBe("light");

    applyThemeAndPhase("dark", "cut");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.dataset.phase).toBe("cut");

    applyThemeAndPhase("light", "lean_bulk");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.dataset.phase).toBe("lean_bulk");

    saveStoredTheme("dark");
    expect(readStoredTheme()).toBe("dark");

    saveStoredTheme("light");
    expect(readStoredTheme()).toBe("light");
  });
});

describe("AuthGate production offline availability", () => {
  it("always offers both Google Sign-In and Local Offline mode without requiring emulator flag", async () => {
    const user = userEvent.setup();
    const onDemo = vi.fn();
    const onGoogle = vi.fn();

    render(
      <AuthGate
        onDemo={onDemo}
        onGoogle={onGoogle}
        error=""
        authenticating={false}
      />
    );

    const googleBtn = screen.getByRole("button", { name: /pokračovať cez google/i });
    const offlineBtn = screen.getByRole("button", { name: /pokračovať lokálne/i });
    expect(googleBtn).toBeInTheDocument();
    expect(offlineBtn).toBeInTheDocument();

    await user.click(offlineBtn);
    expect(onDemo).toHaveBeenCalledOnce();
  });
});

describe("ToastProvider, single SyncBadge, theme toggle & 4-tab navigation", () => {
  beforeEach(() => localStorage.clear());

  it("displays toast notification when triggered", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ToastTrigger />
      </ToastProvider>
    );

    await user.click(screen.getByRole("button", { name: /spustiť toast/i }));
    expect(screen.getByRole("status")).toHaveTextContent("Záznam bol uložený ✓");
  });

  it("renders 4 navigation tabs, a single Sync indicator, and toggles light/dark theme in localStorage", async () => {
    const user = userEvent.setup();
    render(<App initialMode="demo" now={new Date("2026-11-24T12:00:00")} />);

    expect(await screen.findAllByRole("button", { name: /^Dnes$/i })).not.toHaveLength(0);
    expect(screen.getAllByRole("button", { name: /^Tréning$/i })).not.toHaveLength(0);
    expect(screen.getAllByRole("button", { name: /^Progres$/i })).not.toHaveLength(0);
    expect(screen.getAllByRole("button", { name: /^Profil$/i })).not.toHaveLength(0);

    // Never render duplicate Sync indicators simultaneously
    expect(screen.getAllByLabelText(/Stav synchronizácie:/i)).toHaveLength(1);

    // Default theme is warm light mode; sidebar toggle pairs Sun icon with Režim: Svetlý
    expect(document.documentElement.dataset.theme).toBe("light");
    const sidebarToggle = screen
      .getAllByRole("button", { name: /Prepnúť na tmavý režim/i })
      .find((btn) => btn.textContent?.includes("Režim: Svetlý"))!;
    expect(sidebarToggle).toBeDefined();
    expect(sidebarToggle.querySelector(".lucide-sun")).not.toBeNull();

    await user.click(sidebarToggle);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(readStoredTheme()).toBe("dark");

    const darkSidebarToggle = screen
      .getAllByRole("button", { name: /Prepnúť na svetlý režim/i })
      .find((btn) => btn.textContent?.includes("Režim: Tmavý"))!;
    expect(darkSidebarToggle).toBeDefined();
    expect(darkSidebarToggle.querySelector(".lucide-moon")).not.toBeNull();
  });
});
