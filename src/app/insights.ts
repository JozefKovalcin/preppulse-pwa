import { addDays, differenceInCalendarDays, subDays } from "date-fns";
import type { CoachEvaluation } from "../domain/coachingEngine";
import { formatSlovakDate, fromLocalDate, toLocalDate } from "../domain/date";
import { summarizePerformance, workoutE1Rm } from "../domain/performance";
import { resolveDailyEntryCalories } from "../domain/phasePresets";
import {
  buildDailySeries,
  type ProgressPoint,
  type ProgressRange
} from "../domain/progress";
import { RECOMMENDATION_CONFIG } from "../domain/recommendationConfig";
import type {
  DailyEntry,
  LocalDate,
  TargetPeriod,
  TopSet
} from "../domain/types";
import type { TrackerSnapshot } from "../data/trackerData";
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

export interface PeriodNutritionSummary {
  days: number;
  calories: number | null;
  proteinGrams: number | null;
  carbsGrams: number | null;
  fatGrams: number | null;
}

export interface NextCoachCheckIn {
  daysRemaining: number;
  targetDate: LocalDate;
  label: string;
}

function finite(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value);
}

function isValidWeightVal(value: number | undefined): value is number {
  return finite(value) && value >= 25 && value <= 400;
}

function isValidKcalVal(value: number | undefined): value is number {
  return finite(value) && value >= 400 && value <= 10_000;
}

