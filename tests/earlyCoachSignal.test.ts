import { describe, expect, it } from "vitest";
import { CALIBRATION_PROFILE } from "../src/domain/defaults";
import { evaluatePhaseCoach } from "../src/domain/coachingEngine";
import { evaluateEarlyCoachSignal } from "../src/domain/earlyCoachSignal";
import type {
  DailyEntry,
  LocalDate,
  TargetPeriod,
  TrackerProfile
} from "../src/domain/types";

function makeProfile(overrides: Partial<TrackerProfile> = {}): TrackerProfile {
  return {
    ...CALIBRATION_PROFILE,
    startDate: "2026-10-01",
    phaseStartedAtDate: "2026-10-01",
    phase: "cut",
    preset: "cut_lean",
    calorieFloorKcal: 1600,
    dailyTargets: {
      calories: 2100,
      proteinGrams: 190,
      carbsGrams: 234,
      fatGrams: 45
    },
    ...overrides
  };
}

function makeTarget(
  effectiveDate: LocalDate,
  calories = 2100
): TargetPeriod {
  const daily = { calories, proteinGrams: 190, carbsGrams: 234, fatGrams: 45 };
  return {
    id: effectiveDate,
    effectiveDate,
    daily,
    training: daily,
    rest: daily,
    reason: "Test target",
    createdAtMs: 1
  };
}

function makeEntries(
  startDate: LocalDate,
  weights: number[],
  kcal: number | number[]
): DailyEntry[] {
  const startMs = Date.parse(`${startDate}T12:00:00Z`);
  return weights.map((weightKg, idx) => ({
    date: new Date(startMs + idx * 86_400_000)
      .toISOString()
      .slice(0, 10) as LocalDate,
    weightKg,
    calories: Array.isArray(kcal) ? kcal[idx] : kcal,
    updatedAtMs: idx + 1
  }));
}

