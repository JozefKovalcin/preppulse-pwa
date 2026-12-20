import { describe, expect, it } from "vitest";
import {
  calculateE1Rm,
  evaluateExerciseInPhase,
  summarizePhasePerformance,
  workoutE1Rm
} from "../src/domain/performance";
import {
  classifyPhaseStrengthTrend,
  classifyPhaseWeightTrend
} from "../src/domain/trends";
import type { DailyEntry, LocalDate, TopSet } from "../src/domain/types";

function makeWorkout(
  exerciseId: string,
  date: LocalDate,
  sets: Array<{ w: number; r: number; rir?: number; completed?: boolean }>
): TopSet {
  const mapped = sets.map((s) => ({
    weightKg: s.w,
    reps: s.r,
    rir: s.rir ?? 2,
    estimated1RmKg: calculateE1Rm(s.w, s.r),
    completed: s.completed ?? true
  }));
  const best = mapped
    .filter((s) => s.completed !== false)
    .sort((a, b) => b.estimated1RmKg - a.estimated1RmKg)[0] ?? mapped[0];
  return {
    id: `${date}__${exerciseId}`,
    date,
    exerciseId,
    weightKg: best.weightKg,
    reps: best.reps,
    rir: best.rir,
    estimated1RmKg: best.estimated1RmKg,
    sets: mapped,
    updatedAtMs: 1
  };
}

function makeWeightEntry(date: LocalDate, weightKg: number): DailyEntry {
  return { date, weightKg, updatedAtMs: 1 };
}

describe("best-set workoutE1Rm & back-off set immunity", () => {
  it("uses the highest completed set e1RM and ignores lighter back-off sets and unchecked rows", () => {
    const s1 = makeWorkout("flat-bench-press", "2026-11-10", [
      { w: 100, r: 8, completed: true },
      { w: 100, r: 8, completed: true }
    ]);
    const s2WithBackoffAndUnchecked = makeWorkout("flat-bench-press", "2026-11-17", [
      { w: 100, r: 8, completed: true },
      { w: 100, r: 8, completed: true },
      { w: 85, r: 10, completed: true },
      { w: 130, r: 10, completed: false }
    ]);

    expect(workoutE1Rm(s1)).toBeCloseTo(126.67, 2);
    expect(workoutE1Rm(s2WithBackoffAndUnchecked)).toBeCloseTo(126.67, 2);
  });
});

