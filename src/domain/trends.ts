import type { ExercisePhaseEvaluation } from "./performance";
import { RECOMMENDATION_CONFIG } from "./recommendationConfig";
import type { NutritionPhase } from "./types";

export type TrendTone = "positive" | "negative" | "neutral" | "warning";

export interface TrendClassification {
  tone: TrendTone;
  className: string;
  badge: "zlepšenie" | "pokles" | "bez zmeny" | "málo dát" | "stabilné";
  label?: string;
}

export interface WeightTrendInput {
  weeklyChangePct: number;
  targetGainMinPct: number;
  targetGainMaxPct: number;
}

export const CALORIE_ADHERENCE_GOOD_MAX_PCT =
  RECOMMENDATION_CONFIG.maxCalorieMeanAbsoluteErrorPct;
export const FAST_WEIGHT_GAIN_WEEKLY_PCT =
  RECOMMENDATION_CONFIG.warningGainMaxPctPerWeek;
export const FAST_WEIGHT_LOSS_WEEKLY_PCT = -0.5;
export const WAIST_WARNING_CHANGE_CM = 0.1;
export const WAIST_DANGER_CHANGE_CM =
  RECOMMENDATION_CONFIG.waistWarningCmPerWeek;

const positive = (
  badge: TrendClassification["badge"] = "zlepšenie",
  className = "trend-positive"
): TrendClassification => ({
  tone: "positive",
  className,
  badge
});

const negative = (className = "trend-negative"): TrendClassification => ({
  tone: "negative",
  className,
  badge: "pokles"
});

const warning = (): TrendClassification => ({
  tone: "warning",
  className: "status-warning",
  badge: "pokles"
});

const neutral = (
  badge: TrendClassification["badge"] = "bez zmeny"
): TrendClassification => ({
  tone: "neutral",
  className: "trend-neutral",
  badge
});

function finite(value: number): boolean {
  return Number.isFinite(value);
}

export function classifyPhaseStrengthTrend(
  evaluation: Pick<ExercisePhaseEvaluation, "status" | "tone" | "badgeLabel">
): TrendClassification {
  if (evaluation.status === "no_data") {
    return { ...neutral("málo dát"), label: evaluation.badgeLabel };
  }
  if (evaluation.tone === "positive") {
    return {
      tone: "positive",
      className: "status-good",
      badge: evaluation.status === "maintained" ? "stabilné" : "zlepšenie",
      label: evaluation.badgeLabel
    };
  }
  if (evaluation.tone === "warning") {
    return {
      tone: "warning",
      className: "status-warning",
      badge: "pokles",
      label: evaluation.badgeLabel
    };
  }
  if (evaluation.tone === "negative") {
    return {
      tone: "negative",
      className: "status-danger",
      badge: "pokles",
      label: evaluation.badgeLabel
    };
  }
  return {
    ...neutral("stabilné"),
    label: evaluation.badgeLabel
  };
}

export function classifyRelativeStrengthTrend(
  relativeStrengthPercent: number | null,
  phase: NutritionPhase
): TrendClassification {
  if (relativeStrengthPercent === null || !finite(relativeStrengthPercent)) {
    return { ...neutral("málo dát"), label: "Zbierame dáta" };
  }

  if (phase === "cut" || phase === "maintenance") {
    if (relativeStrengthPercent >= 1.0) {
      return {
        tone: "positive",
        className: "status-good",
        badge: "zlepšenie",
        label: "Rast relat. sily"
      };
    }
    if (relativeStrengthPercent >= -1.0) {
      return {
        tone: "positive",
        className: "status-good",
        badge: "stabilné",
        label: "Sila udržaná"
      };
    }
    if (relativeStrengthPercent >= -3.0) {
      return {
        tone: "warning",
        className: "status-warning",
        badge: "pokles",
        label: "Mierny výkyv"
      };
    }
    return {
      tone: "negative",
      className: "status-danger",
      badge: "pokles",
      label: "Pokles sily"
    };
  }

  // lean_bulk
  if (relativeStrengthPercent >= 0.5) {
    return {
      tone: "positive",
      className: "status-good",
      badge: "zlepšenie",
      label: "Progres"
    };
  }
  if (relativeStrengthPercent >= -1.5) {
    return {
      tone: "neutral",
      className: "trend-neutral",
      badge: "stabilné",
      label: "Stabilná"
    };
  }
  if (relativeStrengthPercent >= -3.0) {
    return {
      tone: "warning",
      className: "status-warning",
      badge: "pokles",
      label: "Pokles"
    };
  }
  return {
    tone: "negative",
    className: "status-danger",
    badge: "pokles",
    label: "Pokles sily"
  };
}

