import { describe, expect, it } from "vitest";
import { CALIBRATION_PROFILE } from "../domain/defaults";
import { calculateE1Rm, workoutE1Rm } from "../domain/performance";
import type { DailyEntry, LocalDate, TopSet, TrackerProfile, TrainingDayPlan } from "../domain/types";
import type { TrackerSnapshot } from "../data/trackerData";
import {
  buildRecommendationDataSummary,
  buildMovingAverageSeries,
  buildWeightTrend,
  describeTrainingFeedback,
  previousBestTopSets,
  summarizeTrend
} from "./insights";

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
});
