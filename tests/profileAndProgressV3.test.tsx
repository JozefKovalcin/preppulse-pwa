import { fireEvent, render, screen, within } from "@testing-library/react";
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

  it("separates nutrition and strength, preserving the range and manually selected exercise", async () => {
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
    expect(screen.queryByText("Relatívna sila vo fáze")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.getByText(/2100 → 2100 kcal/i)).toBeInTheDocument();
    expect(screen.queryByText(/2100\.0/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Vedecké pásma tempa/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "14 dní" }));
    const navigation = within(screen.getByRole("group", { name: "Trend hmotnosti body grafu" }));
    const previous = navigation.getByRole("button", { name: "Predchádzajúci bod" });
    const next = navigation.getByRole("button", { name: "Ďalší bod" });
    expect(next).toHaveAttribute("aria-disabled", "true");
    previous.focus();
    await user.keyboard("{Enter}".repeat(13));
    expect(previous).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("86,0 kg", { exact: true })).toBeVisible();
    await user.click(next);
    expect(previous).toHaveAttribute("aria-disabled", "false");

    await user.click(screen.getByRole("button", { name: "Výkon" }));
    expect(screen.getByRole("button", { name: "14 dní", pressed: true })).toBeVisible();
    expect(screen.getByText("Relatívna sila vo fáze")).toBeVisible();
    expect(screen.getAllByText(/Sila udržaná/i).length).toBeGreaterThan(0);
    expect(screen.queryByRole("heading", { name: "Trend hmotnosti" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Denný príjem kalórií" })).not.toBeInTheDocument();

    const exercisePicker = () => screen.getByRole("combobox", { name: "Cvik pre graf sily" });
    expect(exercisePicker()).toHaveValue("flat-bench-press");
    expect(screen.getByRole("img", { name: "Graf sily Flat Bench Press" })).toBeVisible();
    await user.selectOptions(exercisePicker(), "lat-pulldown");
    await user.click(screen.getByRole("button", { name: "90 dní" }));
    await user.click(screen.getByRole("button", { name: "Hmotnosť a výživa" }));
    await user.click(screen.getByRole("button", { name: "Výkon" }));
    expect(exercisePicker()).toHaveValue("lat-pulldown");
    expect(screen.getByRole("button", { name: "90 dní", pressed: true })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Zobraziť celé obdobie" }));
    expect(screen.getByRole("button", { name: "Všetko", pressed: true })).toBeVisible();
    expect(exercisePicker()).toHaveValue("lat-pulldown");
  });

  it("offers a clear empty state if no active exercise or measurements exist", async () => {
    const user = userEvent.setup();
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");
    let snapshot!: TrackerSnapshot;
    data.subscribeTracker("demo", (s) => {
      snapshot = s;
    });
    render(
      <ProgressScreen
        snapshot={{ ...snapshot, exercises: snapshot.exercises.map((exercise) => ({ ...exercise, archivedAtMs: 1 })) }}
        today="2026-11-24"
      />
    );

    expect(screen.getByRole("button", { name: "30 dní", pressed: true })).toBeVisible();
    expect(screen.queryByRole("img", { name: "Graf hmotnosti" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Výkon" }));
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.getByText(/Pridaj aktívny cvik/i)).toBeVisible();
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

  it("shows the exact same custom Cut rate range on Profil as Dnes with Slovak commas, lets user reset to preset range, and formats Denník decimals with commas", async () => {
    const user = userEvent.setup();
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");
    let snapshot!: TrackerSnapshot;
    data.subscribeTracker("demo", (s) => {
      snapshot = s;
    });
    await data.saveProfile("demo", {
      ...snapshot.profile!,
      phase: "cut",
      preset: "cut_early",
      customTargetMinPct: -0.9,
      customTargetMaxPct: -0.7
    });
    await data.saveDailyEntry("demo", {
      date: "2026-11-20",
      weightKg: 85.2,
      calories: 2063,
      proteinGrams: 210,
      carbsGrams: 249,
      fatGrams: 25.2,
      updatedAtMs: 1
    });

    render(
      <ToastProvider>
        <ProfileScreen
          snapshot={snapshot}
          data={data}
          uid="demo"
          mode="demo"
          today="2026-11-24"
          theme="light"
          onThemeChange={() => {}}
          onEditDay={() => {}}
          onSignOut={() => {}}
        />
      </ToastProvider>
    );

    // Denník záznamov uses Slovak decimal commas
    expect(screen.getByRole("cell", { name: "85,2" })).toBeVisible();
    expect(screen.getByRole("cell", { name: "25,2" })).toBeVisible();

    // Selected preset option reflects the active custom range (−0,90 až −0,70 % / týž.) matching Dnes
    const presetSelect = screen.getByLabelText(/Vedecké odporúčané pásmo/i) as HTMLSelectElement;
    expect(presetSelect.selectedOptions[0]?.textContent).toContain("−0,90 až −0,70 % / týž.");

    // Selecting the standard cut_early preset option clears customTargetMinPct & customTargetMaxPct even within the same preset
    await user.selectOptions(presetSelect, "cut_early");
    expect(presetSelect.selectedOptions[0]?.textContent).toContain("−0,90 až −0,50 % / týž.");
    await user.click(screen.getByRole("button", { name: /Uložiť fázu a profil/i }));

    expect(snapshot.profile?.preset).toBe("cut_early");
    expect(snapshot.profile?.customTargetMinPct).toBeUndefined();
    expect(snapshot.profile?.customTargetMaxPct).toBeUndefined();
  });
});