describe("evaluateEarlyCoachSignal", () => {
  it("predicts a cut reduction and enables early apply on a 5+ day plateau during target cooldown when recovery is good", () => {
    const profile = makeProfile({
      weeklyRecovery: "good",
      weeklyRecoveryDate: "2026-11-24"
    });
    // Target changed 10 days ago -> official coach holds for 3 more days
    const targets = [makeTarget("2026-11-14", 2100)];
    const entries = makeEntries(
      "2026-11-11",
      [
        85.0, 85.0, 85.0, 85.0, 85.0, 85.0, 85.0,
        85.0, 85.0, 85.0, 85.0, 85.0, 85.0, 85.0
      ],
      2100
    );
    const today: LocalDate = "2026-11-24";
    const evaluation = evaluatePhaseCoach({ profile, entries, targets, today });
    expect(evaluation.action).toBe("hold");

    const signal = evaluateEarlyCoachSignal({
      profile,
      entries,
      targets,
      activeCalories: 2100,
      today,
      evaluation,
      nextCheckInDaysRemaining: 3
    });

    expect(signal).not.toBeNull();
    expect(signal?.kind).toBe("plateau");
    expect(signal?.tone).toBe("amber");
    expect(signal?.action).toBe("decrease");
    expect(signal?.calorieDelta).toBe(-150);
    expect(signal?.suggestedTargets?.calories).toBe(1950);
    expect(signal?.canApplyEarly).toBe(true);
    expect(signal?.forecastLabel).toMatch(/27\. 11\. 2026/);
    expect(signal?.summary).toMatch(/sila drží/i);
  });

  it("flags needsRecoveryCheck in cut when recovery has not been confirmed yet", () => {
    const profile = makeProfile();
    const targets = [makeTarget("2026-11-14", 2100)];
    const entries = makeEntries(
      "2026-11-11",
      Array.from({ length: 14 }, () => 85.0),
      2100
    );
    const today: LocalDate = "2026-11-24";
    const evaluation = evaluatePhaseCoach({ profile, entries, targets, today });

    const signal = evaluateEarlyCoachSignal({
      profile,
      entries,
      targets,
      activeCalories: 2100,
      today,
      evaluation,
      nextCheckInDaysRemaining: 3
    });

    expect(signal?.kind).toBe("plateau");
    expect(signal?.canApplyEarly).toBe(false);
    expect(signal?.needsRecoveryCheck).toBe(true);
  });

  it("suppresses early decrease in cut when repeated strength decline is present", () => {
    const profile = makeProfile({
      weeklyRecovery: "good",
      weeklyRecoveryDate: "2026-11-24"
    });
    const targets = [makeTarget("2026-11-14", 2100)];
    const entries = makeEntries(
      "2026-11-11",
      Array.from({ length: 14 }, () => 85.0),
      2100
    );
    const today: LocalDate = "2026-11-24";
    const evaluation = evaluatePhaseCoach({ profile, entries, targets, today });

    const signal = evaluateEarlyCoachSignal({
      profile,
      entries,
      targets,
      activeCalories: 2100,
      repeatedStrengthDecline: true,
      today,
      evaluation,
      nextCheckInDaysRemaining: 3
    });

    // When repeatedStrengthDecline is true, official simulation itself holds
    expect(signal?.canApplyEarly ?? false).toBe(false);
  });

  it("filters a 1-day water spike above 0.8% as informational blue signal", () => {
    const profile = makeProfile({
      weeklyRecovery: "good",
      weeklyRecoveryDate: "2026-11-24"
    });
    const targets = [makeTarget("2026-11-14", 2100)];
    const weights = [
      85.5, 85.4, 85.3, 85.2, 85.1, 85.0, 84.9,
      84.9, 84.8, 84.8, 84.8, 84.8, 84.8, 85.7
    ];
    const entries = makeEntries("2026-11-11", weights, 2100);
    const today: LocalDate = "2026-11-24";
    const evaluation = evaluatePhaseCoach({ profile, entries, targets, today });

    const signal = evaluateEarlyCoachSignal({
      profile,
      entries,
      targets,
      activeCalories: 2100,
      today,
      evaluation,
      nextCheckInDaysRemaining: 3
    });

    expect(signal).not.toBeNull();
    expect(signal?.kind).toBe("water_spike");
    expect(signal?.tone).toBe("blue");
    expect(signal?.canApplyEarly).toBe(false);
  });

  it("detects adherence drift when plateau occurs with +150 kcal over target", () => {
    const profile = makeProfile({
      weeklyRecovery: "good",
      weeklyRecoveryDate: "2026-11-24"
    });
    const targets = [makeTarget("2026-11-14", 2100)];
    const entries = makeEntries(
      "2026-11-11",
      Array.from({ length: 14 }, () => 85.0),
      2250
    );
    const today: LocalDate = "2026-11-24";
    const evaluation = evaluatePhaseCoach({ profile, entries, targets, today });

    const signal = evaluateEarlyCoachSignal({
      profile,
      entries,
      targets,
      activeCalories: 2100,
      today,
      evaluation,
      nextCheckInDaysRemaining: 3
    });

    expect(signal).not.toBeNull();
    expect(signal?.kind).toBe("adherence_drift");
    expect(signal?.canApplyEarly).toBe(false);
  });

  it("returns null within 5 days of the latest target change", () => {
    const profile = makeProfile({
      weeklyRecovery: "good",
      weeklyRecoveryDate: "2026-11-24"
    });
    const targets = [makeTarget("2026-11-21", 2100)];
    const entries = makeEntries(
      "2026-11-11",
      Array.from({ length: 14 }, () => 85.0),
      2100
    );
    const today: LocalDate = "2026-11-24";
    const evaluation = evaluatePhaseCoach({ profile, entries, targets, today });

    expect(
      evaluateEarlyCoachSignal({
        profile,
        entries,
        targets,
        activeCalories: 2100,
        today,
        evaluation,
        nextCheckInDaysRemaining: 10
      })
    ).toBeNull();
  });

  it("returns null when the official coach already proposes an action", () => {
    const profile = makeProfile({
      weeklyRecovery: "good",
      weeklyRecoveryDate: "2026-11-24"
    });
    const targets = [makeTarget("2026-11-01", 2100)];
    const entries = makeEntries(
      "2026-11-11",
      Array.from({ length: 14 }, () => 85.0),
      2100
    );
    const today: LocalDate = "2026-11-24";
    const evaluation = evaluatePhaseCoach({ profile, entries, targets, today });
    expect(evaluation.action).toBe("decrease");

    expect(
      evaluateEarlyCoachSignal({
        profile,
        entries,
        targets,
        activeCalories: 2100,
        today,
        evaluation,
        nextCheckInDaysRemaining: 0
      })
    ).toBeNull();
  });

  it("supports lean bulk fast gain and maintenance drift predictions", () => {
    // Lean bulk fast gain
    const bulkProfile = makeProfile({
      phase: "lean_bulk",
      preset: "bulk_advanced",
      dailyTargets: { calories: 2800, proteinGrams: 170, carbsGrams: 370, fatGrams: 70 }
    });
    const bulkTargets = [makeTarget("2026-11-14", 2800)];
    const bulkWeights = [
      80.0, 80.05, 80.1, 80.15, 80.2, 80.25, 80.3,
      80.35, 80.42, 80.5, 80.58, 80.66, 80.74, 80.82
    ];
    const bulkEntries = makeEntries("2026-11-11", bulkWeights, 2800);
    const bulkEval = evaluatePhaseCoach({
      profile: bulkProfile,
      entries: bulkEntries,
      targets: bulkTargets,
      today: "2026-11-24"
    });
    const bulkSignal = evaluateEarlyCoachSignal({
      profile: bulkProfile,
      entries: bulkEntries,
      targets: bulkTargets,
      activeCalories: 2800,
      today: "2026-11-24",
      evaluation: bulkEval,
      nextCheckInDaysRemaining: 3
    });
    expect(bulkSignal?.kind).toBe("too_fast");
    expect(bulkSignal?.action).toBe("decrease");
    expect(bulkSignal?.canApplyEarly).toBe(true);

    // Maintenance downward drift
    const maintProfile = makeProfile({
      phase: "maintenance",
      preset: "maintenance",
      dailyTargets: { calories: 2400, proteinGrams: 170, carbsGrams: 280, fatGrams: 65 }
    });
    const maintTargets = [makeTarget("2026-11-14", 2400)];
    const maintWeights = [
      80.0, 79.95, 79.9, 79.85, 79.8, 79.75, 79.7,
      79.64, 79.58, 79.51, 79.44, 79.37, 79.3, 79.23
    ];
    const maintEntries = makeEntries("2026-11-11", maintWeights, 2400);
    const maintEval = evaluatePhaseCoach({
      profile: maintProfile,
      entries: maintEntries,
      targets: maintTargets,
      today: "2026-11-24"
    });
    const maintSignal = evaluateEarlyCoachSignal({
      profile: maintProfile,
      entries: maintEntries,
      targets: maintTargets,
      activeCalories: 2400,
      today: "2026-11-24",
      evaluation: maintEval,
      nextCheckInDaysRemaining: 3
    });
    expect(maintSignal?.kind).toBe("too_slow");
    expect(maintSignal?.action).toBe("increase");
    expect(maintSignal?.canApplyEarly).toBe(true);
  });
});
