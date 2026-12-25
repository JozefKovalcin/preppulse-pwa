import { formatSlovakDate } from "./date";
import {
  evaluatePhaseCoach,
  type CoachEvaluation
} from "./coachingEngine";
import {
  resolveDailyEntryCalories,
  resolveTargetRateRange
} from "./phasePresets";
import type {
  DailyEntry,
  LocalDate,
  MacroTargets,
  TargetPeriod,
  TrackerProfile
} from "./types";

export const EARLY_SIGNAL_WINDOW_DAYS = 6;
export const EARLY_SIGNAL_MIN_WEIGHTS = 4;
export const EARLY_SIGNAL_MIN_KCAL_DAYS = 4;
export const EARLY_SIGNAL_MIN_SPAN_DAYS = 3;
export const MIN_DAYS_AFTER_TARGET_CHANGE = 5;
export const WATER_SPIKE_THRESHOLD_PCT = 0.8;
export const ADHERENCE_DRIFT_KCAL = 100;

export type EarlySignalKind =
  | "plateau"
  | "too_fast"
  | "too_slow"
  | "water_spike"
  | "adherence_drift";

export interface EarlyCoachSignalInput {
  profile: TrackerProfile;
  entries: DailyEntry[];
  targets: TargetPeriod[];
  activeCalories: number;
  rejectedDecisionDates?: LocalDate[];
  repeatedStrengthDecline?: boolean;
  today: LocalDate;
  evaluation: CoachEvaluation;
  nextCheckInDaysRemaining: number;
  previousAdaptiveTdeeKcal?: number;
}

export interface EarlyCoachSignal {
  kind: EarlySignalKind;
  tone: "amber" | "blue";
  badgeLabel: string;
  summary: string;
  forecastLabel?: string;
  canApplyEarly: boolean;
  needsRecoveryCheck?: boolean;
  action?: "increase" | "decrease";
  calorieDelta?: number;
  suggestedTargets?: MacroTargets;
  predictedCheckInDate?: LocalDate;
  shortDaysCount: number;
  recentAvgWeightKg: number;
  recentAvgKcal: number;
}

function dayNum(date: string | undefined): number {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return Number.NaN;
  const ms = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.round(ms / 86_400_000) : Number.NaN;
}

function dayToIso(day: number): LocalDate {
  return new Date(day * 86_400_000).toISOString().slice(0, 10) as LocalDate;
}

function isValidWeight(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 25 && value <= 400;
}

function isValidKcal(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 400 && value <= 10_000;
}

function mean(values: number[]): number {
  return values.reduce((sum, item) => sum + item, 0) / values.length;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function fmtSk(value: number, digits = 1): string {
  return value.toLocaleString("sk-SK", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  });
}

function fmtKcalDelta(delta: number): string {
  const sign = delta < 0 ? "−" : delta > 0 ? "+" : "";
  return `${sign}${Math.abs(Math.round(delta)).toLocaleString("sk-SK")} kcal`;
}

function formatSlovakDays(days: number): string {
  if (days === 1) return "1 deň";
  if (days >= 2 && days <= 4) return `${days} dni`;
  return `${days} dní`;
}

function olsSlope(
  weighings: Array<{ day: number; weightKg: number }>
): { pctPerWeek: number; kgPerDay: number } | null {
  if (weighings.length < 2) return null;
  const avgDay = mean(weighings.map((item) => item.day));
  const avgWeight = mean(weighings.map((item) => item.weightKg));
  let cross = 0;
  let daySquares = 0;
  for (const item of weighings) {
    const dist = item.day - avgDay;
    cross += dist * (item.weightKg - avgWeight);
    daySquares += dist * dist;
  }
  if (daySquares === 0 || avgWeight <= 0) return null;
  const kgPerDay = cross / daySquares;
  if (!Number.isFinite(kgPerDay)) return null;
  return {
    pctPerWeek: (700 * kgPerDay) / avgWeight,
    kgPerDay
  };
}

