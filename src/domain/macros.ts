import { weekdayIso } from "./date";
import { RECOMMENDATION_CONFIG } from "./recommendationConfig";
import type {
  DayType,
  LocalDate,
  MacroTargets,
  TargetPeriod,
  TrainingDayPlan
} from "./types";

export interface LeanBulkMacroInput {
  calories: number;
  weightKg: number;
  proteinGPerKg: number;
  fatGPerKg: number;
}

export interface WeeklyCalorieDistribution {
  averageCalories: number;
  trainingCalories: number;
  restCalories: number;
  trainingDaysPerWeek: number;
}

export function calculateMacros(
  calories: number,
  proteinGrams: number,
  fatGrams: number
): MacroTargets {
  return {
    calories,
    proteinGrams,
    carbsGrams: (calories - proteinGrams * 4 - fatGrams * 9) / 4,
    fatGrams
  };
}

export function calculateLeanBulkMacros({
  calories,
  weightKg,
  proteinGPerKg,
  fatGPerKg
}: LeanBulkMacroInput): MacroTargets {
  if (!Number.isFinite(calories) || calories <= 0) {
    throw new Error("Kalorický cieľ musí byť kladné číslo.");
  }
  if (!Number.isFinite(weightKg) || weightKg <= 0) {
    throw new Error("Hmotnosť musí byť kladné číslo.");
  }
  if (
    !Number.isFinite(proteinGPerKg) ||
    proteinGPerKg < RECOMMENDATION_CONFIG.minimumProteinGPerKg ||
    proteinGPerKg > RECOMMENDATION_CONFIG.maximumProteinGPerKg
  ) {
    throw new Error("Bielkoviny musia byť v povolenom rozsahu.");
  }
  if (
    !Number.isFinite(fatGPerKg) ||
    fatGPerKg < RECOMMENDATION_CONFIG.minimumFatGPerKg ||
    fatGPerKg > RECOMMENDATION_CONFIG.maximumFatGPerKg
  ) {
    throw new Error("Tuky musia byť v povolenom rozsahu.");
  }

  const proteinGrams = Math.round(weightKg * proteinGPerKg);
  const fatGrams = Math.round(weightKg * fatGPerKg);
  const carbsGrams = (calories - proteinGrams * 4 - fatGrams * 9) / 4;
  if (carbsGrams < 0) {
    throw new Error("Kalorický cieľ je príliš nízky pre zvolené bielkoviny a tuky.");
  }

  return { calories, proteinGrams, carbsGrams, fatGrams };
}

function roundToNearest25(value: number) {
  return Math.round(value / 25) * 25;
}

export function distributeWeeklyCalories(
  averageCalories: number,
  plan: TrainingDayPlan[],
  trainingDayPremiumKcal: number
): WeeklyCalorieDistribution {
  if (!Number.isFinite(averageCalories) || averageCalories <= 0) {
    throw new Error("Priemerné kalórie musia byť kladné číslo.");
  }
  if (!Number.isFinite(trainingDayPremiumKcal) || trainingDayPremiumKcal < 0) {
    throw new Error("Rozdiel tréningového dňa nemôže byť záporný.");
  }

  const trainingDaysPerWeek = new Set(
    plan.filter((day) => day.enabled).map((day) => day.weekday)
  ).size;
  const effectivePremium = trainingDaysPerWeek === 0 || trainingDaysPerWeek === 7
    ? 0
    : trainingDayPremiumKcal;
  const restCalories = roundToNearest25(
    averageCalories - (trainingDaysPerWeek / 7) * effectivePremium
  );
  const trainingCalories = roundToNearest25(restCalories + effectivePremium);
  const actualAverage =
    (trainingCalories * trainingDaysPerWeek +
      restCalories * (7 - trainingDaysPerWeek)) /
    7;

  return {
    averageCalories: Math.round(actualAverage),
    trainingCalories,
    restCalories,
    trainingDaysPerWeek
  };
}

export function resolveDayType(
  date: LocalDate,
  plan: TrainingDayPlan[],
  override?: DayType
): DayType {
  if (override) {
    return override;
  }

  return plan.find((day) => day.weekday === weekdayIso(date))?.enabled ? "training" : "rest";
}

export function compareTargetPeriodsAsc(
  a: TargetPeriod,
  b: TargetPeriod,
  aIndex = 0,
  bIndex = 0
): number {
  const byDate = a.effectiveDate.localeCompare(b.effectiveDate);
  if (byDate !== 0) return byDate;
  const byCreated = (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0);
  if (byCreated !== 0) return byCreated;
  if (aIndex !== bIndex) return aIndex - bIndex;
  return a.id.localeCompare(b.id);
}

export function compareTargetPeriodsDesc(
  a: TargetPeriod,
  b: TargetPeriod,
  aIndex = 0,
  bIndex = 0
): number {
  return compareTargetPeriodsAsc(b, a, bIndex, aIndex);
}

export function sortTargetPeriodsAsc(targets: TargetPeriod[]): TargetPeriod[] {
  return targets
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => compareTargetPeriodsAsc(a.item, b.item, a.idx, b.idx))
    .map(({ item }) => item);
}

export function sortTargetPeriodsDesc(targets: TargetPeriod[]): TargetPeriod[] {
  return targets
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => compareTargetPeriodsDesc(a.item, b.item, a.idx, b.idx))
    .map(({ item }) => item);
}
