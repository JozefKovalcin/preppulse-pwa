import { describe, expect, it } from "vitest";
import { CALIBRATION_PROFILE } from "../domain/defaults";
import { calculateE1Rm, workoutE1Rm } from "../domain/performance";
import type { DailyEntry, LocalDate, TopSet, TrackerProfile, TrainingDayPlan } from "../domain/types";
import type { TrackerSnapshot } from "../data/trackerData";
import {
  buildRecommendationDataSummary,
  buildMovingAverageSeries,
  buildWeightTrend,
  buildWeightTrendWindow,
  describeNextCoachCheckIn,
  describeTrainingFeedback,
  previousBestTopSets,
  resolvePhaseTrendStartDate,
  summarizePeriodNutrition,
  summarizeTrend
} from "./insights";
import { evaluatePhaseCoach } from "../domain/coachingEngine";

const profile: TrackerProfile = {
  ...CALIBRATION_PROFILE,
  startDate: "2026-06-19",
  phaseStartedAtDate: "2026-06-19",
  startingWeightKg: 81.4,
  trainingCalories: 2900,
  restCalories: 2700,
  proteinGrams: 180,
  fatGrams: 50,
  targetGainMinPct: 0.2,
  targetGainMaxPct: 0.35
};

const trainingDays: TrainingDayPlan[] = [
  { weekday: 1, label: "Lower", enabled: true, exerciseIds: [] },
  { weekday: 2, label: "Voľno", enabled: false, exerciseIds: [] },
  { weekday: 3, label: "Upper", enabled: true, exerciseIds: [] },
  { weekday: 4, label: "Voľno", enabled: false, exerciseIds: [] },
  { weekday: 5, label: "Pump", enabled: true, exerciseIds: [] },
  { weekday: 6, label: "Posterior", enabled: true, exerciseIds: [] },
  { weekday: 7, label: "Hrudník", enabled: true, exerciseIds: [] }
];

function snapshot(entries: DailyEntry[]): TrackerSnapshot {
  return {
    profile,
    dailyEntries: entries,
    exercises: [],
    trainingDays,
    workoutTemplates: [],
    topSets: [],
    targets: [{
      id: profile.startDate,
      effectiveDate: profile.startDate,
      training: { calories: 2900, proteinGrams: 180, carbsGrams: 335, fatGrams: 50 },
      rest: { calories: 2700, proteinGrams: 180, carbsGrams: 285, fatGrams: 50 },
      reason: "Initial",
      createdAtMs: 1
    }],
    recommendations: []
  };
}

function topSet(date: LocalDate, weightKg: number, reps: number): TopSet {
  return {
    id: `${date}__bench`,
    date,
    exerciseId: "bench",
    weightKg,
    reps,
    rir: 2,
    estimated1RmKg: calculateE1Rm(weightKg, reps),
    sets: [
      { weightKg, reps, rir: 2, estimated1RmKg: calculateE1Rm(weightKg, reps) },
      { weightKg: weightKg - 10, reps: reps + 2, rir: 2, estimated1RmKg: calculateE1Rm(weightKg - 10, reps + 2) }
    ],
    updatedAtMs: 1
  };
}