describe("evaluateExerciseInPhase", () => {
  it("celebrates maintained absolute or relative strength during a cut as positive (Sila udržaná)", () => {
    const sets = [
      makeWorkout("flat-bench-press", "2026-10-28", [{ w: 100, r: 8 }]),
      makeWorkout("flat-bench-press", "2026-11-15", [{ w: 100, r: 8 }]),
      makeWorkout("flat-bench-press", "2026-11-24", [{ w: 98.5, r: 8 }])
    ];
    const weights = [
      makeWeightEntry("2026-10-28", 87.6),
      makeWeightEntry("2026-11-24", 84.5)
    ];

    const res = evaluateExerciseInPhase({
      exerciseId: "flat-bench-press",
      sets,
      dailyEntries: weights,
      phase: "cut",
      phaseStartedAtDate: "2026-10-26",
      asOfDate: "2026-11-24"
    });

    expect(res.status).toBe("maintained");
    expect(res.tone).toBe("positive");
    expect(res.badgeLabel).toContain("Sila udržaná");
    expect(res.relativeStrengthDeltaPct!).toBeGreaterThan(1.5);
    expect(classifyPhaseStrengthTrend(res)).toMatchObject({
      tone: "positive",
      className: "status-good"
    });
  });

  it("distinguishes a 1-session minor dip (warning) from repeated 2-session cumulative decline (negative)", () => {
    const weights = [
      makeWeightEntry("2026-10-28", 85),
      makeWeightEntry("2026-11-24", 84.5)
    ];
    const singleDipSets = [
      makeWorkout("rdl", "2026-11-01", [{ w: 140, r: 8 }]),
      makeWorkout("rdl", "2026-11-10", [{ w: 140, r: 8 }]),
      makeWorkout("rdl", "2026-11-18", [{ w: 134, r: 8 }]) // -4.3%
    ];
    const dipEval = evaluateExerciseInPhase({
      exerciseId: "rdl",
      sets: singleDipSets,
      dailyEntries: weights,
      phase: "cut",
      phaseStartedAtDate: "2026-10-26",
      asOfDate: "2026-11-18"
    });
    expect(dipEval.status).toBe("minor_dip");
    expect(dipEval.tone).toBe("warning");

    const repeatedDeclineSets = [
      ...singleDipSets,
      makeWorkout("rdl", "2026-11-24", [{ w: 128, r: 8 }]) // second consecutive drop & -8.6% vs baseline
    ];
    const decEval = evaluateExerciseInPhase({
      exerciseId: "rdl",
      sets: repeatedDeclineSets,
      dailyEntries: weights,
      phase: "cut",
      phaseStartedAtDate: "2026-10-26",
      asOfDate: "2026-11-24"
    });
    expect(decEval.status).toBe("declining");
    expect(decEval.tone).toBe("negative");

    const summary = summarizePhasePerformance({
      sets: repeatedDeclineSets,
      dailyEntries: weights,
      phase: "cut",
      phaseStartedAtDate: "2026-10-26",
      endDate: "2026-11-24"
    });
    expect(summary.repeatedDeclineExerciseIds).toEqual(["rdl"]);
  });

  it("treats flat strength in lean_bulk as neutral with an overload prompt and >= +0.5% as positive", () => {
    const sets = [
      makeWorkout("flat-bench-press", "2026-11-10", [{ w: 100, r: 8 }]),
      makeWorkout("flat-bench-press", "2026-11-17", [{ w: 100, r: 8 }])
    ];
    const flatBulk = evaluateExerciseInPhase({
      exerciseId: "flat-bench-press",
      sets,
      dailyEntries: [],
      phase: "lean_bulk",
      phaseStartedAtDate: "2026-11-01",
      asOfDate: "2026-11-17"
    });
    expect(flatBulk.tone).toBe("neutral");
    expect(flatBulk.suggestionText).toContain("+1 opak.");

    const progressedBulk = evaluateExerciseInPhase({
      exerciseId: "flat-bench-press",
      sets: [
        ...sets,
        makeWorkout("flat-bench-press", "2026-11-24", [{ w: 102.5, r: 8 }])
      ],
      dailyEntries: [],
      phase: "lean_bulk",
      phaseStartedAtDate: "2026-11-01",
      asOfDate: "2026-11-24"
    });
    expect(progressedBulk.status).toBe("progressed");
    expect(progressedBulk.tone).toBe("positive");
  });

  it("keeps session evaluation aligned with latest previous workout before today's sets are checked and computes exact set deltas once checked", () => {
    const beltSquatHistory = [
      makeWorkout("belt-squat", "2026-08-14", [{ w: 140, r: 8, rir: 1 }]),
      makeWorkout("belt-squat", "2026-12-10", [{ w: 160, r: 6, rir: 0 }])
    ];
    const weights = [
      makeWeightEntry("2026-08-14", 84.0),
      makeWeightEntry("2026-12-10", 84.5),
      makeWeightEntry("2026-12-17", 84.5)
    ];

    // Before completing any set on 2026-12-17: Minule MUST be 160 kg × 6 @ RIR 0 (matching Predtým), never 140 kg × 8
    const beforeTodaySet = evaluateExerciseInPhase({
      exerciseId: "belt-squat",
      sets: beltSquatHistory,
      dailyEntries: weights,
      phase: "cut",
      phaseStartedAtDate: "2026-08-14",
      asOfDate: "2026-12-17",
      requireSessionOnAsOfDate: true
    });

    expect(beforeTodaySet.status).toBe("no_data");
    expect(beforeTodaySet.tone).toBe("neutral");
    expect(beforeTodaySet.previous?.date).toBe("2026-12-10");
    expect(beforeTodaySet.detailText).toContain("Minule (10. 12. 2026): 160 kg × 6 @ RIR 0");
    expect(beforeTodaySet.detailText).toContain("Štart fázy (14. 08. 2026): 140 kg × 8 @ RIR 1");
    expect(beforeTodaySet.detailText).not.toContain("+0.5 kg");

    // Once today's set (162,5 kg × 6 @ RIR 1) is completed: compares against 160 kg × 6 @ RIR 0 with exact Slovak math
    const afterTodaySet = evaluateExerciseInPhase({
      exerciseId: "belt-squat",
      sets: [
        ...beltSquatHistory,
        makeWorkout("belt-squat", "2026-12-17", [{ w: 162.5, r: 6, rir: 1 }])
      ],
      dailyEntries: weights,
      phase: "cut",
      phaseStartedAtDate: "2026-08-14",
      asOfDate: "2026-12-17",
      requireSessionOnAsOfDate: true
    });

    expect(afterTodaySet.status).toBe("progressed");
    expect(afterTodaySet.previous?.date).toBe("2026-12-10");
    expect(afterTodaySet.detailText).toContain("Dnes: 162,5 kg × 6 @ RIR 1");
    expect(afterTodaySet.detailText).toContain("Minule: 160 kg × 6 @ RIR 0");
    expect(afterTodaySet.detailText).toContain("váha +2,5 kg");
    expect(afterTodaySet.detailText).toContain("e1RM +1,6 %");
    expect(afterTodaySet.detailText).toContain("Štart fázy (14. 08. 2026): 140 kg × 8 @ RIR 1");
  });
});

describe("classifyPhaseWeightTrend", () => {
  it("classifies signed weight change against cut or bulk target range + tolerance", () => {
    expect(
      classifyPhaseWeightTrend({
        weeklyChangePct: -0.58,
        targetRangePct: [-0.7, -0.4],
        tolerancePctPoints: 0.15
      }).tone
    ).toBe("positive");

    expect(
      classifyPhaseWeightTrend({
        weeklyChangePct: -1.15,
        targetRangePct: [-0.7, -0.4],
        tolerancePctPoints: 0.15
      }).tone
    ).toBe("negative");

    expect(
      classifyPhaseWeightTrend({
        weeklyChangePct: 0.16,
        targetRangePct: [0.1, 0.2],
        tolerancePctPoints: 0.15
      }).tone
    ).toBe("positive");
  });
});
