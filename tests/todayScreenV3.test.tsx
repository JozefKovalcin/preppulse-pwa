import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoTrackerData } from "../src/data/demoData";
import type { TrackerSnapshot } from "../src/data/trackerData";
import { currentTargetPeriod, dailyTargetForDate, targetsForDate } from "../src/app/helpers";
import { TodayScreen } from "../src/app/screens/TodayScreen";
import { ToastProvider } from "../src/app/ui/Toast";
import type { DailyEntry, LocalDate } from "../src/domain/types";

function makeSlowCutEntries(): DailyEntry[] {
  const start = new Date("2026-11-11T12:00:00Z");
  return Array.from({ length: 14 }, (_, idx) => {
    const iso = new Date(start.getTime() + idx * 86_400_000)
      .toISOString()
      .slice(0, 10) as LocalDate;
    return {
      date: iso,
      weightKg: 85.0,
      calories: 2100,
      proteinGrams: 190,
      carbsGrams: 234,
      fatGrams: 45,
      updatedAtMs: idx + 1
    };
  });
}

describe("TodayScreen v3 (PrepPulse Dnes)", () => {
  beforeEach(() => localStorage.clear());

  it("explains an empty weight history and jumps to the five-field log", async () => {
    const user = userEvent.setup();
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");
    let snapshot!: TrackerSnapshot;
    data.subscribeTracker("demo", (s) => {
      snapshot = s;
    });

    render(
      <ToastProvider>
        <TodayScreen
          snapshot={snapshot}
          data={data}
          uid="demo"
          now={new Date("2026-11-24T12:00:00")}
          onTraining={() => {}}
          onSettings={() => {}}
        />
      </ToastProvider>
    );

    expect(screen.queryByLabelText(/pás/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/spánok/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/pripravenosť/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /prepnúť na voľno/i })).not.toBeInTheDocument();

    expect(screen.getByLabelText(/ranná váha/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/kalórie spolu/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^proteín$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^sacharidy$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^tuky$/i)).toBeInTheDocument();
    expect(screen.getByText(/potrebujeme aspoň 2 záznamy/i)).toBeVisible();
    expect(screen.queryByRole("img", { name: "Graf hmotnosti" })).not.toBeInTheDocument();
    expect(screen.getByTestId("daily-intake-percent")).toHaveTextContent("—");
    expect(screen.getAllByText(/^— \/ \d+ g$/)).toHaveLength(3);

    await user.type(screen.getByLabelText(/^tuky$/i), "0");
    expect(screen.getByText(/^0 \/ \d+ g$/)).toBeVisible();
  });

  it.each([
    ["cut", "cut_lean", "Cut"],
    ["lean_bulk", "bulk_novice", "Lean Bulk"],
    ["maintenance", "maintenance", "Maintenance"]
  ] as const)("keeps a safety warning above the %s overview", async (phase, preset, label) => {
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");
    let snapshot!: TrackerSnapshot;
    data.subscribeTracker("demo", (value) => { snapshot = value; });

    render(
      <ToastProvider>
        <TodayScreen
          snapshot={{ ...snapshot, profile: { ...snapshot.profile!, phase, preset, redWarningSigns: true } }}
          data={data}
          uid="demo"
          now={new Date("2026-11-24T12:00:00")}
          onTraining={() => {}}
          onSettings={() => {}}
        />
      </ToastProvider>
    );

    expect(screen.getByText(new RegExp(`${label} \\(`))).toBeVisible();
    const warning = screen.getByText(/bezpečnostná pauza/i);
    expect(warning.compareDocumentPosition(screen.getByRole("heading", { name: "Trend hmotnosti" })))
      .toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByRole("group", { name: "Týždenná regenerácia" })).toBeVisible();
  });

  it("auto-calculates calories from P/C/F live, updates the progress ring, copies yesterday, and saves all 5 fields", async () => {
    const user = userEvent.setup();
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");
    await data.saveDailyEntry("demo", {
      date: "2026-11-23",
      weightKg: 84.7,
      calories: 2025,
      proteinGrams: 176,
      carbsGrams: 233,
      fatGrams: 51,
      updatedAtMs: 1
    });

    let snapshot!: TrackerSnapshot;
    data.subscribeTracker("demo", (s) => {
      snapshot = s;
    });

    const view = render(
      <ToastProvider>
        <TodayScreen
          snapshot={snapshot}
          data={data}
          uid="demo"
          now={new Date("2026-11-24T12:00:00")}
          onTraining={() => {}}
          onSettings={() => {}}
        />
      </ToastProvider>
    );

    expect(screen.getByText("84.7 kg")).toBeVisible();
    expect(screen.queryByRole("img", { name: "Graf hmotnosti" })).not.toBeInTheDocument();

    // Copy yesterday
    await user.click(screen.getByRole("button", { name: /včerajšok/i }));
    expect(screen.getByLabelText(/kalórie spolu/i)).toHaveValue(2025);
    expect(screen.getByLabelText(/^proteín$/i)).toHaveValue(176);

    // Clear and enter weight + macros to trigger live auto-kcal
    const weightInput = screen.getByLabelText(/ranná váha/i);
    const pInput = screen.getByLabelText(/^proteín$/i);
    const cInput = screen.getByLabelText(/^sacharidy$/i);
    const fInput = screen.getByLabelText(/^tuky$/i);

    await user.clear(weightInput);
    await user.type(weightInput, "84.5");
    await user.clear(pInput);
    await user.type(pInput, "200");
    await user.clear(cInput);
    await user.type(cInput, "250");
    await user.clear(fInput);
    await user.type(fInput, "50");

    // 200*4 + 250*4 + 50*9 = 2250 kcal (107% of 2100 target)
    expect(screen.getByLabelText(/kalórie spolu/i)).toHaveValue(2250);
    expect(screen.getByTestId("daily-intake-percent")).toHaveTextContent("107%");
    expect(screen.getByText("Prekročené o")).toBeVisible();
    expect(screen.getByText("150 kcal")).toBeVisible();
    expect(screen.getByText("84.7 kg")).toBeVisible();
    expect(screen.queryByText("84.5 kg")).not.toBeInTheDocument();

    // Clearing all three macro inputs clears auto-calculated calories instead of leaving stale partial kcal
    await user.clear(pInput);
    await user.clear(cInput);
    await user.clear(fInput);
    expect(screen.getByLabelText(/kalórie spolu/i)).toHaveValue(null);

    await user.type(pInput, "200");
    await user.type(cInput, "250");
    await user.type(fInput, "50");
    expect(screen.getByLabelText(/kalórie spolu/i)).toHaveValue(2250);

    vi.spyOn(data, "saveDailyEntry").mockRejectedValueOnce(new Error("Mimo dosahu"));
    const submit = screen.getByRole("button", { name: /uložiť dnešný záznam/i });
    await user.click(submit);
    expect(await screen.findByRole("alert")).toHaveTextContent("Uloženie zlyhalo: Mimo dosahu");
    expect(screen.queryByRole("img", { name: "Graf hmotnosti" })).not.toBeInTheDocument();
    expect(snapshot.dailyEntries).toHaveLength(1);
    await user.click(submit);

    view.rerender(
      <ToastProvider>
        <TodayScreen
          snapshot={snapshot}
          data={data}
          uid="demo"
          now={new Date("2026-11-24T12:00:00")}
          onTraining={() => {}}
          onSettings={() => {}}
        />
      </ToastProvider>
    );

    const saved = snapshot.dailyEntries.find((e) => e.date === "2026-11-24");
    expect(screen.getByRole("img", { name: "Graf hmotnosti" })).toBeVisible();
    expect(screen.getByText("84.5 kg")).toBeVisible();
    expect(saved).toMatchObject({
      date: "2026-11-24",
      weightKg: 84.5,
      calories: 2250,
      proteinGrams: 200,
      carbsGrams: 250,
      fatGrams: 50
    });
  });

  it("saves 1-click weekly recovery and applies an explicit calorie coach adjustment", async () => {
    const user = userEvent.setup();
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");
    await data.mergeDailyEntries("demo", makeSlowCutEntries());

    let snapshot!: TrackerSnapshot;
    data.subscribeTracker("demo", (s) => {
      snapshot = s;
    });

    const view = render(
      <ToastProvider>
        <TodayScreen
          snapshot={snapshot}
          data={data}
          uid="demo"
          now={new Date("2026-11-24T12:00:00")}
          onTraining={() => {}}
          onSettings={() => {}}
        />
      </ToastProvider>
    );

    // Before recovery confirmation, slow cut asks for weekly recovery
    expect(screen.getByText(/potvrď týždennú regeneráciu/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /v poriadku/i }));
    expect(snapshot.profile?.weeklyRecovery).toBe("good");

    view.rerender(
      <ToastProvider>
        <TodayScreen
          snapshot={snapshot}
          data={data}
          uid="demo"
          now={new Date("2026-11-24T12:00:00")}
          onTraining={() => {}}
          onSettings={() => {}}
        />
      </ToastProvider>
    );

    const applyBtn = screen.getByRole("button", { name: /upraviť cieľ na 1\s?950 kcal/i });
    await user.click(applyBtn);

    expect(snapshot.profile?.dailyTargets.calories).toBe(1950);
  });

  it("picks the newest TargetPeriod by createdAtMs when multiple target updates occur on the same effectiveDate", async () => {
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");
    let snapshot!: TrackerSnapshot;
    data.subscribeTracker("demo", (s) => {
      snapshot = s;
    });

    const olderSameDay = {
      id: "2026-11-24-morning",
      effectiveDate: "2026-11-24" as const,
      daily: { calories: 2400, proteinGrams: 180, carbsGrams: 308, fatGrams: 50 },
      training: { calories: 2400, proteinGrams: 180, carbsGrams: 308, fatGrams: 50 },
      rest: { calories: 2400, proteinGrams: 180, carbsGrams: 308, fatGrams: 50 },
      reason: "Ranná kalibrácia",
      createdAtMs: 1_000,
      adaptiveTdeeKcal: 2600,
      averageCalories: 2400,
      source: "initial" as const
    };
    const newerSameDay = {
      id: "2026-11-24-evening",
      effectiveDate: "2026-11-24" as const,
      daily: { calories: 1850, proteinGrams: 195, carbsGrams: 166, fatGrams: 45 },
      training: { calories: 1850, proteinGrams: 195, carbsGrams: 166, fatGrams: 45 },
      rest: { calories: 1850, proteinGrams: 195, carbsGrams: 166, fatGrams: 45 },
      reason: "Večerná úprava cieľov",
      createdAtMs: 5_000,
      adaptiveTdeeKcal: 2350,
      averageCalories: 1850,
      source: "manual" as const
    };

    const customSnapshot: TrackerSnapshot = {
      ...snapshot,
      targets: [olderSameDay, newerSameDay]
    };

    expect(dailyTargetForDate(customSnapshot, "2026-11-24").calories).toBe(1850);
    expect(targetsForDate(customSnapshot.targets, "2026-11-24", "rest").calories).toBe(1850);
    expect(currentTargetPeriod(customSnapshot.targets, "2026-11-24")?.id).toBe(
      "2026-11-24-evening"
    );

    render(
      <ToastProvider>
        <TodayScreen
          snapshot={customSnapshot}
          data={data}
          uid="demo"
          now={new Date("2026-11-24T18:00:00")}
          onTraining={() => {}}
          onSettings={() => {}}
        />
      </ToastProvider>
    );

    expect(screen.getByLabelText(/kalórie spolu/i)).toHaveAttribute(
      "placeholder",
      "1850"
    );
    expect(screen.getByLabelText(/^proteín$/i)).toHaveAttribute(
      "placeholder",
      "195"
    );
  });
});