export function classifyPhaseWeightTrend(params: {
  weeklyChangePct: number | null;
  targetRangePct: [number, number];
  tolerancePctPoints: number;
}): TrendClassification {
  const { weeklyChangePct, targetRangePct, tolerancePctPoints } = params;
  if (weeklyChangePct === null || !finite(weeklyChangePct)) {
    return neutral("málo dát");
  }
  const [minPct, maxPct] = targetRangePct;
  if (weeklyChangePct >= minPct && weeklyChangePct <= maxPct) {
    return positive("zlepšenie", "status-good");
  }
  if (
    weeklyChangePct >= minPct - tolerancePctPoints &&
    weeklyChangePct <= maxPct + tolerancePctPoints
  ) {
    return positive("stabilné", "status-good");
  }
  const extremeMargin = tolerancePctPoints + 0.2;
  if (
    weeklyChangePct < minPct - extremeMargin ||
    weeklyChangePct > maxPct + extremeMargin
  ) {
    return negative("status-danger");
  }
  return warning();
}

export function classifyStrengthTrend(change: number): TrendClassification {
  if (!finite(change)) return neutral("málo dát");
  if (change > 0) return positive();
  if (change < 0) return negative();
  return neutral();
}

export function classifyWeightTrend({
  weeklyChangePct,
  targetGainMinPct,
  targetGainMaxPct
}: WeightTrendInput): TrendClassification {
  if (
    !finite(weeklyChangePct) ||
    !finite(targetGainMinPct) ||
    !finite(targetGainMaxPct)
  ) {
    return neutral("málo dát");
  }

  if (weeklyChangePct < 0) return negative();
  if (
    weeklyChangePct >= targetGainMinPct &&
    weeklyChangePct <= targetGainMaxPct
  ) {
    return positive();
  }
  if (weeklyChangePct > FAST_WEIGHT_GAIN_WEEKLY_PCT) return negative();
  if (weeklyChangePct > targetGainMaxPct) return warning();
  return neutral();
}

export function classifyWaistTrend(changeCm: number): TrendClassification {
  if (!finite(changeCm)) return neutral("málo dát");
  if (changeCm >= WAIST_DANGER_CHANGE_CM) return negative();
  if (changeCm >= WAIST_WARNING_CHANGE_CM) return warning();
  if (changeCm < 0) return positive();
  return neutral();
}

export function classifyCalorieAdherence(
  adherencePct: number | null
): TrendClassification {
  if (adherencePct === null || !finite(adherencePct)) return neutral("málo dát");
  return adherencePct <= CALORIE_ADHERENCE_GOOD_MAX_PCT
    ? { ...positive(), className: "status-good" }
    : negative("status-danger");
}

export function classifyCalorieAdherenceTrend(
  currentAdherencePct: number | null,
  previousAdherencePct: number | null
): TrendClassification {
  if (
    currentAdherencePct === null ||
    previousAdherencePct === null ||
    !finite(currentAdherencePct) ||
    !finite(previousAdherencePct)
  ) {
    return neutral("málo dát");
  }

  if (currentAdherencePct < previousAdherencePct) return positive();
  if (currentAdherencePct > previousAdherencePct) return negative();
  return neutral();
}
