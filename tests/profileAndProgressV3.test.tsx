import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { createDemoTrackerData } from "../src/data/demoData";
import type { TrackerSnapshot } from "../src/data/trackerData";
import { ProfileScreen } from "../src/app/screens/ProfileScreen";
import { ProgressScreen } from "../src/app/screens/ProgressScreen";
import { ToastProvider } from "../src/app/ui/Toast";
import { calculateE1Rm } from "../src/domain/performance";
import type { DailyEntry, LocalDate } from "../src/domain/types";

function seedTwoWeeksCutEntries(): DailyEntry[] {
  const start = new Date("2026-11-11T12:00:00Z");
  return Array.from({ length: 14 }, (_, idx) => {
    const iso = new Date(start.getTime() + idx * 86_400_000)
      .toISOString()
      .slice(0, 10) as LocalDate;
    return {
      date: iso,
      weightKg: Number((86.0 - idx * 0.08).toFixed(2)),
      calories: 2100,
      proteinGrams: 190,
      carbsGrams: 234,
      fatGrams: 45,
      updatedAtMs: idx + 1
    };
  });
}

describe("ProgressScreen v3", () => {
  beforeEach(() => localStorage.clear());

  it("renders 3 Bento KPIs (14d regresia, 7v7 priemer, Relat. sila), interactive weight & strength charts, and scientific bands", async () => {
    const user = userEvent.setup();
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");
    await data.mergeDailyEntries("demo", seedTwoWeeksCutEntries());
    await data.saveTopSet("demo", {
      id: "2026-11-11__flat-bench-press",
      date: "2026-11-11",
      exerciseId: "flat-bench-press",
      weightKg: 100,
      reps: 8,
      rir: 2,
      estimated1RmKg: calculateE1Rm(100, 8),
      sets: [{ weightKg: 100, reps: 8, rir: 2, estimated1RmKg: calculateE1Rm(100, 8), completed: true }],
      updatedAtMs: 1
    });
    await data.saveTopSet("demo", {
      id: "2026-11-24__flat-bench-press",
      date: "2026-11-24",
      exerciseId: "flat-bench-press",
      weightKg: 100,
      reps: 8,
      rir: 2,
      estimated1RmKg: calculateE1Rm(100, 8),
      sets: [{ weightKg: 100, reps: 8, rir: 2, estimated1RmKg: calculateE1Rm(100, 8), completed: true }],
      updatedAtMs: 2
    });

    let snapshot!: TrackerSnapshot;
    data.subscribeTracker("demo", (s) => {
      snapshot = s;
    });

    render(<ProgressScreen snapshot={snapshot} today="2026-11-24" />);

    expect(screen.getByText(/14d regresia/i)).toBeInTheDocument();
    expect(screen.getByText(/7v7 priemer/i)).toBeInTheDocument();
    expect(screen.getByText(/Relat\. sila/i)).toBeInTheDocument();
    expect(screen.getByText(/Vedecké pásma tempa/i)).toBeInTheDocument();

    // Switch range to 30 dní and select a chart point
    await user.click(screen.getByRole("button", { name: /^30 dní$/i }));
    const pointBtn = screen.getByRole("button", {
      name: /Trend hmotnosti bod 11\. 11\. 2026/i
    });
    await user.click(pointBtn);
    expect(screen.getByText(/86\.0 kg/i)).toBeInTheDocument();
  });
});

describe("ProfileScreen v3", () => {
  beforeEach(() => localStorage.clear());

  it("switches phase & scientific preset, manages history Denník deletion, and imports a PrepPilot HTML file", async () => {
    const user = userEvent.setup();
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");
    await data.saveDailyEntry("demo", {
      date: "2026-11-20",
      weightKg: 85.2,
      calories: 2100,
      updatedAtMs: 1
    });

    let snapshot!: TrackerSnapshot;
    data.subscribeTracker("demo", (s) => {
      snapshot = s;
    });

    const view = render(
      <ToastProvider>
        <ProfileScreen
          snapshot={snapshot}
          data={data}
          uid="demo"
          mode="demo"
          today="2026-11-24"
          theme="dark"
          onThemeChange={() => {}}
          onEditDay={() => {}}
          onSignOut={() => {}}
        />
      </ToastProvider>
    );

    // Switch phase to Lean Bulk
    await user.click(screen.getByRole("button", { name: /^Lean Bulk$/i }));
    await user.click(screen.getByRole("button", { name: /Uložiť fázu a profil/i }));
    expect(snapshot.profile?.phase).toBe("lean_bulk");
    expect(snapshot.profile?.phaseStartedAtDate).toBe("2026-11-24");

    view.rerender(
      <ToastProvider>
        <ProfileScreen
          snapshot={snapshot}
          data={data}
          uid="demo"
          mode="demo"
          today="2026-11-24"
          theme="dark"
          onThemeChange={() => {}}
          onEditDay={() => {}}
          onSignOut={() => {}}
        />
      </ToastProvider>
    );

    // Delete entry from Denník
    await user.click(screen.getByRole("button", { name: /Zmazať záznam 20\. 11\. 2026/i }));
    expect(snapshot.dailyEntries).toHaveLength(0);

    // Import PrepPilot HTML file with confirmation step
    const prepHtml = `<!doctype html><html><body><div id="preppilot-portable"></div><script>(function(){})(document.getElementById("preppilot-portable"),{"profile":{"sex":"male","age":"24","height":"173","phase":"lean","floor":"1450"},"entries":[{"date":"2026-11-23","weight":84.6,"kcal":2025,"p":176,"c":233,"f":50.6},{"date":"2026-11-24","weight":84.5,"kcal":2090,"p":210,"c":249,"f":25.2}]});</script></body></html>`;
    const file = new File([prepHtml], "PrepPilot (2).html", { type: "text/html" });
    const fileInput = screen.getByLabelText(/Importovať súbor/i);
    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(
      await screen.findByText(/Nájdených 2 záznamov zo súboru PrepPilot \(2\)\.html/i)
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Zlúčiť dáta$/i }));

    expect(
      (await screen.findAllByText(/Importovaných 2 záznamov/i)).length
    ).toBeGreaterThan(0);
    expect(snapshot.dailyEntries).toHaveLength(2);
    expect(snapshot.profile?.calorieFloorKcal).toBe(1450);
  });
});
