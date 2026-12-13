import {
  PHASE_PRESETS,
  resolveDailyEntryCalories,
  resolveTargetRateRange
} from "./phasePresets";
import { RECOMMENDATION_CONFIG } from "./recommendationConfig";
import type {
  DailyEntry,
  LocalDate,
  MacroTargets,
  TargetPeriod,
  TrackerProfile,
  WeeklyRecoveryState
} from "./types";

export const COACHING_ENGINE_VERSION = "3.0.0";

export type CoachTone = "green" | "amber" | "red" | "blue";
export type CoachAction = "increase" | "decrease" | "hold" | "insufficient";

export interface CoachAdaptiveTdee {
  kcal: number;
  lowKcal: number;
  highKcal: number;
  observedKcal: number;
}

export interface CoachEvaluationInput {
  profile: TrackerProfile;
  entries: DailyEntry[];
  targets: TargetPeriod[];
  rejectedDecisionDates?: LocalDate[];
  repeatedStrengthDecline?: boolean;
  today: LocalDate;
  previousAdaptiveTdeeKcal?: number;
}

export interface CoachEvaluation {
  id: string;
  windowStart: LocalDate;
  windowEnd: LocalDate;
  lastEntryDate: LocalDate | null;
  statusLabel: string;
  title: string;
  reason: string;
  tone: CoachTone;
  action: CoachAction;
  calorieDelta: number;
  suggestedTargets?: MacroTargets;
  primaryRatePctPerWeek: number | null;
  shortRatePctPerWeek: number | null;
  longRatePctPerWeek: number | null;
  targetRangePct: [number, number];
  tolerancePctPoints: number;
  avgWeight7Kg: number | null;
  avgKcal7: number | null;
  avgKcal14: number | null;
  weightDaysRecent: number;
  weightDaysPrevious: number;
  kcalDaysRecent: number;
  kcalDaysPrevious: number;
  recoveryActive: WeeklyRecoveryState | null;
  adaptiveTdee: CoachAdaptiveTdee | null;
  paceMarkerPercent: number;
}

const MIN_WEIGHINGS_PER_WEEK = 4;
const MIN_CALORIE_DAYS_PER_WEEK = 5;
const MAX_ADHERENCE_ERROR_PCT = 10;
const MAX_WEEK_TO_WEEK_KCAL_SHIFT = 100;
const TARGET_CHANGE_COOLDOWN_DAYS = 13; // 14 calendar days inclusive (last - changeDay < 13)
const REJECT_SNOOZE_DAYS = 7;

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

function mean(values: number[]): number | null {
  return values.length > 0
    ? values.reduce((sum, item) => sum + item, 0) / values.length
    : null;
}

function roundTo10(value: number): number {
  return Math.round(value / 10) * 10;
}

function toHundredths(rate: number): number {
  return Math.sign(rate) * Math.round(Math.abs(rate) * 100);
}

function fmtSk(value: number, digits = 0): string {
  return value.toLocaleString("sk-SK", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  });
}

function signedRegressionRatePctPerWeek(
  weighings: Array<{ date: LocalDate; weightKg: number }>,
  startDay: number
): { pctPerWeek: number; kgPerWeek: number } | null {
  if (weighings.length < 2) return null;
  const points = weighings.map((entry) => ({
    day: dayNum(entry.date) - startDay,
    weight: entry.weightKg
  }));
  const avgDay = mean(points.map((point) => point.day))!;
  const avgWeight = mean(points.map((point) => point.weight))!;
  let cross = 0;
  let daySquares = 0;
  for (const point of points) {
    const dist = point.day - avgDay;
    cross += dist * (point.weight - avgWeight);
    daySquares += dist * dist;
  }
  if (daySquares === 0) return null;
  const slopePerDay = cross / daySquares;
  const startWeight = avgWeight - slopePerDay * avgDay;
  if (!Number.isFinite(slopePerDay) || startWeight <= 0) return null;
  return {
    pctPerWeek: (700 * slopePerDay) / startWeight,
    kgPerWeek: 7 * slopePerDay
  };
}

