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
    // Semantic paired text label for relative strength in Cut (+0.94% >= -1.0% -> Sila udržaná)
    expect(screen.getAllByText(/Sila udržaná/i).length).toBeGreaterThan(0);
    // Calorie chart formats clean integers without .0
    expect(screen.getByText(/2100 → 2100 kcal/i)).toBeInTheDocument();
    expect(screen.queryByText(/2100\.0/i)).not.toBeInTheDocument();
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

  it("switches phase & clears customTargetMinPct/MaxPct, uses two-step confirmation for Denník & template deletes, supports measured RMR & >60 entries expansion, and imports PrepPilot HTML", async () => {
    const user = userEvent.setup();
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");
    // Seed profile with imported custom negative cut bounds
    let snapshot!: TrackerSnapshot;
    data.subscribeTracker("demo", (s) => {
      snapshot = s;
    });
    await data.saveProfile("demo", {
      ...snapshot.profile!,
      phase: "cut",
      preset: "cut_lean",
      customTargetMinPct: -0.85,
      customTargetMaxPct: -0.5
    });
    await data.saveDailyEntry("demo", {
      date: "2026-11-20",
      weightKg: 85.2,
      calories: 2100,
      updatedAtMs: 1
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

    // Switch phase to Lean Bulk -> clears customTargetMinPct & customTargetMaxPct
    await user.click(screen.getByRole("button", { name: /^Lean Bulk$/i }));
    // Optional measured RMR field works in TDEE calculator
    const rmrInput = screen.getByLabelText(/Merané RMR \(kcal\)/i);
    await user.clear(rmrInput);
    await user.type(rmrInput, "1900");
    await user.click(screen.getByRole("button", { name: /Uložiť fázu a profil/i }));
    expect(snapshot.profile?.phase).toBe("lean_bulk");
    expect(snapshot.profile?.phaseStartedAtDate).toBe("2026-11-24");
    expect(snapshot.profile?.customTargetMinPct).toBeUndefined();
    expect(snapshot.profile?.customTargetMaxPct).toBeUndefined();
    expect(snapshot.profile?.measuredRmrKcal).toBe(1900);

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

    // Two-step delete entry from Denník: first click opens inline confirmation without deleting
    await user.click(screen.getByRole("button", { name: /Zmazať záznam 20\. 11\. 2026/i }));
    expect(snapshot.dailyEntries).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: /Potvrdiť zmazanie/i }));
    expect(snapshot.dailyEntries).toHaveLength(0);

    // Two-step delete workout template
    const initialTemplateCount = snapshot.workoutTemplates.length;
    const firstTplName = snapshot.workoutTemplates[0]!.name;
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
    await user.click(
      screen.getByRole("button", { name: new RegExp(`Zmazať šablónu ${firstTplName}`, "i") })
    );
    expect(snapshot.workoutTemplates).toHaveLength(initialTemplateCount);
    await user.click(screen.getByRole("button", { name: /Potvrdiť zmazanie/i }));
    expect(snapshot.workoutTemplates).toHaveLength(initialTemplateCount - 1);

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

    // Seed 65 entries and verify "Zobraziť všetky záznamy" button expands beyond 60 rows
    const manyEntries: DailyEntry[] = Array.from({ length: 65 }, (_, idx) => {
      const iso = new Date(new Date("2026-09-01T12:00:00Z").getTime() + idx * 86_400_000)
        .toISOString()
        .slice(0, 10) as LocalDate;
      return { date: iso, weightKg: 85, calories: 2100, updatedAtMs: idx + 10 };
    });
    await data.mergeDailyEntries("demo", manyEntries);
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
    const showAllBtn = screen.getByRole("button", { name: /Zobraziť všetky záznamy/i });
    await user.click(showAllBtn);
    expect(screen.queryByRole("button", { name: /Zobraziť všetky záznamy/i })).not.toBeInTheDocument();

    // Cloud mode displays signed-in Google account email to distinguish accounts
    view.rerender(
      <ToastProvider>
        <ProfileScreen
          snapshot={snapshot}
          data={data}
          uid="user-123"
          userEmail="jozef@example.com"
          mode="cloud"
          today="2026-11-24"
          theme="dark"
          onThemeChange={() => {}}
          onEditDay={() => {}}
          onSignOut={() => {}}
        />
      </ToastProvider>
    );
    expect(
      screen.getByText(/Synchronizované cez Google · jozef@example\.com/i)
    ).toBeInTheDocument();
  });
});
