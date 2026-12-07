import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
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
});
