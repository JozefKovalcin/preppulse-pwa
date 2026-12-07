import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/app/App";
import { applyThemeAndPhase, readStoredTheme, saveStoredTheme } from "../src/app/theme";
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

  it("applies dark/light theme and active nutrition phase attributes to documentElement", () => {
    applyThemeAndPhase("dark", "cut");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.dataset.phase).toBe("cut");

    applyThemeAndPhase("light", "lean_bulk");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.dataset.phase).toBe("lean_bulk");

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

describe("ToastProvider & 4-tab floating navigation", () => {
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

  it("renders 4 floating navigation tabs (Dnes, Tréning, Progres, Profil) in demo mode", async () => {
    render(<App initialMode="demo" now={new Date("2026-11-24T12:00:00")} />);

    expect(await screen.findAllByRole("button", { name: /^Dnes$/i })).not.toHaveLength(0);
    expect(screen.getAllByRole("button", { name: /^Tréning$/i })).not.toHaveLength(0);
    expect(screen.getAllByRole("button", { name: /^Progres$/i })).not.toHaveLength(0);
    expect(screen.getAllByRole("button", { name: /^Profil$/i })).not.toHaveLength(0);
  });
});