function computePaceMarkerPercent(
  phase: TrackerProfile["phase"],
  ratePct: number | null,
  targetRange: [number, number]
): number {
  if (ratePct === null || !Number.isFinite(ratePct)) return 50;
  const [minPct, maxPct] = targetRange;
  const span = Math.max(0.05, maxPct - minPct);
  let normalized: number;
  if (phase === "cut") {
    // Slower cut (closer to 0, i.e. maxPct) sits left (25%); faster cut (minPct) sits right (75%)
    normalized = 25 + ((maxPct - ratePct) / span) * 50;
  } else {
    normalized = 25 + ((ratePct - minPct) / span) * 50;
  }
  return Math.max(4, Math.min(96, Math.round(normalized)));
}

export function recalculateTargetMacros(
  current: MacroTargets,
  nextCalories: number,
  weightKg: number,
  calorieFloorKcal = 1200
): MacroTargets {
  const safeWeight = Number.isFinite(weightKg) && weightKg > 0 ? weightKg : 80;
  const proteinGrams = Math.max(60, Math.round(current.proteinGrams));
  const minFatGrams = Math.max(25, Math.round(safeWeight * 0.5));
  const minCarbsGrams = 50;
  const absoluteFloor = Math.max(
    calorieFloorKcal,
    proteinGrams * 4 + minFatGrams * 9 + minCarbsGrams * 4
  );
  const calories = Math.max(roundTo10(nextCalories), roundTo10(absoluteFloor));

  let fatGrams = Math.max(minFatGrams, Math.round(current.fatGrams));
  let carbsGrams = Math.round((calories - proteinGrams * 4 - fatGrams * 9) / 4);

  if (carbsGrams < minCarbsGrams) {
    const availableForFat = calories - proteinGrams * 4 - minCarbsGrams * 4;
    fatGrams = Math.max(minFatGrams, Math.floor(availableForFat / 9));
    carbsGrams = Math.max(
      minCarbsGrams,
      Math.round((calories - proteinGrams * 4 - fatGrams * 9) / 4)
    );
  }

  return {
    calories,
    proteinGrams,
    carbsGrams,
    fatGrams
  };
}

function estimateCoachAdaptiveTdee(
  avgKcal14: number | null,
  kgPerWeek: number | null,
  hasFullTwoWeeks: boolean,
  previousEstimateKcal?: number
): CoachAdaptiveTdee | null {
  if (!hasFullTwoWeeks || avgKcal14 === null || kgPerWeek === null) return null;
  const observed =
    avgKcal14 - (kgPerWeek * RECOMMENDATION_CONFIG.storageEnergyKcalPerKg) / 7;
  if (
    !Number.isFinite(observed) ||
    observed < RECOMMENDATION_CONFIG.adaptiveTdeeMinimumKcal ||
    observed > RECOMMENDATION_CONFIG.adaptiveTdeeMaximumKcal
  ) {
    return null;
  }
  const hasPrev =
    previousEstimateKcal !== undefined &&
    Number.isFinite(previousEstimateKcal) &&
    previousEstimateKcal >= RECOMMENDATION_CONFIG.adaptiveTdeeMinimumKcal &&
    previousEstimateKcal <= RECOMMENDATION_CONFIG.adaptiveTdeeMaximumKcal;
  const smoothed = hasPrev
    ? previousEstimateKcal +
      RECOMMENDATION_CONFIG.adaptiveTdeeSmoothing * (observed - previousEstimateKcal)
    : observed;
  const kcal = roundTo10(smoothed);
  return {
    kcal,
    lowKcal: kcal - RECOMMENDATION_CONFIG.adaptiveTdeeHighRangeKcal,
    highKcal: kcal + RECOMMENDATION_CONFIG.adaptiveTdeeHighRangeKcal,
    observedKcal: roundTo10(observed)
  };
}

