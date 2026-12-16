import { summarizePerformance, workoutE1Rm } from "../domain/performance";
import type { DailyEntry, LocalDate, TopSet } from "../domain/types";
import { buildDailySeries, type ProgressPoint, type ProgressRange } from "../domain/progress";
import type { TrackerSnapshot } from "../data/trackerData";
import { subDays } from "date-fns";
import { fromLocalDate, toLocalDate } from "../domain/date";
import { RECOMMENDATION_CONFIG } from "../domain/recommendationConfig";
import { deriveRecommendationStart } from "./recommendationFlow";

export interface RecommendationDataSummary {
  windowStart: LocalDate;
  windowEnd: LocalDate;
  entryDays: number;
  weightDays: number;
  waistDays: number;
  calorieDays: number;
  comparableExercises: number;
}

export type FeedbackTone = "positive" | "neutral" | "negative";

export interface TrainingFeedback {
  tone: FeedbackTone;
  label: string;
  detail: string;
  percentChange: number | null;
  deltaKg: number | null;
  isPr: boolean;
}

export interface PreviousBestTopSet {
  label: "Najlepší záznam" | "Druhý najlepší záznam";
  set: TopSet;
  e1RmKg: number;
}

function finite(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value);
}

export function buildRecommendationDataSummary(
  snapshot: TrackerSnapshot,
  today: LocalDate
): RecommendationDataSummary {
  const profile = snapshot.profile;
  if (!profile) {
    return {
      windowStart: today,
      windowEnd: today,
      entryDays: 0,
      weightDays: 0,
      waistDays: 0,
      calorieDays: 0,
      comparableExercises: 0
    };
  }

  const markerStart = deriveRecommendationStart(
    profile,
    snapshot.targets,
    snapshot.recommendations,
    today
  );
  const rollingStart = toLocalDate(
    subDays(fromLocalDate(today), RECOMMENDATION_CONFIG.rollingWindowDays - 1)
  );
  const windowStart = markerStart > rollingStart ? markerStart : rollingStart;
  const entriesByDate = new Map(
    snapshot.dailyEntries
      .filter((entry) => entry.date >= windowStart && entry.date <= today)
      .sort((a, b) => a.updatedAtMs - b.updatedAtMs)
      .map((entry) => [entry.date, entry])
  );
  const entries = [...entriesByDate.values()];

  return {
    windowStart,
    windowEnd: today,
    entryDays: entries.length,
    weightDays: entries.filter((entry) => finite(entry.weightKg)).length,
    waistDays: entries.filter((entry) => finite(entry.waistCm)).length,
    calorieDays: entries.filter((entry) => finite(entry.calories)).length,
    comparableExercises: summarizePerformance(snapshot.topSets, today).comparableExercises
  };
}

export function buildMovingAverageSeries(
  points: ProgressPoint[],
  windowSize: number
): ProgressPoint[] {
  return points.map((point, index) => {
    const window = points.slice(Math.max(0, index - windowSize + 1), index + 1);
    return {
      date: point.date,
      value: window.reduce((sum, item) => sum + item.value, 0) / window.length
    };
  });
}

export function buildWeightTrend(entries: DailyEntry[], endDate: LocalDate, range: ProgressRange) {
  const history = buildDailySeries(entries, "weightKg", endDate, "all");
  const start = range === "all" ? undefined : toLocalDate(subDays(fromLocalDate(endDate), range - 1));
  const points = start ? history.filter((point) => point.date >= start) : history;
  const secondaryPoints = points.length
    ? buildMovingAverageSeries(history.slice(-points.length - 6), 7).slice(-points.length)
    : [];
  return { points, secondaryPoints };
}

export function summarizeTrend(points: ProgressPoint[], unit: string) {
  if (points.length < 2) return "zbieraj merania";
  const change = points.at(-1)!.value - points[0].value;
  return `${change >= 0 ? "+" : ""}${change.toFixed(1)} ${unit}`;
}

export function previousBestTopSets(
  sets: TopSet[],
  exerciseId: string,
  beforeDate: LocalDate
): PreviousBestTopSet[] {
  const labels: Array<PreviousBestTopSet["label"]> = [
    "Najlepší záznam",
    "Druhý najlepší záznam"
  ];

  return [...sets]
    .filter((set) => set.exerciseId === exerciseId && set.date < beforeDate)
    .sort((left, right) => {
      const e1RmDiff = workoutE1Rm(right) - workoutE1Rm(left);
      if (e1RmDiff !== 0) return e1RmDiff;
      const dateDiff = right.date.localeCompare(left.date);
      if (dateDiff !== 0) return dateDiff;
      const updatedDiff = right.updatedAtMs - left.updatedAtMs;
      return updatedDiff !== 0 ? updatedDiff : right.id.localeCompare(left.id);
    })
    .slice(0, 2)
    .map((set, index) => ({
      label: labels[index],
      set,
      e1RmKg: workoutE1Rm(set)
    }));
}

export function describeTrainingFeedback(
  averageE1Rm: number | null,
  previous: TopSet | undefined
): TrainingFeedback {
  if (averageE1Rm === null || !previous) {
    return {
      tone: "neutral",
      label: "Zbieraj dáta",
      detail: "Porovnanie sa zobrazí po ďalšom top sete.",
      percentChange: null,
      deltaKg: null,
      isPr: false
    };
  }

  const previousAverage = workoutE1Rm(previous);
  const deltaKg = averageE1Rm - previousAverage;
  const percentChange = ((averageE1Rm - previousAverage) / previousAverage) * 100;
  const isPr = percentChange > 0.5;
  if (percentChange >= 1) {
    return {
      tone: "positive",
      label: isPr ? "Nový PR" : "Výkon hore",
      detail: `+${deltaKg.toFixed(1)} kg / +${percentChange.toFixed(1)} % oproti najlepšiemu záznamu`,
      percentChange,
      deltaKg,
      isPr
    };
  }
  if (percentChange <= -1) {
    return {
      tone: "negative",
      label: "Výkon dole",
      detail: `${deltaKg.toFixed(1)} kg / ${percentChange.toFixed(1)} % oproti najlepšiemu záznamu`,
      percentChange,
      deltaKg,
      isPr
    };
  }

  return {
    tone: "neutral",
    label: "Stabilné",
    detail: `${deltaKg >= 0 ? "+" : ""}${deltaKg.toFixed(1)} kg / ${percentChange >= 0 ? "+" : ""}${percentChange.toFixed(1)} % oproti najlepšiemu záznamu`,
    percentChange,
    deltaKg,
    isPr
  };
}