function formatSlovakDays(days: number): string {
  if (days === 1) return "1 deň";
  if (days >= 2 && days <= 4) return `${days} dni`;
  return `${days} dní`;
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

export function buildWeightTrendWindow(
  entries: DailyEntry[],
  startDate: LocalDate | undefined,
  endDate: LocalDate
) {
  const history = buildDailySeries(entries, "weightKg", endDate, "all");
  const fullAverages = buildMovingAverageSeries(history, 7);
  const points = startDate
    ? history.filter((point) => point.date >= startDate)
    : history;
  const secondaryPoints = startDate
    ? fullAverages.filter((point) => point.date >= startDate)
    : fullAverages;
  return { points, secondaryPoints };
}

export function buildWeightTrend(
  entries: DailyEntry[],
  endDate: LocalDate,
  range: ProgressRange
) {
  const start =
    range === "all"
      ? undefined
      : toLocalDate(subDays(fromLocalDate(endDate), range - 1));
  return buildWeightTrendWindow(entries, start, endDate);
}

export function resolvePhaseTrendStartDate(
  entries: DailyEntry[],
  phaseStartedAtDate: LocalDate | undefined,
  endDate: LocalDate
): LocalDate | undefined {
  const weightDates = entries
    .filter((entry) => entry.date <= endDate && isValidWeightVal(entry.weightKg))
    .map((entry) => entry.date)
    .sort();
  if (phaseStartedAtDate && phaseStartedAtDate <= endDate) {
    const inPhase = weightDates.filter((date) => date >= phaseStartedAtDate);
    if (inPhase.length > 0) return inPhase[0];
    if (weightDates.length === 0) return phaseStartedAtDate;
  }
  return weightDates[0] ?? phaseStartedAtDate;
}

export function summarizePeriodNutrition(
  entries: DailyEntry[],
  startDate: LocalDate | undefined,
  endDate: LocalDate
): PeriodNutritionSummary {
  const byDate = new Map<LocalDate, DailyEntry>();
  for (const entry of entries) {
    if (entry.date > endDate) continue;
    if (startDate && entry.date < startDate) continue;
    const prev = byDate.get(entry.date);
    if (!prev || entry.updatedAtMs >= prev.updatedAtMs) {
      byDate.set(entry.date, entry);
    }
  }

  const kcalValues: number[] = [];
  const pValues: number[] = [];
  const cValues: number[] = [];
  const fValues: number[] = [];

  for (const entry of byDate.values()) {
    const kcal = resolveDailyEntryCalories(entry);
    if (finite(kcal)) kcalValues.push(kcal);
    if (finite(entry.proteinGrams)) pValues.push(entry.proteinGrams);
    if (finite(entry.carbsGrams)) cValues.push(entry.carbsGrams);
    if (finite(entry.fatGrams)) fValues.push(entry.fatGrams);
  }

  const avgRounded = (list: number[]) =>
    list.length > 0
      ? Math.round(list.reduce((sum, v) => sum + v, 0) / list.length)
      : null;

  return {
    days: Math.max(kcalValues.length, pValues.length, cValues.length, fValues.length),
    calories: avgRounded(kcalValues),
    proteinGrams: avgRounded(pValues),
    carbsGrams: avgRounded(cValues),
    fatGrams: avgRounded(fValues)
  };
}

export function describeNextCoachCheckIn(input: {
  evaluation: CoachEvaluation;
  entries: DailyEntry[];
  targets: TargetPeriod[];
  rejectedDecisionDates: LocalDate[];
  alreadyDecided: boolean;
  today: LocalDate;
}): NextCoachCheckIn {
  const {
    evaluation,
    entries,
    targets,
    rejectedDecisionDates,
    alreadyDecided,
    today
  } = input;

  const canAct =
    !alreadyDecided &&
    (evaluation.action === "increase" || evaluation.action === "decrease") &&
    evaluation.suggestedTargets !== undefined;

  if (canAct) {
    return {
      daysRemaining: 0,
      targetDate: today,
      label: `Dnes (${formatSlovakDate(today)}) · návrh pripravený`
    };
  }

  if (!alreadyDecided && evaluation.statusLabel === "KONTROLA REGENERÁCIE") {
    return {
      daysRemaining: 0,
      targetDate: today,
      label: `Dnes (${formatSlovakDate(today)}) · po potvrdení regenerácie`
    };
  }

  const byDate = new Map<LocalDate, DailyEntry>();
  for (const entry of entries) {
    if (entry.date > today) continue;
    const prev = byDate.get(entry.date);
    if (!prev || entry.updatedAtMs >= prev.updatedAtMs) {
      byDate.set(entry.date, entry);
    }
  }

  const todayDate = fromLocalDate(today);
  const latestTargetDate = [...targets]
    .map((t) => t.effectiveDate)
    .filter((d) => d <= today)
    .sort()
    .at(-1);
  const latestRejectedDate = [...rejectedDecisionDates]
    .filter((d) => d <= today)
    .sort()
    .at(-1);

  const hasWeightOn = (iso: LocalDate): boolean => {
    if (iso > today) return true;
    const existing = byDate.get(iso);
    if (existing && isValidWeightVal(existing.weightKg)) return true;
    return iso === today;
  };

  const hasKcalOn = (iso: LocalDate): boolean => {
    if (iso > today) return true;
    const existing = byDate.get(iso);
    if (existing && isValidKcalVal(resolveDailyEntryCalories(existing))) return true;
    return iso === today;
  };

  const minOffset = alreadyDecided ? 1 : 0;
  let unlockedOffset = 14;

  for (let offset = minOffset; offset <= 30; offset++) {
    const candidate = addDays(todayDate, offset);
    if (
      latestTargetDate &&
      differenceInCalendarDays(candidate, fromLocalDate(latestTargetDate)) < 13
    ) {
      continue;
    }
    if (
      latestRejectedDate &&
      differenceInCalendarDays(candidate, fromLocalDate(latestRejectedDate)) < 7
    ) {
      continue;
    }

    let recentW = 0;
    let recentK = 0;
    let prevW = 0;
    let prevK = 0;

    for (let age = 0; age < 14; age++) {
      const dIso = toLocalDate(subDays(candidate, age));
      const w = hasWeightOn(dIso);
      const k = hasKcalOn(dIso);
      if (age < 7) {
        if (w) recentW++;
        if (k) recentK++;
      } else {
        if (w) prevW++;
        if (k) prevK++;
      }
    }

    if (recentW >= 4 && recentK >= 5 && prevW >= 4 && prevK >= 5) {
      unlockedOffset = offset;
      break;
    }
  }

  if (unlockedOffset === 0) {
    const tomorrow = toLocalDate(addDays(todayDate, 1));
    return {
      daysRemaining: 1,
      targetDate: tomorrow,
      label: `za 1 deň (${formatSlovakDate(tomorrow)})`
    };
  }

  const targetDate = toLocalDate(addDays(todayDate, unlockedOffset));
  return {
    daysRemaining: unlockedOffset,
    targetDate,
    label: `za ${formatSlovakDays(unlockedOffset)} (${formatSlovakDate(targetDate)})`
  };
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