export function evaluatePhaseCoach(input: CoachEvaluationInput): CoachEvaluation {
  const { profile, today } = input;
  const nowDay = dayNum(today);
  const byDate = new Map<LocalDate, DailyEntry>();
  for (const entry of input.entries) {
    const d = dayNum(entry.date);
    if (!Number.isFinite(d) || entry.date > today) continue;
    const prev = byDate.get(entry.date);
    if (!prev || entry.updatedAtMs >= prev.updatedAtMs) {
      byDate.set(entry.date, entry);
    }
  }
  const sorted = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const lastValidEntry = sorted.findLast(
    (entry) =>
      isValidWeight(entry.weightKg) || isValidKcal(resolveDailyEntryCalories(entry))
  );
  const lastDate = lastValidEntry?.date ?? null;
  const lastDay = lastDate ? dayNum(lastDate) : nowDay;

  const entriesInWeek = (offset: number) =>
    sorted.filter((entry) => {
      const age = lastDay - dayNum(entry.date);
      return age >= offset && age < offset + 7;
    });

  const recent = entriesInWeek(0);
  const previous = entriesInWeek(7);
  const older = entriesInWeek(14);

  const recentWeights = recent
    .filter((entry) => isValidWeight(entry.weightKg))
    .map((entry) => ({ date: entry.date, weightKg: entry.weightKg! }));
  const previousWeights = previous
    .filter((entry) => isValidWeight(entry.weightKg))
    .map((entry) => ({ date: entry.date, weightKg: entry.weightKg! }));
  const olderWeights = older
    .filter((entry) => isValidWeight(entry.weightKg))
    .map((entry) => ({ date: entry.date, weightKg: entry.weightKg! }));

  const avgWeight7Kg = mean(recentWeights.map((item) => item.weightKg));
  const prevWeight7Kg = mean(previousWeights.map((item) => item.weightKg));
  const olderWeight7Kg = mean(olderWeights.map((item) => item.weightKg));

  const hasTwoWeightWeeks =
    recentWeights.length >= MIN_WEIGHINGS_PER_WEEK &&
    previousWeights.length >= MIN_WEIGHINGS_PER_WEEK;

  const regression = hasTwoWeightWeeks
    ? signedRegressionRatePctPerWeek(
        [...previousWeights, ...recentWeights],
        lastDay - 13
      )
    : null;

  const primaryRatePctPerWeek = regression?.pctPerWeek ?? null;
  const shortRatePctPerWeek =
    hasTwoWeightWeeks && avgWeight7Kg !== null && prevWeight7Kg !== null && prevWeight7Kg > 0
      ? ((avgWeight7Kg - prevWeight7Kg) / prevWeight7Kg) * 100
      : null;
  const longRatePctPerWeek =
    hasTwoWeightWeeks &&
    olderWeights.length >= MIN_WEIGHINGS_PER_WEEK &&
    avgWeight7Kg !== null &&
    olderWeight7Kg !== null &&
    olderWeight7Kg > 0
      ? ((avgWeight7Kg - olderWeight7Kg) / olderWeight7Kg) * 50
      : null;

  const recentKcalList = recent
    .map((entry) => resolveDailyEntryCalories(entry))
    .filter(isValidKcal);
  const previousKcalList = previous
    .map((entry) => resolveDailyEntryCalories(entry))
    .filter(isValidKcal);

  const avgKcal7 = mean(recentKcalList);
  const prevKcal7 = mean(previousKcalList);
  const avgKcal14 = mean([...recentKcalList, ...previousKcalList]);

  const hasTwoCalorieWeeks =
    recentKcalList.length >= MIN_CALORIE_DAYS_PER_WEEK &&
    previousKcalList.length >= MIN_CALORIE_DAYS_PER_WEEK;

  const targetRangePct = resolveTargetRateRange(profile);
  const tolerancePctPoints =
    Number.isFinite(profile.tolerancePctPoints) &&
    profile.tolerancePctPoints >= 0 &&
    profile.tolerancePctPoints <= 0.3
      ? profile.tolerancePctPoints
      : 0.15;

  const recoveryAge =
    profile.weeklyRecoveryDate !== undefined
      ? nowDay - dayNum(profile.weeklyRecoveryDate)
      : Number.POSITIVE_INFINITY;
  const recoveryActive: WeeklyRecoveryState | null =
    recoveryAge >= 0 &&
    recoveryAge < 7 &&
    (profile.weeklyRecovery === "good" || profile.weeklyRecovery === "worse")
      ? profile.weeklyRecovery
      : null;

  const adaptiveTdee = estimateCoachAdaptiveTdee(
    avgKcal14,
    regression?.kgPerWeek ?? null,
    hasTwoWeightWeeks && hasTwoCalorieWeeks,
    input.previousAdaptiveTdeeKcal
  );

  const windowEnd = lastDate ?? today;
  const windowStart = dayToIso(lastDay - 13);
  const paceMarkerPercent = computePaceMarkerPercent(
    profile.phase,
    primaryRatePctPerWeek,
    targetRangePct
  );

  const build = (
    statusLabel: string,
    title: string,
    reason: string,
    tone: CoachTone,
    action: CoachAction,
    calorieDelta = 0,
    suggestedTargets?: MacroTargets
  ): CoachEvaluation => ({
    id: `coach-v3-${today}`,
    windowStart,
    windowEnd,
    lastEntryDate: lastDate,
    statusLabel,
    title,
    reason,
    tone,
    action,
    calorieDelta,
    ...(suggestedTargets ? { suggestedTargets } : {}),
    primaryRatePctPerWeek,
    shortRatePctPerWeek,
    longRatePctPerWeek,
    targetRangePct,
    tolerancePctPoints,
    avgWeight7Kg,
    avgKcal7,
    avgKcal14,
    weightDaysRecent: recentWeights.length,
    weightDaysPrevious: previousWeights.length,
    kcalDaysRecent: recentKcalList.length,
    kcalDaysPrevious: previousKcalList.length,
    recoveryActive,
    adaptiveTdee,
    paceMarkerPercent
  });

  const holdTitle = "Ponechaj aktuálny príjem";
  const currentWeight = avgWeight7Kg ?? profile.startingWeightKg;
  const activeDailyTargets = profile.dailyTargets ?? {
    calories: profile.trainingCalories || 2100,
    proteinGrams: profile.proteinGrams || 180,
    fatGrams: profile.fatGrams || 50,
    carbsGrams: Math.max(
      50,
      Math.round(
        ((profile.trainingCalories || 2100) -
          (profile.proteinGrams || 180) * 4 -
          (profile.fatGrams || 50) * 9) /
          4
      )
    )
  };

  if (profile.redWarningSigns) {
    return build(
      "BEZPEČNOSTNÁ PAUZA",
      "Pozastav ďalšie znižovanie kalórií",
      "Pri výstražných príznakoch posúď regeneráciu a energetickú dostupnosť.",
      "red",
      "hold"
    );
  }

  if (lastDate !== null && nowDay - lastDay > 7) {
    return build(
      "STARŠIE ÚDAJE",
      "Doplň aktuálne záznamy",
      "Posledné platné váženie alebo záznam kalórií je starší ako 7 dní.",
      "blue",
      "insufficient"
    );
  }

  if (profile.waterFluctuation) {
    return build(
      "NARUŠENÝ TREND",
      holdTitle,
      "Označené kolísanie vody môže skresliť trend hmotnosti. Vyhodnoť ho po ustálení podmienok.",
      "blue",
      "hold"
    );
  }

  if (
    primaryRatePctPerWeek === null ||
    shortRatePctPerWeek === null ||
    !hasTwoCalorieWeeks
  ) {
    return build(
      "NEDOSTATOK DÁT",
      "Doplň váženia alebo kalórie",
      `Na návrh treba aspoň ${MIN_WEIGHINGS_PER_WEEK} váženia a ${MIN_CALORIE_DAYS_PER_WEEK} záznamov kalórií v každom z posledných 2 týždňov (minulý: ${previousWeights.length} váž. / ${previousKcalList.length} kcal, posledný: ${recentWeights.length} váž. / ${recentKcalList.length} kcal).`,
      "blue",
      "insufficient"
    );
  }

  const [lower, upper] = targetRangePct.map(toHundredths);
  const tol = toHundredths(tolerancePctPoints);
  const lowerThreshold = lower - tol;
  const upperThreshold = upper + tol;
  const primary = toHundredths(primaryRatePctPerWeek);
  const short = toHundredths(shortRatePctPerWeek);
  const notablyOutside = 20;
  const poorRecovery =
    recoveryActive === "worse" || Boolean(input.repeatedStrengthDecline);

  // Fast weight loss in Cut overrides cooldown/adherence holds to protect lean mass
  const isFastLossInCut =
    profile.phase === "cut" &&
    short < lower &&
    (primary < lowerThreshold || (poorRecovery && primary < lower));

  if (isFastLossInCut) {
    const step =
      100 +
      (primary <= lowerThreshold - notablyOutside ? 50 : 0) +
      (poorRecovery ? 50 : 0);
    const baseCalories = roundTo10(
      Math.max(
        activeDailyTargets.calories,
        Math.round(avgKcal7 ?? activeDailyTargets.calories)
      )
    );
    const nextTargets = recalculateTargetMacros(
      activeDailyTargets,
      baseCalories + step,
      currentWeight,
      profile.calorieFloorKcal
    );
    if (nextTargets.calories <= activeDailyTargets.calories) {
      return build(
        "STOP HRANICA",
        holdTitle,
        "Aktuálny kalorický cieľ je už na úrovni bezpečného minima makier.",
        "amber",
        "hold"
      );
    }
    const effectiveStep = Math.max(step, nextTargets.calories - baseCalories);
    const context = poorRecovery
      ? "Tempo chudnutia prekročilo pásmo a regenerácia alebo sila klesá."
      : "14-dňové aj krátkodobé tempo chudnutia prekročilo bezpečný prah ochrany svalov.";
    return build(
      "RÝCHLE CHUDNUTIE",
      `Zvýš cieľ o +${effectiveStep} kcal`,
      `${context} Odporúčaný denný cieľ je ${fmtSk(nextTargets.calories)} kcal/deň.`,
      "amber",
      "increase",
      effectiveStep,
      nextTargets
    );
  }

  const checkNonEmergencyAdjustmentHolds = (): CoachEvaluation | null => {
    const latestRejected = [...(input.rejectedDecisionDates ?? [])]
      .filter((d) => d <= today)
      .sort()
      .at(-1);
    if (latestRejected && nowDay - dayNum(latestRejected) < REJECT_SNOOZE_DAYS) {
      return build(
        "NEDÁVNO PONECHANÉ",
        holdTitle,
        "Rozhodol si sa ponechať aktuálny cieľ. Nový návrh vyhodnotíme po 7 dňoch nových dát.",
        "blue",
        "hold"
      );
    }

    const latestTargetDate = [...input.targets]
      .map((target) => target.effectiveDate)
      .filter((date) => date <= today)
      .sort()
      .at(-1);
    if (
      latestTargetDate &&
      lastDay - dayNum(latestTargetDate) < TARGET_CHANGE_COOLDOWN_DAYS
    ) {
      return build(
        "VYHODNOCUJEME ZMENU",
        holdTitle,
        "Pred ďalšou úpravou počkaj na 14 kalendárnych dní údajov od poslednej zmeny cieľa.",
        "blue",
        "hold"
      );
    }

    if (avgKcal7 !== null && prevKcal7 !== null) {
      const intakeShift = Math.abs(avgKcal7 - prevKcal7);
      if (intakeShift >= MAX_WEEK_TO_WEEK_KCAL_SHIFT) {
        return build(
          "ZMENENÝ PRÍJEM",
          holdTitle,
          `Priemerný príjem sa medzi týždňami zmenil o ${fmtSk(Math.round(intakeShift))} kcal/deň. Vyhodnoť trend po ustálení príjmu.`,
          "blue",
          "hold"
        );
      }
    }

    if (avgKcal14 !== null && activeDailyTargets.calories > 0) {
      const adherenceErrorPct =
        (Math.abs(avgKcal14 - activeDailyTargets.calories) /
          activeDailyTargets.calories) *
        100;
      if (adherenceErrorPct > MAX_ADHERENCE_ERROR_PCT) {
        return build(
          "NEDODRŽANÝ CIEĽ",
          "Najprv ustáľ príjem blízko cieľa",
          `14-dňový priemer (${fmtSk(Math.round(avgKcal14))} kcal) sa líši od cieľa (${fmtSk(activeDailyTargets.calories)} kcal) o ${fmtSk(adherenceErrorPct, 1)} %.`,
          "amber",
          "hold"
        );
      }
    }

    return null;
  };

  // Phase-specific directional rules
  if (profile.phase === "cut") {
    const isSlowCut = primary > upperThreshold && short > upperThreshold;
    if (isSlowCut) {
      const holdGuard = checkNonEmergencyAdjustmentHolds();
      if (holdGuard) return holdGuard;
      if (input.repeatedStrengthDecline) {
        return build(
          "POKLES SILY",
          holdTitle,
          "V tréningoch bol zaznamenaný opakovaný pokles sily. Pred znižovaním kalórií skontroluj regeneráciu.",
          "amber",
          "hold"
        );
      }
      if (recoveryActive === "worse") {
        return build(
          "ZHORŠENÁ REGENERÁCIA",
          holdTitle,
          "Pri zhoršenej regenerácii daj prednosť kontrole únavy a tréningového výkonu.",
          "amber",
          "hold"
        );
      }
      if (recoveryActive !== "good") {
        return build(
          "KONTROLA REGENERÁCIE",
          "Potvrď týždennú regeneráciu",
          "Pred znížením kalórií označ v karte kouča, ako zvládaš regeneráciu a tréning.",
          "blue",
          "hold"
        );
      }
      const step = primary >= upperThreshold + notablyOutside ? 150 : 100;
      const candidateCalories = roundTo10(activeDailyTargets.calories - step);
      if (candidateCalories < profile.calorieFloorKcal) {
        return build(
          "STOP HRANICA",
          holdTitle,
          `Návrh (${fmtSk(candidateCalories)} kcal) by klesol pod tvoju osobnú stop hranicu ${fmtSk(profile.calorieFloorKcal)} kcal/deň.`,
          "blue",
          "hold"
        );
      }
      const nextTargets = recalculateTargetMacros(
        activeDailyTargets,
        candidateCalories,
        currentWeight,
        profile.calorieFloorKcal
      );
      const actualDelta = nextTargets.calories - activeDailyTargets.calories;
      if (actualDelta >= 0) {
        return build(
          "STOP HRANICA",
          holdTitle,
          `Ďalšie zníženie kalórií by narušilo osobnú stop hranicu (${fmtSk(profile.calorieFloorKcal)} kcal) alebo bezpečné minimá makier (P, 0,5 g/kg T, 50 g S).`,
          "blue",
          "hold"
        );
      }
      return build(
        "POMALÉ CHUDNUTIE",
        `Zníž cieľ o −${Math.abs(actualDelta)} kcal`,
        `14-dňové aj krátkodobé tempo je pomalšie než cieľové pásmo a regenerácia je v poriadku. Nový cieľ: ${fmtSk(nextTargets.calories)} kcal/deň.`,
        "amber",
        "decrease",
        actualDelta,
        nextTargets
      );
    }

    if (input.repeatedStrengthDecline) {
      return build(
        "POKLES SILY",
        holdTitle,
        "V tréningoch bol zaznamenaný opakovaný pokles sily. Daj prednosť regenerácii a udržaniu výkonu.",
        "amber",
        "hold"
      );
    }
    if (recoveryActive === "worse") {
      return build(
        "ZHORŠENÁ REGENERÁCIA",
        holdTitle,
        "Pri zhoršenej regenerácii daj prednosť kontrole únavy a tréningového výkonu.",
        "amber",
        "hold"
      );
    }
  } else if (profile.phase === "lean_bulk") {
    const isTooFastGain = short > upper && primary > upperThreshold;
    if (isTooFastGain) {
      const holdGuard = checkNonEmergencyAdjustmentHolds();
      if (holdGuard) return holdGuard;
      const step = primary >= upperThreshold + notablyOutside ? 150 : 100;
      const candidateCalories = roundTo10(activeDailyTargets.calories - step);
      if (candidateCalories < profile.calorieFloorKcal) {
        return build(
          "STOP HRANICA",
          holdTitle,
          `Návrh (${fmtSk(candidateCalories)} kcal) by klesol pod tvoju osobnú stop hranicu ${fmtSk(profile.calorieFloorKcal)} kcal/deň.`,
          "blue",
          "hold"
        );
      }
      const nextTargets = recalculateTargetMacros(
        activeDailyTargets,
        candidateCalories,
        currentWeight,
        profile.calorieFloorKcal
      );
      const actualDelta = nextTargets.calories - activeDailyTargets.calories;
      if (actualDelta >= 0) {
        return build(
          "STOP HRANICA",
          holdTitle,
          `Ďalšie zníženie kalórií by narušilo osobnú stop hranicu (${fmtSk(profile.calorieFloorKcal)} kcal) alebo bezpečné minimá makier (P, 0,5 g/kg T, 50 g S).`,
          "blue",
          "hold"
        );
      }
      return build(
        "RÝCHLE PRIBERANIE",
        `Zníž cieľ o −${Math.abs(actualDelta)} kcal`,
        `Tempo rastu (${fmtSk(primary / 100, 2)} %/týž.) prekračuje vedecké pásmo čistého objemu. Zníženie na ${fmtSk(nextTargets.calories)} kcal obmedzí ukladanie tuku.`,
        "amber",
        "decrease",
        actualDelta,
        nextTargets
      );
    }

    const isTooSlowBulk = primary < lowerThreshold && short < lowerThreshold;
    if (isTooSlowBulk) {
      const holdGuard = checkNonEmergencyAdjustmentHolds();
      if (holdGuard) return holdGuard;
      const step = primary <= -10 ? 150 : 100;
      const nextTargets = recalculateTargetMacros(
        activeDailyTargets,
        activeDailyTargets.calories + step,
        currentWeight,
        profile.calorieFloorKcal
      );
      const actualDelta = nextTargets.calories - activeDailyTargets.calories;
      if (actualDelta <= 0) {
        return build(
          "STOP HRANICA",
          holdTitle,
          "Aktuálny cieľ je už navýšený na bezpečné minimum makier.",
          "blue",
          "hold"
        );
      }
      return build(
        "POMALÝ RAST",
        `Zvýš cieľ o +${actualDelta} kcal`,
        `Hmotnosť rastie pod cieľovým pásmom čistého objemu. Navýšenie na ${fmtSk(nextTargets.calories)} kcal podporí progres v tréningu.`,
        "amber",
        "increase",
        actualDelta,
        nextTargets
      );
    }
  } else {
    // Maintenance
    if (primary > upperThreshold && short > upperThreshold) {
      const holdGuard = checkNonEmergencyAdjustmentHolds();
      if (holdGuard) return holdGuard;
      const candidateCalories = roundTo10(activeDailyTargets.calories - 100);
      if (candidateCalories < profile.calorieFloorKcal) {
        return build(
          "STOP HRANICA",
          holdTitle,
          `Návrh (${fmtSk(candidateCalories)} kcal) by klesol pod tvoju osobnú stop hranicu ${fmtSk(profile.calorieFloorKcal)} kcal/deň.`,
          "blue",
          "hold"
        );
      }
      const nextTargets = recalculateTargetMacros(
        activeDailyTargets,
        candidateCalories,
        currentWeight,
        profile.calorieFloorKcal
      );
      const actualDelta = nextTargets.calories - activeDailyTargets.calories;
      if (actualDelta >= 0) {
        return build(
          "STOP HRANICA",
          holdTitle,
          `Ďalšie zníženie kalórií by narušilo osobnú stop hranicu (${fmtSk(profile.calorieFloorKcal)} kcal) alebo bezpečné minimá makier (P, 0,5 g/kg T, 50 g S).`,
          "blue",
          "hold"
        );
      }
      return build(
        "MIERNY NÁRAST",
        `Zníž cieľ o −${Math.abs(actualDelta)} kcal`,
        `Hmotnosť stúpa nad udržiavacie pásmo. Úprava na ${fmtSk(nextTargets.calories)} kcal vráti váhu do rovnováhy.`,
        "amber",
        "decrease",
        actualDelta,
        nextTargets
      );
    }
    if (primary < lowerThreshold && short < lowerThreshold) {
      const holdGuard = checkNonEmergencyAdjustmentHolds();
      if (holdGuard) return holdGuard;
      const nextTargets = recalculateTargetMacros(
        activeDailyTargets,
        activeDailyTargets.calories + 100,
        currentWeight,
        profile.calorieFloorKcal
      );
      const actualDelta = nextTargets.calories - activeDailyTargets.calories;
      if (actualDelta <= 0) {
        return build(
          "STOP HRANICA",
          holdTitle,
          "Aktuálny cieľ je už navýšený na bezpečné minimum makier.",
          "blue",
          "hold"
        );
      }
      return build(
        "MIERNY POKLES",
        `Zvýš cieľ o +${actualDelta} kcal`,
        `Hmotnosť klesá pod udržiavacie pásmo. Úprava na ${fmtSk(nextTargets.calories)} kcal stabilizuje hmotnosť.`,
        "amber",
        "increase",
        actualDelta,
        nextTargets
      );
    }
  }

  if (primary < lowerThreshold || primary > upperThreshold) {
    return build(
      "NEJASNÉ TEMPO",
      holdTitle,
      "Počkaj, kým krátkodobé porovnanie týždňov potvrdí 14-dňový trend.",
      "blue",
      "hold"
    );
  }

  if (primary < lower || primary > upper) {
    return build(
      "V TOLERANCII",
      holdTitle,
      `Hlavné tempo (${fmtSk(primary / 100, 2)} %/týž.) je tesne mimo pásma, ale v tolerancii ±${fmtSk(tolerancePctPoints, 2)} p. b.`,
      "green",
      "hold"
    );
  }

  const presetInfo = PHASE_PRESETS[profile.preset];
  return build(
    "TEMPO V CIELI",
    holdTitle,
    `14-dňová regresia (${fmtSk(primary / 100, 2)} %/týž.) je v odporúčanom pásme (${presetInfo?.shortLabel ?? profile.phase}).`,
    "green",
    "hold"
  );
}