describe("app insights", () => {
  it("summarizes the values available to the rolling recommendation", () => {
    const result = buildRecommendationDataSummary(snapshot([
      {
        date: "2026-06-19",
        dayTypeOverride: "training",
        weightKg: 81.4,
        calories: 2900,
        trainingQualityScore: 8,
        updatedAtMs: 1
      },
      {
        date: "2026-06-20",
        dayTypeOverride: "rest",
        weightKg: 81.5,
        waistCm: 82,
        updatedAtMs: 2
      }
    ]), "2026-06-20");

    expect(result).toMatchObject({
      windowStart: "2026-06-19",
      windowEnd: "2026-06-20",
      entryDays: 2,
      weightDays: 2,
      waistDays: 1,
      calorieDays: 1,
      comparableExercises: 0
    });
  });

  it("does not invent missing calendar records", () => {
    const result = buildRecommendationDataSummary(snapshot([]), "2026-07-03");

    expect(result).toMatchObject({
      windowStart: "2026-06-19",
      windowEnd: "2026-07-03",
      entryDays: 0,
      weightDays: 0,
      waistDays: 0,
      calorieDays: 0,
      comparableExercises: 0
    });
  });

  it("builds a seven-day moving average over available points", () => {
    const series = buildMovingAverageSeries([
      { date: "2026-06-19", value: 80 },
      { date: "2026-06-20", value: 81 },
      { date: "2026-06-21", value: 82 },
      { date: "2026-06-22", value: 83 },
      { date: "2026-06-23", value: 84 },
      { date: "2026-06-24", value: 85 },
      { date: "2026-06-25", value: 86 },
      { date: "2026-06-26", value: 87 }
    ], 7);

    expect(series.at(-1)).toEqual({ date: "2026-06-26", value: 84 });
  });

  it("uses the same prior weigh-ins in both 14-day and 90-day charts", () => {
    const entries: DailyEntry[] = [
      { date: "2026-06-02", weightKg: 80, updatedAtMs: 1 },
      { date: "2026-06-19", weightKg: 83, updatedAtMs: 2 },
      { date: "2026-06-26", weightKg: 86, updatedAtMs: 3 },
      { date: "2026-07-01", weightKg: 99, updatedAtMs: 4 }
    ];
    const recent = buildWeightTrend(entries, "2026-06-30", 14);
    const longer = buildWeightTrend(entries, "2026-06-30", 90);

    expect(recent.points.map(({ date }) => date)).toEqual(["2026-06-19", "2026-06-26"]);
    expect(recent.secondaryPoints.map(({ value }) => value)).toEqual([81.5, 83]);
    expect(longer.secondaryPoints.slice(-2)).toEqual(recent.secondaryPoints);
    expect(buildWeightTrend(entries, "2026-06-01", "all")).toEqual({ points: [], secondaryPoints: [] });
  });

  it("labels PR, neutral, and negative training feedback", () => {
    const previous = topSet("2026-06-19", 100, 8);
    const baseline = workoutE1Rm(previous);

    expect(describeTrainingFeedback(baseline * 1.02, previous)).toMatchObject({
      tone: "positive",
      label: "Nový PR"
    });
    expect(describeTrainingFeedback(baseline * 1.002, previous)).toMatchObject({
      tone: "neutral",
      label: "Stabilné"
    });
    expect(describeTrainingFeedback(baseline * 0.98, previous)).toMatchObject({
      tone: "negative",
      label: "Výkon dole"
    });
  });

  it("selects the previous two best top sets before the current date", () => {
    const best = topSet("2026-06-12", 110, 8);
    const secondBest = topSet("2026-06-05", 105, 8);
    const latestButLower = topSet("2026-06-18", 90, 8);
    const future = topSet("2026-06-26", 140, 8);

    const result = previousBestTopSets(
      [latestButLower, future, secondBest, best],
      "bench",
      "2026-06-19"
    );

    expect(result).toEqual([
      expect.objectContaining({
        label: "Najlepší záznam",
        set: expect.objectContaining({ date: "2026-06-12" })
      }),
      expect.objectContaining({
        label: "Druhý najlepší záznam",
        set: expect.objectContaining({ date: "2026-06-05" })
      })
    ]);
  });

  it("describes a live new PR against the previous best top set", () => {
    const best = topSet("2026-06-12", 100, 8);
    const bestAverage = workoutE1Rm(best);

    expect(describeTrainingFeedback(bestAverage + 2, best)).toMatchObject({
      tone: "positive",
      label: "Nový PR",
      isPr: true,
      deltaKg: 2
    });
  });

  it("summarizes trend changes only when two values exist", () => {
    expect(summarizeTrend([{ date: "2026-06-19", value: 80 }], "kg")).toBe("zbieraj merania");
    expect(summarizeTrend([
      { date: "2026-06-19", value: 80 },
      { date: "2026-06-26", value: 81.2 }
    ], "kg")).toBe("+1.2 kg");
  });

  it("filters custom and phase weight windows while preserving 7-weigh-in moving averages", () => {
    const entries: DailyEntry[] = [
      { date: "2026-10-20", weightKg: 86, calories: 2800, updatedAtMs: 1 },
      { date: "2026-11-02", weightKg: 85, calories: 2100, proteinGrams: 190, carbsGrams: 230, fatGrams: 45, updatedAtMs: 2 },
      { date: "2026-11-10", weightKg: 84.4, calories: 2050, proteinGrams: 186, carbsGrams: 220, fatGrams: 43, updatedAtMs: 3 },
      { date: "2026-11-16", weightKg: 84, calories: 2000, proteinGrams: 194, carbsGrams: 210, fatGrams: 41, updatedAtMs: 4 }
    ];

    const phaseStart = resolvePhaseTrendStartDate(entries, "2026-11-01", "2026-11-16");
    expect(phaseStart).toBe("2026-11-02");

    const phaseWindow = buildWeightTrendWindow(entries, phaseStart, "2026-11-16");
    expect(phaseWindow.points.map((p) => p.date)).toEqual([
      "2026-11-02",
      "2026-11-10",
      "2026-11-16"
    ]);
    // 2026-11-02 moving average still includes 2026-10-20 (86 + 85) / 2 = 85.5
    expect(phaseWindow.secondaryPoints[0]).toEqual({ date: "2026-11-02", value: 85.5 });

    const avg = summarizePeriodNutrition(entries, "2026-11-02", "2026-11-16");
    expect(avg).toEqual({
      days: 3,
      calories: 2050,
      proteinGrams: 190,
      carbsGrams: 220,
      fatGrams: 43
    });
  });

  it("computes the next calorie evaluation countdown across cooldown, missing-data, and ready states", () => {
    const cutProfile: TrackerProfile = {
      ...CALIBRATION_PROFILE,
      phase: "cut",
      preset: "cut_lean",
      startDate: "2026-11-01",
      phaseStartedAtDate: "2026-11-01",
      weeklyRecovery: "good",
      weeklyRecoveryDate: "2026-11-24"
    };

    // 1. Missing data on empty history -> needs 12 logged days (today + 11 days) for 5+5 kcal & 4+4 weights
    const emptyEval = evaluatePhaseCoach({
      profile: cutProfile,
      entries: [],
      targets: [],
      today: "2026-11-24"
    });
    const emptySchedule = describeNextCoachCheckIn({
      evaluation: emptyEval,
      entries: [],
      targets: [],
      rejectedDecisionDates: [],
      alreadyDecided: false,
      today: "2026-11-24"
    });
    expect(emptySchedule.daysRemaining).toBe(11);
    expect(emptySchedule.targetDate).toBe("2026-12-05");
    expect(emptySchedule.label).toContain("za 11 dní");

    // 2. Full 14-day slow cut ready for proposal right now -> Dnes
    const slowEntries: DailyEntry[] = Array.from({ length: 14 }, (_, idx) => {
      const iso = new Date(new Date("2026-11-11T12:00:00Z").getTime() + idx * 86_400_000)
        .toISOString()
        .slice(0, 10) as LocalDate;
      return {
        date: iso,
        weightKg: 85,
        calories: 2100,
        proteinGrams: 190,
        carbsGrams: 234,
        fatGrams: 45,
        updatedAtMs: idx + 1
      };
    });
    const readyEval = evaluatePhaseCoach({
      profile: cutProfile,
      entries: slowEntries,
      targets: [],
      today: "2026-11-24"
    });
    const readySchedule = describeNextCoachCheckIn({
      evaluation: readyEval,
      entries: slowEntries,
      targets: [],
      rejectedDecisionDates: [],
      alreadyDecided: false,
      today: "2026-11-24"
    });
    expect(readySchedule.daysRemaining).toBe(0);
    expect(readySchedule.label).toMatch(/Dnes/i);

    // 3. Target changed 3 days ago -> 13-day span from effectiveDate = 10 days remaining
    const recentTargets = [
      {
        id: "t1",
        effectiveDate: "2026-11-21" as LocalDate,
        daily: cutProfile.dailyTargets,
        training: cutProfile.dailyTargets,
        rest: cutProfile.dailyTargets,
        reason: "Adjust",
        createdAtMs: 1
      }
    ];
    const cooldownEval = evaluatePhaseCoach({
      profile: cutProfile,
      entries: slowEntries,
      targets: recentTargets,
      today: "2026-11-24"
    });
    const cooldownSchedule = describeNextCoachCheckIn({
      evaluation: cooldownEval,
      entries: slowEntries,
      targets: recentTargets,
      rejectedDecisionDates: [],
      alreadyDecided: false,
      today: "2026-11-24"
    });
    expect(cooldownSchedule.daysRemaining).toBe(10);
    expect(cooldownSchedule.targetDate).toBe("2026-12-04");
  });
});