function describeStrengthContext(
  phase: TrackerProfile["phase"],
  repeatedStrengthDecline: boolean
): string {
  if (phase === "cut") {
    return repeatedStrengthDecline ? "pozor na pokles sily" : "sila drží";
  }
  if (phase === "lean_bulk") {
    return repeatedStrengthDecline ? "sila mierne stagnuje" : "sila v poriadku";
  }
  return repeatedStrengthDecline ? "pozor na pokles sily" : "výkon stabilný";
}

export function evaluateEarlyCoachSignal(
  input: EarlyCoachSignalInput
): EarlyCoachSignal | null {
  const {
    profile,
    targets,
    activeCalories,
    rejectedDecisionDates,
    repeatedStrengthDecline = false,
    today,
    evaluation,
    nextCheckInDaysRemaining,
    previousAdaptiveTdeeKcal
  } = input;

  // Never compete with an actionable official recommendation or safety holds
  if (evaluation.action === "increase" || evaluation.action === "decrease") {
    return null;
  }
  if (profile.redWarningSigns || profile.waterFluctuation) {
    return null;
  }
  if (!evaluation.lastEntryDate) {
    return null;
  }

  const nowDay = dayNum(today);
  const lastDay = dayNum(evaluation.lastEntryDate);
  if (!Number.isFinite(nowDay) || !Number.isFinite(lastDay)) {
    return null;
  }
  if (nowDay - lastDay > 2) {
    return null;
  }

  // Wait at least 5 days after a target change to avoid glycogen transition noise
  const latestTargetDate = [...targets]
    .map((target) => target.effectiveDate)
    .filter((date) => date <= today)
    .sort()
    .at(-1);
  if (
    latestTargetDate &&
    lastDay - dayNum(latestTargetDate) < MIN_DAYS_AFTER_TARGET_CHANGE
  ) {
    return null;
  }

  const byDate = new Map<LocalDate, DailyEntry>();
  for (const entry of input.entries) {
    const d = dayNum(entry.date);
    if (!Number.isFinite(d) || entry.date > today) continue;
    const prev = byDate.get(entry.date);
    if (!prev || entry.updatedAtMs >= prev.updatedAtMs) {
      byDate.set(entry.date, entry);
    }
  }

  const deduped = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const shortEntries = deduped.filter((entry) => {
    const age = lastDay - dayNum(entry.date);
    return age >= 0 && age < EARLY_SIGNAL_WINDOW_DAYS;
  });

  const shortWeights = shortEntries
    .filter((entry) => isValidWeight(entry.weightKg))
    .map((entry) => ({ day: dayNum(entry.date), weightKg: entry.weightKg! }));
  const shortKcalValues = shortEntries
    .map((entry) => resolveDailyEntryCalories(entry))
    .filter(isValidKcal);

  if (
    shortWeights.length < EARLY_SIGNAL_MIN_WEIGHTS ||
    shortKcalValues.length < EARLY_SIGNAL_MIN_KCAL_DAYS
  ) {
    return null;
  }

  const spanDays = shortWeights.at(-1)!.day - shortWeights[0].day;
  if (spanDays < EARLY_SIGNAL_MIN_SPAN_DAYS) {
    return null;
  }

  const recentAvgWeightKg = mean(shortWeights.map((item) => item.weightKg));
  const recentAvgKcal = mean(shortKcalValues);
  const shortDaysCount = shortWeights.length;

  // 1. Filter 1-day water spike vs median of preceding weighings
  const priorWeights = shortWeights.slice(0, -1).map((item) => item.weightKg);
  const latestWeight = shortWeights.at(-1)!.weightKg;
  const baselineMedian = median(priorWeights);
  if (baselineMedian > 0) {
    const jumpKg = latestWeight - baselineMedian;
    const jumpPct = (Math.abs(jumpKg) / baselineMedian) * 100;
    if (jumpPct > WATER_SPIKE_THRESHOLD_PCT) {
      const sign = jumpKg > 0 ? "+" : "−";
      return {
        kind: "water_spike",
        tone: "blue",
        badgeLabel: "Pravdepodobný výkyv vody",
        summary: `Posledná váha skočila o ${sign}${fmtSk(Math.abs(jumpKg), 1)} kg oproti predošlým dňom (${fmtSk(baselineMedian, 1)} kg). Počkaj 1–2 dni, kým sa váha ustáli.`,
        canApplyEarly: false,
        shortDaysCount,
        recentAvgWeightKg,
        recentAvgKcal
      };
    }
  }

  // 2. Compare short-term OLS trend against phase target band
  const slope = olsSlope(shortWeights);
  if (!slope) {
    return null;
  }

  const [minPct, maxPct] = resolveTargetRateRange(profile);
  const tol =
    Number.isFinite(profile.tolerancePctPoints) &&
    profile.tolerancePctPoints >= 0 &&
    profile.tolerancePctPoints <= 0.3
      ? profile.tolerancePctPoints
      : 0.15;

  const isHeavierThanTarget = slope.pctPerWeek > maxPct + tol;
  const isLighterThanTarget = slope.pctPerWeek < minPct - tol;

  if (!isHeavierThanTarget && !isLighterThanTarget) {
    return null;
  }

  // 3. Adherence drift guard: check whether intake itself explains the trend
  const targetKcal =
    Number.isFinite(activeCalories) && activeCalories > 0
      ? activeCalories
      : profile.dailyTargets.calories;
  const kcalDiff = Math.round(recentAvgKcal - targetKcal);

  if (
    (isHeavierThanTarget && kcalDiff >= ADHERENCE_DRIFT_KCAL) ||
    (isLighterThanTarget && kcalDiff <= -ADHERENCE_DRIFT_KCAL)
  ) {
    const direction = kcalDiff > 0 ? "nad cieľom" : "pod cieľom";
    const sign = kcalDiff > 0 ? "+" : "−";
    return {
      kind: "adherence_drift",
      tone: "amber",
      badgeLabel: `Skorý signál · Príjem ${direction}`,
      summary: `Váha sa za ${formatSlovakDays(shortDaysCount)} hýbe mimo pásma, ale priemerný príjem (${Math.round(recentAvgKcal).toLocaleString("sk-SK")} kcal) bol o ${sign}${Math.abs(kcalDiff).toLocaleString("sk-SK")} kcal ${direction}. Najskôr dotiahni aktuálny cieľ.`,
      canApplyEarly: false,
      shortDaysCount,
      recentAvgWeightKg,
      recentAvgKcal
    };
  }

  // 4. Classify short-term pattern
  const isFlat = Math.abs(slope.pctPerWeek) <= 0.25;
  let kind: EarlySignalKind;
  if (profile.phase === "cut") {
    kind = isHeavierThanTarget
      ? Math.abs(slope.pctPerWeek) <= 0.2
        ? "plateau"
        : "too_slow"
      : "too_fast";
  } else if (profile.phase === "lean_bulk") {
    kind = isHeavierThanTarget
      ? "too_fast"
      : Math.abs(slope.pctPerWeek) <= 0.2
        ? "plateau"
        : "too_slow";
  } else {
    kind = isHeavierThanTarget ? "too_fast" : "too_slow";
  }

  // 5. Forward simulate the real 14-day evaluatePhaseCoach
  const simDays = Math.min(14, Math.max(nextCheckInDaysRemaining, 3));
  const simEndDay = nowDay + simDays;
  const simToday = dayToIso(simEndDay);
  const dampedKgPerDay = isFlat
    ? 0
    : Math.max(-0.25, Math.min(0.25, slope.kgPerDay * 0.5));

  const projectedEntries: DailyEntry[] = [];
  for (let d = lastDay + 1; d <= simEndDay; d++) {
    const step = d - lastDay;
    const projectedWeight = Number(
      Math.max(25, Math.min(400, recentAvgWeightKg + dampedKgPerDay * step)).toFixed(2)
    );
    projectedEntries.push({
      date: dayToIso(d),
      weightKg: projectedWeight,
      calories: Math.round(targetKcal),
      updatedAtMs: 0
    });
  }

  const simEval = evaluatePhaseCoach({
    profile: {
      ...profile,
      weeklyRecovery: "good",
      weeklyRecoveryDate: simToday
    },
    entries: [...deduped, ...projectedEntries],
    targets,
    rejectedDecisionDates,
    repeatedStrengthDecline,
    today: simToday,
    previousAdaptiveTdeeKcal
  });

  const strengthText = describeStrengthContext(profile.phase, repeatedStrengthDecline);
  const badgePrefix =
    kind === "plateau"
      ? `Skorý signál · ${formatSlovakDays(shortDaysCount)} stagnácie`
      : kind === "too_fast"
        ? profile.phase === "cut"
          ? `Skorý signál · Rýchlejší pokles`
          : `Skorý signál · Rýchlejší rast`
        : `Skorý signál · Pomalšie tempo`;

  if (
    (simEval.action === "increase" || simEval.action === "decrease") &&
    simEval.suggestedTargets
  ) {
    const actualDelta = simEval.suggestedTargets.calories - Math.round(targetKcal);
    if (actualDelta === 0) {
      return null;
    }
    const needsRecoveryCheck =
      profile.phase === "cut" &&
      simEval.action === "decrease" &&
      evaluation.recoveryActive !== "good";
    const blockedByStrength =
      profile.phase === "cut" &&
      simEval.action === "decrease" &&
      repeatedStrengthDecline;
    const canApplyEarly = !needsRecoveryCheck && !blockedByStrength;

    const lead =
      kind === "plateau"
        ? `Váha drží okolo ${fmtSk(recentAvgWeightKg, 1)} kg, príjem sedí, ${strengthText}.`
        : `Váha je okolo ${fmtSk(recentAvgWeightKg, 1)} kg mimo cieľového tempa, príjem sedí, ${strengthText}.`;

    const forecastLabel = `Ak trend potrvá do ${formatSlovakDate(simToday)}, kouč pravdepodobne navrhne ${fmtKcalDelta(actualDelta)} → ${simEval.suggestedTargets.calories.toLocaleString("sk-SK")} kcal.`;

    return {
      kind,
      tone: "amber",
      badgeLabel: badgePrefix,
      summary: lead,
      forecastLabel,
      canApplyEarly,
      ...(needsRecoveryCheck ? { needsRecoveryCheck: true } : {}),
      action: simEval.action,
      calorieDelta: actualDelta,
      suggestedTargets: simEval.suggestedTargets,
      predictedCheckInDate: simToday,
      shortDaysCount,
      recentAvgWeightKg,
      recentAvgKcal
    };
  }

  if (simEval.statusLabel === "STOP HRANICA") {
    return {
      kind,
      tone: "blue",
      badgeLabel: badgePrefix,
      summary: `Váha drží okolo ${fmtSk(recentAvgWeightKg, 1)} kg, príjem sedí, ale cieľ je už blízko tvojej stop hranice (${profile.calorieFloorKcal.toLocaleString("sk-SK")} kcal).`,
      canApplyEarly: false,
      shortDaysCount,
      recentAvgWeightKg,
      recentAvgKcal
    };
  }

  if (shortWeights.length >= 5 && Math.abs(slope.pctPerWeek) <= 0.2) {
    return {
      kind: "plateau",
      tone: "blue",
      badgeLabel: `Skorý signál · ${shortDaysCount} dní okolo ${fmtSk(recentAvgWeightKg, 1)} kg`,
      summary: `Krátkodobá váha stojí a príjem sedí, ale celkový 14-dňový trend je zatiaľ v poriadku. Sleduj ďalšie váženia.`,
      canApplyEarly: false,
      shortDaysCount,
      recentAvgWeightKg,
      recentAvgKcal
    };
  }

  return null;
}
