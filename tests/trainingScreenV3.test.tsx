import { StrictMode } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoTrackerData } from "../src/data/demoData";
import type { TrackerSnapshot } from "../src/data/trackerData";
import { ExerciseSetTable } from "../src/app/components/ExerciseSetTable";
import { ExerciseSwapSheet } from "../src/app/components/ExerciseSwapSheet";
import { RestTimerPill } from "../src/app/components/RestTimerPill";
import { resolveNextTemplateId } from "../src/app/exercises";
import { TrainingScreen } from "../src/app/screens/TrainingScreen";
import { ToastProvider } from "../src/app/ui/Toast";
import { calculateE1Rm } from "../src/domain/performance";

describe("TrainingScreen v3 (RP Hypertrophy Style)", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.useRealTimers());

  it("auto-selects the next template in rotation (Na rade) and switches templates in 1 tap without rest-day gates", async () => {
    void ExerciseSetTable;
    void ExerciseSwapSheet;
    void RestTimerPill;
    const user = userEvent.setup();
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");

    await data.saveTopSet("demo", {
      id: "2026-11-23__flat-bench-press",
      date: "2026-11-23",
      exerciseId: "flat-bench-press",
      templateId: "push-a",
      weightKg: 100,
      reps: 8,
      rir: 2,
      estimated1RmKg: calculateE1Rm(100, 8),
      sets: [
        { weightKg: 100, reps: 8, rir: 2, estimated1RmKg: calculateE1Rm(100, 8), completed: true }
      ],
      updatedAtMs: 1
    });

    let snapshot!: TrackerSnapshot;
    data.subscribeTracker("demo", (s) => {
      snapshot = s;
    });

    expect(resolveNextTemplateId(snapshot.workoutTemplates, snapshot.topSets)).toBe("pull-a");

    render(
      <ToastProvider>
        <TrainingScreen
          snapshot={snapshot}
          data={data}
          uid="demo"
          today="2026-11-24"
          selectedDate="2026-11-24"
          onDateChange={() => {}}
          onSwitchDayToTraining={() => {}}
        />
      </ToastProvider>
    );

    expect(screen.queryByText(/podľa plánu voľno/i)).not.toBeInTheDocument();
    const pullBtn = screen.getByRole("button", { name: /Pull A.*Na rade/i });
    expect(pullBtn).toHaveClass("active");
    expect(screen.getByRole("heading", { name: /Chest-supported row/i })).toBeInTheDocument();

    // 1-tap switch to Legs A
    await user.click(screen.getByRole("button", { name: /^Legs A$/i }));
    expect(screen.getByRole("heading", { name: /Hack squat \/ leg press/i })).toBeInTheDocument();
  });

  it("pre-fills previous sets, adds sets, checks sets to persist immediately + show Sila udržaná in cut, and deletes when all unchecked", async () => {
    const user = userEvent.setup();
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");

    await data.saveTopSet("demo", {
      id: "2026-11-10__flat-bench-press",
      date: "2026-11-10",
      exerciseId: "flat-bench-press",
      templateId: "push-a",
      weightKg: 100,
      reps: 8,
      rir: 2,
      estimated1RmKg: calculateE1Rm(100, 8),
      sets: [
        { weightKg: 100, reps: 8, rir: 2, estimated1RmKg: calculateE1Rm(100, 8), completed: true },
        { weightKg: 95, reps: 9, rir: 1, estimated1RmKg: calculateE1Rm(95, 9), completed: true }
      ],
      updatedAtMs: 1
    });

    let snapshot!: TrackerSnapshot;
    data.subscribeTracker("demo", (s) => {
      snapshot = s;
    });

    const view = render(
      <ToastProvider>
        <TrainingScreen
          snapshot={snapshot}
          data={data}
          uid="demo"
          today="2026-11-24"
          selectedDate="2026-11-24"
          onDateChange={() => {}}
          onSwitchDayToTraining={() => {}}
        />
      </ToastProvider>
    );

    // Switch to Push A
    await user.click(screen.getByRole("button", { name: /^Push A$/i }));
    expect(screen.getByRole("heading", { name: /Flat Bench Press/i })).toBeInTheDocument();

    // Pre-filled from 2026-11-10
    expect(screen.getByLabelText("Séria 1 váha (kg)")).toHaveValue(100);
    expect(screen.getByLabelText("Séria 1 opakovania")).toHaveValue(8);

    // Add 4th set
    await user.click(screen.getByRole("button", { name: /\+ Pridať sériu/i }));
    expect(screen.getByLabelText("Séria 4 váha (kg)")).toBeInTheDocument();

    // Check set 1 -> persists immediately and starts rest timer
    await user.click(screen.getByRole("button", { name: "Dokončiť sériu 1" }));
    expect(snapshot.topSets.some((s) => s.id === "2026-11-24__flat-bench-press")).toBe(true);

    view.rerender(
      <ToastProvider>
        <TrainingScreen
          snapshot={snapshot}
          data={data}
          uid="demo"
          today="2026-11-24"
          selectedDate="2026-11-24"
          onDateChange={() => {}}
          onSwitchDayToTraining={() => {}}
        />
      </ToastProvider>
    );

    // Cut phase banner shows Sila udržaná
    expect(screen.getByText(/Sila udržaná/i)).toBeInTheDocument();

    // Unchecking the only completed set deletes today's TopSet record cleanly
    await user.click(screen.getByRole("button", { name: "Dokončiť sériu 1" }));
    expect(snapshot.topSets.some((s) => s.id === "2026-11-24__flat-bench-press")).toBe(false);

    // Switch to 2nd exercise (no previous history), complete Set 1, and verify Sets 2 & 3 remain editable
    await user.click(screen.getByRole("button", { name: /^2\./i }));
    await user.type(screen.getByLabelText("Séria 1 váha (kg)"), "32.5");
    await user.click(screen.getByRole("button", { name: "Dokončiť sériu 1" }));
    view.rerender(
      <ToastProvider>
        <TrainingScreen
          snapshot={snapshot}
          data={data}
          uid="demo"
          today="2026-11-24"
          selectedDate="2026-11-24"
          onDateChange={() => {}}
          onSwitchDayToTraining={() => {}}
        />
      </ToastProvider>
    );
    expect(screen.getByLabelText("Séria 2 váha (kg)")).toBeInTheDocument();
    expect(screen.getByLabelText("Séria 3 váha (kg)")).toBeInTheDocument();
  });

  it("swaps an exercise either 'Iba dnes' or permanently 'Uložiť aj do šablóny' via slide-up search modal", async () => {
    const user = userEvent.setup();
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");

    let snapshot!: TrackerSnapshot;
    data.subscribeTracker("demo", (s) => {
      snapshot = s;
    });

    const view = render(
      <ToastProvider>
        <TrainingScreen
          snapshot={snapshot}
          data={data}
          uid="demo"
          today="2026-11-24"
          selectedDate="2026-11-24"
          onDateChange={() => {}}
          onSwitchDayToTraining={() => {}}
        />
      </ToastProvider>
    );

    // Push A is active initially when no prior workouts exist
    expect(screen.getByRole("heading", { name: /Flat Bench Press/i })).toBeInTheDocument();

    // Swap "Iba dnes" (default)
    await user.click(screen.getByRole("button", { name: /Vymeniť/i }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByPlaceholderText(/Hľadaj cvik/i), "Machine chest");
    await user.click(within(dialog).getByRole("button", { name: /Vybrať/i }));

    expect(screen.getByRole("heading", { name: /Machine chest press/i })).toBeInTheDocument();
    // Template in storage still starts with flat-bench-press
    expect(snapshot.workoutTemplates[0]?.exercises[0]?.exerciseId).toBe("flat-bench-press");

    // Now swap permanently into template
    await user.click(screen.getByRole("button", { name: /Vymeniť/i }));
    const dialog2 = screen.getByRole("dialog");
    await user.click(within(dialog2).getByRole("button", { name: /Uložiť aj do šablóny/i }));
    await user.type(within(dialog2).getByPlaceholderText(/Hľadaj cvik/i), "Machine chest");
    await user.click(within(dialog2).getByRole("button", { name: /Vybrať/i }));

    view.rerender(
      <ToastProvider>
        <TrainingScreen
          snapshot={snapshot}
          data={data}
          uid="demo"
          today="2026-11-24"
          selectedDate="2026-11-24"
          onDateChange={() => {}}
          onSwitchDayToTraining={() => {}}
        />
      </ToastProvider>
    );

    expect(snapshot.workoutTemplates[0]?.exercises[0]?.exerciseId).toBe("machine-chest-press");
  });

  it("cycles rest timer preset via single click (2:00 -> 3:00 -> 1:30), auto-starts on set completion, and fires toast once", () => {
    vi.useFakeTimers();
    const data = createDemoTrackerData(localStorage);
    let snapshot!: TrackerSnapshot;
    const unsub = data.subscribeTracker("demo", (s) => {
      snapshot = s;
    });

    const view = render(
      <StrictMode>
        <ToastProvider>
          <TrainingScreen
            snapshot={snapshot}
            data={data}
            uid="demo"
            today="2026-11-24"
            selectedDate="2026-11-24"
            onDateChange={() => {}}
            onSwitchDayToTraining={() => {}}
          />
        </ToastProvider>
      </StrictMode>
    );

    const startBtn = screen.getByRole("button", { name: "Spustiť časovač prestávky" });
    expect(startBtn).toHaveTextContent("2:00");

    const presetBtn = screen.getByRole("button", { name: "Zmeniť dĺžku prestávky" });
    fireEvent.click(presetBtn);
    expect(screen.getByRole("button", { name: "Spustiť časovač prestávky" })).toHaveTextContent("3:00");

    fireEvent.click(screen.getByRole("button", { name: "Zmeniť dĺžku prestávky" }));
    expect(screen.getByRole("button", { name: "Spustiť časovač prestávky" })).toHaveTextContent("1:30");

    // Fill Set 1 weight and complete Set 1 -> must auto-start at 1:30 despite preset cycling
    fireEvent.change(screen.getByLabelText("Séria 1 váha (kg)"), {
      target: { value: "80" }
    });
    awaitActClick(screen.getByRole("button", { name: "Dokončiť sériu 1" }));

    return Promise.resolve().then(async () => {
      await act(async () => {
        await Promise.resolve();
      });
      const stopBtn = screen.getByRole("button", { name: "Zastaviť časovač prestávky" });
      expect(stopBtn).toHaveTextContent("1:30");

      await act(async () => {
        vi.advanceTimersByTime(90_000);
      });

      const toasts = screen.getAllByText(/Prestávka skončila · Ďalšia séria!/i);
      expect(toasts).toHaveLength(1);
      expect(
        screen.getByRole("button", { name: "Spustiť časovač prestávky" })
      ).toHaveTextContent("1:30");

      unsub();
      view.unmount();
    });
  });

  it("persists reduced sets immediately when removing an unchecked 4th set and syncs async cloud TopSet when clean", async () => {
    const user = userEvent.setup();
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");

    let snapshot!: TrackerSnapshot;
    data.subscribeTracker("demo", (s) => {
      snapshot = s;
    });

    // 1. Mount ExerciseSetTable before async cloud TopSet arrives
    const bench = snapshot.exercises.find((e) => e.id === "flat-bench-press")!;
    const asyncView = render(
      <ToastProvider>
        <ExerciseSetTable
          exercise={bench}
          targetSets={3}
          selectedDate="2026-11-24"
          templateId="push-a"
          phase="cut"
          phaseStartedAtDate="2026-10-01"
          topSets={[]}
          dailyEntries={[]}
          data={data}
          uid="demo"
          onOpenSwap={() => {}}
          onSetCompleted={() => {}}
        />
      </ToastProvider>
    );
    expect(screen.getByLabelText("Séria 1 váha (kg)")).toHaveValue(null);

    // Cloud snapshot arrives with saved TopSet while user has not edited locally
    const cloudTopSet = {
      id: "2026-11-24__flat-bench-press",
      date: "2026-11-24" as const,
      exerciseId: "flat-bench-press",
      templateId: "push-a",
      weightKg: 102.5,
      reps: 8,
      rir: 2,
      estimated1RmKg: calculateE1Rm(102.5, 8),
      sets: [
        { weightKg: 102.5, reps: 8, rir: 2, estimated1RmKg: calculateE1Rm(102.5, 8), completed: true },
        { weightKg: 102.5, reps: 8, rir: 2, estimated1RmKg: calculateE1Rm(102.5, 8), completed: false },
        { weightKg: 102.5, reps: 8, rir: 2, estimated1RmKg: calculateE1Rm(102.5, 8), completed: false }
      ],
      updatedAtMs: 10
    };
    await data.saveTopSet("demo", cloudTopSet);

    asyncView.rerender(
      <ToastProvider>
        <ExerciseSetTable
          exercise={bench}
          targetSets={3}
          selectedDate="2026-11-24"
          templateId="push-a"
          phase="cut"
          phaseStartedAtDate="2026-10-01"
          topSets={snapshot.topSets}
          dailyEntries={[]}
          data={data}
          uid="demo"
          onOpenSwap={() => {}}
          onSetCompleted={() => {}}
        />
      </ToastProvider>
    );

    expect(screen.getByLabelText("Séria 1 váha (kg)")).toHaveValue(102.5);
    expect(screen.getByRole("button", { name: "Dokončiť sériu 1" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    // 2. Add a 4th unchecked set after set 1 is completed, persist, then remove it
    await user.click(screen.getByRole("button", { name: /\+ Pridať sériu/i }));
    expect(screen.getByLabelText("Séria 4 váha (kg)")).toHaveValue(102.5);
    fireEvent.blur(screen.getByLabelText("Séria 1 váha (kg)"));

    await act(async () => {
      await Promise.resolve();
    });
    expect(
      snapshot.topSets.find((s) => s.id === "2026-11-24__flat-bench-press")?.sets
    ).toHaveLength(4);

    asyncView.rerender(
      <ToastProvider>
        <ExerciseSetTable
          exercise={bench}
          targetSets={3}
          selectedDate="2026-11-24"
          templateId="push-a"
          phase="cut"
          phaseStartedAtDate="2026-10-01"
          topSets={snapshot.topSets}
          dailyEntries={[]}
          data={data}
          uid="demo"
          onOpenSwap={() => {}}
          onSetCompleted={() => {}}
        />
      </ToastProvider>
    );

    await user.click(screen.getByRole("button", { name: /− Odobrať sériu/i }));
    expect(
      snapshot.topSets.find((s) => s.id === "2026-11-24__flat-bench-press")?.sets
    ).toHaveLength(3);
  });

  it("places + Pridať cvik next to rest timer, formats dates as DD. MM. RRRR, and keeps banner Minule matched with table Predtým", async () => {
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");
    await data.saveTopSet("demo", {
      id: "2026-08-14__flat-bench-press",
      date: "2026-08-14",
      exerciseId: "flat-bench-press",
      templateId: "upper-b",
      weightKg: 140,
      reps: 8,
      rir: 1,
      estimated1RmKg: calculateE1Rm(140, 8),
      sets: [{ weightKg: 140, reps: 8, rir: 1, estimated1RmKg: calculateE1Rm(140, 8), completed: true }],
      updatedAtMs: 1
    });
    await data.saveTopSet("demo", {
      id: "2026-12-10__flat-bench-press",
      date: "2026-12-10",
      exerciseId: "flat-bench-press",
      templateId: "upper-b",
      weightKg: 160,
      reps: 6,
      rir: 0,
      estimated1RmKg: calculateE1Rm(160, 6),
      sets: [{ weightKg: 160, reps: 6, rir: 0, estimated1RmKg: calculateE1Rm(160, 6), completed: true }],
      updatedAtMs: 2
    });

    let snapshot!: TrackerSnapshot;
    data.subscribeTracker("demo", (s) => {
      snapshot = s;
    });
    await data.saveProfile("demo", {
      ...snapshot.profile!,
      phase: "cut",
      phaseStartedAtDate: "2026-08-14"
    });

    render(
      <ToastProvider>
        <TrainingScreen
          snapshot={snapshot}
          data={data}
          uid="demo"
          today="2026-12-17"
          selectedDate="2026-12-17"
          onDateChange={() => {}}
          onSwitchDayToTraining={() => {}}
        />
      </ToastProvider>
    );

    expect(screen.getByText("17. 12. 2026")).toBeVisible();
    const templatesSection = screen.getByRole("region", { name: "Šablóny tréningu" });
    expect(within(templatesSection).queryByRole("button", { name: /\+ Pridať cvik/i })).not.toBeInTheDocument();

    const exercisesSection = screen.getByRole("region", { name: "Výber cviku" });
    expect(within(exercisesSection).getByRole("button", { name: /\+ Pridať cvik/i })).toBeVisible();

    // Both Predtým column and banner Minule refer to 160×6 @0 (2026-12-10)
    expect(screen.getAllByText("160×6 @0").length).toBeGreaterThan(0);
    expect(screen.getByText(/Minule \(10\. 12\. 2026\): 160 kg × 6 @ RIR 0/)).toBeVisible();
  });
});

function awaitActClick(element: HTMLElement) {
  act(() => {
    fireEvent.click(element);
  });
}
