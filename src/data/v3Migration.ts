import { isLocalDate } from "../domain/date";
import { bestCompletedSet } from "../domain/performance";
import {
  defaultPresetForPhase,
  PHASE_PRESETS,
  resolveDailyEntryCalories
} from "../domain/phasePresets";
import { RECOMMENDATION_CONFIG } from "../domain/recommendationConfig";
import type {
  DailyEntry,
  Exercise,
  LocalDate,
  MacroTargets,
  NutritionPhase,
  PhasePresetId,
  TargetPeriod,
  TopSet,
  TrackerProfile,
  WorkingSet,
  WorkoutTemplate
} from "../domain/types";
import {
  validateDailyEntry,
  validateTopSet,
  validateTrackerProfile,
  validateWorkoutTemplate
} from "../domain/validation";

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const text = (value: unknown): value is string => typeof value === "string";

export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === "object") {
    const proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null) {
      const entries = Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== undefined && !(typeof v === "number" && Number.isNaN(v)))
        .map(([k, v]) => [k, stripUndefinedDeep(v)]);
      return Object.fromEntries(entries) as T;
    }
  }
  return value;
}

function isMacroTargets(value: unknown): value is MacroTargets {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return (
    finite(row.calories) &&
    finite(row.proteinGrams) &&
    finite(row.carbsGrams) &&
    finite(row.fatGrams)
  );
}

export function migrateLegacyProfile(
  raw: Record<string, unknown>,
  fallbackStartDate: LocalDate = "2026-06-19"
): TrackerProfile | null {
  const startDate =
    text(raw.startDate) && isLocalDate(raw.startDate)
      ? raw.startDate
      : fallbackStartDate;
  if (!finite(raw.startingWeightKg)) return null;
  if (raw.evaluationDays !== undefined && raw.evaluationDays !== 14) {
    return null;
  }

  const nutrition =
    raw.nutrition && typeof raw.nutrition === "object" && !Array.isArray(raw.nutrition)
      ? (raw.nutrition as Record<string, unknown>)
      : undefined;

  // Validate legacy nutrition shape if present without v3 dailyTargets
  if (raw.dailyTargets === undefined && nutrition !== undefined) {
    const validPhase = ["cut", "lean_bulk", "maintenance"].includes(
      String(nutrition.phase)
    );
    const validExp =
      nutrition.experience === undefined ||
      ["intermediate", "advanced"].includes(String(nutrition.experience));
    const optionalNums = [
      nutrition.ageYears,
      nutrition.heightCm,
      nutrition.bodyFatPercent,
      nutrition.measuredRmrKcal,
      nutrition.setupCompletedAtMs,
      nutrition.activityFactor,
      nutrition.proteinGPerKg,
      nutrition.fatGPerKg,
      nutrition.trainingDayPremiumKcal
    ];
    if (
      !validPhase ||
      !validExp ||
      optionalNums.some((f) => f !== undefined && !finite(f)) ||
      (nutrition.sexForEquation !== undefined &&
        !["male", "female"].includes(String(nutrition.sexForEquation)))
    ) {
      return null;
    }
  }

  const phase: NutritionPhase =
    raw.phase === "cut" || raw.phase === "lean_bulk" || raw.phase === "maintenance"
      ? raw.phase
      : nutrition?.phase === "cut" ||
          nutrition?.phase === "lean_bulk" ||
          nutrition?.phase === "maintenance"
        ? nutrition.phase
        : "lean_bulk";

  const presetCandidate = raw.preset;
  const preset: PhasePresetId =
    text(presetCandidate) && Object.hasOwn(PHASE_PRESETS, presetCandidate)
      ? (presetCandidate as PhasePresetId)
      : phase === "lean_bulk" && nutrition?.experience === "intermediate"
        ? "bulk_intermediate"
        : defaultPresetForPhase(phase);

  let dailyTargets: MacroTargets;
  if (isMacroTargets(raw.dailyTargets)) {
    dailyTargets = {
      calories: Math.round(raw.dailyTargets.calories),
      proteinGrams: Math.round(raw.dailyTargets.proteinGrams),
      carbsGrams: Math.max(0, Math.round(raw.dailyTargets.carbsGrams)),
      fatGrams: Math.round(raw.dailyTargets.fatGrams)
    };
  } else {
    if (
      !finite(raw.trainingCalories) ||
      !finite(raw.restCalories) ||
      !finite(raw.proteinGrams) ||
      !finite(raw.fatGrams)
    ) {
      return null;
    }
    const avgCalories =
      Math.round((raw.trainingCalories + raw.restCalories) / 2 / 10) * 10;
    const proteinGrams = Math.round(raw.proteinGrams);
    const fatGrams = Math.round(raw.fatGrams);
    const carbsGrams = Math.max(
      0,
      Math.round((avgCalories - proteinGrams * 4 - fatGrams * 9) / 4)
    );
    dailyTargets = {
      calories: avgCalories,
      proteinGrams,
      carbsGrams,
      fatGrams
    };
  }

  const phaseStartedAtDate =
    text(raw.phaseStartedAtDate) && isLocalDate(raw.phaseStartedAtDate)
      ? raw.phaseStartedAtDate
      : startDate;

  const ageYears = finite(raw.ageYears)
    ? raw.ageYears
    : finite(nutrition?.ageYears)
      ? nutrition.ageYears
      : undefined;
  const heightCm = finite(raw.heightCm)
    ? raw.heightCm
    : finite(nutrition?.heightCm)
      ? nutrition.heightCm
      : undefined;
  const sexForEquation =
    raw.sexForEquation === "male" || raw.sexForEquation === "female"
      ? raw.sexForEquation
      : nutrition?.sexForEquation === "male" || nutrition?.sexForEquation === "female"
        ? nutrition.sexForEquation
        : undefined;
  const bodyFatPercent = finite(raw.bodyFatPercent)
    ? raw.bodyFatPercent
    : finite(nutrition?.bodyFatPercent)
      ? nutrition.bodyFatPercent
      : undefined;
  const measuredRmrKcal = finite(raw.measuredRmrKcal)
    ? raw.measuredRmrKcal
    : finite(nutrition?.measuredRmrKcal)
      ? nutrition.measuredRmrKcal
      : undefined;
  const activityFactor = finite(raw.activityFactor)
    ? raw.activityFactor
    : finite(nutrition?.activityFactor)
      ? nutrition.activityFactor
      : RECOMMENDATION_CONFIG.defaultActivityFactor;

  const candidate: TrackerProfile = stripUndefinedDeep({
    schemaVersion: 3,
    startDate,
    startingWeightKg: raw.startingWeightKg,
    phase,
    preset,
    phaseStartedAtDate,
    dailyTargets,
    ...(finite(raw.customTargetMinPct) ? { customTargetMinPct: raw.customTargetMinPct } : {}),
    ...(finite(raw.customTargetMaxPct) ? { customTargetMaxPct: raw.customTargetMaxPct } : {}),
    tolerancePctPoints: finite(raw.tolerancePctPoints) ? raw.tolerancePctPoints : 0.15,
    calorieFloorKcal: finite(raw.calorieFloorKcal) ? raw.calorieFloorKcal : 1400,
    waterFluctuation: Boolean(raw.waterFluctuation),
    redWarningSigns: Boolean(raw.redWarningSigns),
    ...(raw.weeklyRecovery === "good" || raw.weeklyRecovery === "worse"
      ? { weeklyRecovery: raw.weeklyRecovery }
      : {}),
    ...(text(raw.weeklyRecoveryDate) && isLocalDate(raw.weeklyRecoveryDate)
      ? { weeklyRecoveryDate: raw.weeklyRecoveryDate }
      : {}),
    ...(sexForEquation ? { sexForEquation } : {}),
    ...(ageYears !== undefined ? { ageYears } : {}),
    ...(heightCm !== undefined ? { heightCm } : {}),
    ...(finite(raw.experienceYears) ? { experienceYears: raw.experienceYears } : {}),
    ...(bodyFatPercent !== undefined ? { bodyFatPercent } : {}),
    ...(measuredRmrKcal !== undefined ? { measuredRmrKcal } : {}),
    activityFactor,
    // Transitional v2 mirrors
    trainingCalories: finite(raw.trainingCalories)
      ? raw.trainingCalories
      : dailyTargets.calories,
    restCalories: finite(raw.restCalories)
      ? raw.restCalories
      : dailyTargets.calories,
    proteinGrams: dailyTargets.proteinGrams,
    fatGrams: dailyTargets.fatGrams,
    targetGainMinPct: RECOMMENDATION_CONFIG.targetGainMinPctPerWeek,
    targetGainMaxPct: RECOMMENDATION_CONFIG.targetGainMaxPctPerWeek
  });

  return validateTrackerProfile(candidate).length === 0 ? candidate : null;
}

export function migrateLegacyTarget(
  raw: Record<string, unknown>,
  id: string,
  createdAtMsFallback = Date.now()
): TargetPeriod | null {
  if (!text(raw.effectiveDate) || !isLocalDate(raw.effectiveDate) || !text(raw.reason)) {
    return null;
  }

  let daily: MacroTargets | null = isMacroTargets(raw.daily) ? raw.daily : null;
  const training = isMacroTargets(raw.training) ? raw.training : null;
  const rest = isMacroTargets(raw.rest) ? raw.rest : null;

  if (!daily && training && rest) {
    const calories = finite(raw.averageCalories)
      ? Math.round(raw.averageCalories)
      : Math.round((training.calories + rest.calories) / 2);
    const proteinGrams = Math.round(training.proteinGrams);
    const fatGrams = Math.round(training.fatGrams);
    const carbsGrams = Math.max(
      0,
      Math.round((calories - proteinGrams * 4 - fatGrams * 9) / 4)
    );
    daily = { calories, proteinGrams, carbsGrams, fatGrams };
  }

  if (!daily) return null;

  const validSources = ["initial", "manual", "recommendation", "phase_switch"];
  if (raw.source !== undefined && !validSources.includes(String(raw.source))) {
    return null;
  }
  if (raw.engineVersion !== undefined && !text(raw.engineVersion)) return null;
  if (raw.configVersion !== undefined && !text(raw.configVersion)) return null;
  if (raw.adaptiveTdeeKcal !== undefined && !finite(raw.adaptiveTdeeKcal)) return null;
  if (raw.averageCalories !== undefined && !finite(raw.averageCalories)) return null;

  return stripUndefinedDeep({
    id,
    effectiveDate: raw.effectiveDate,
    daily,
    training: training ?? daily,
    rest: rest ?? daily,
    ...(raw.phase === "cut" || raw.phase === "lean_bulk" || raw.phase === "maintenance"
      ? { phase: raw.phase }
      : {}),
    reason: raw.reason,
    createdAtMs: finite(raw.createdAtMs) ? raw.createdAtMs : createdAtMsFallback,
    ...(text(raw.engineVersion) ? { engineVersion: raw.engineVersion } : {}),
    ...(text(raw.configVersion) ? { configVersion: raw.configVersion } : {}),
    ...(finite(raw.adaptiveTdeeKcal) ? { adaptiveTdeeKcal: raw.adaptiveTdeeKcal } : {}),
    averageCalories: finite(raw.averageCalories) ? raw.averageCalories : daily.calories,
    ...(raw.source !== undefined
      ? { source: raw.source as TargetPeriod["source"] }
      : {})
  });
}

export function migrateTrainingDaysToTemplates(
  days: Array<Record<string, unknown>>,
  exercises: Exercise[]
): WorkoutTemplate[] {
  const activeMain = exercises.filter((ex) => ex.isMain && !ex.archivedAtMs);
  const byId = new Map(activeMain.map((ex) => [ex.id, ex]));

  const enabledDays = [...days]
    .filter(
      (day) =>
        day &&
        day.enabled === true &&
        Number.isInteger(day.weekday) &&
        text(day.label)
    )
    .sort((a, b) => (a.weekday as number) - (b.weekday as number));

  return enabledDays.flatMap((day, idx) => {
    const ids: string[] = [];
    const seen = new Set<string>();
    const rawIds = Array.isArray(day.exerciseIds) ? day.exerciseIds : [];
    for (const rawId of rawIds) {
      if (text(rawId) && !seen.has(rawId) && (byId.has(rawId) || exercises.length === 0)) {
        ids.push(rawId);
        seen.add(rawId);
      }
    }
    const categories = Array.isArray(day.categoryNames)
      ? new Set(day.categoryNames.filter(text))
      : new Set<string>();
    for (const ex of activeMain) {
      if (categories.has(ex.muscleGroup) && !seen.has(ex.id)) {
        ids.push(ex.id);
        seen.add(ex.id);
      }
    }
    if (ids.length === 0) return [];
    const template: WorkoutTemplate = {
      id: `migrated-day-${day.weekday as number}`,
      name: (day.label as string).trim() || `Tréning ${idx + 1}`,
      order: idx,
      exercises: ids.map((exerciseId) => ({ exerciseId, targetSets: 3 })),
      updatedAtMs: 1
    };
    return validateWorkoutTemplate(template).length === 0 ? [template] : [];
  });
}

export function normalizeWorkoutTemplateRecord(
  raw: Record<string, unknown>,
  id: string,
  updatedAtMsFallback = Date.now()
): WorkoutTemplate | null {
  if (!text(raw.name) || !finite(raw.order) || !Array.isArray(raw.exercises)) {
    return null;
  }
  const slots: WorkoutTemplate["exercises"] = [];
  for (const item of raw.exercises) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const row = item as Record<string, unknown>;
    if (!text(row.exerciseId) || !finite(row.targetSets)) return null;
    slots.push({
      exerciseId: row.exerciseId,
      targetSets: row.targetSets
    });
  }
  const candidate: WorkoutTemplate = stripUndefinedDeep({
    id,
    name: raw.name,
    order: raw.order,
    exercises: slots,
    ...(finite(raw.archivedAtMs) ? { archivedAtMs: raw.archivedAtMs } : {}),
    updatedAtMs: finite(raw.updatedAtMs) ? raw.updatedAtMs : updatedAtMsFallback
  });
  return validateWorkoutTemplate(candidate).length === 0 ? candidate : null;
}

export function normalizeTopSetRecord(
  raw: Record<string, unknown>,
  id: string,
  updatedAtMsFallback = Date.now()
): TopSet | null {
  if (
    !text(raw.date) ||
    !isLocalDate(raw.date) ||
    !text(raw.exerciseId) ||
    !finite(raw.weightKg) ||
    !finite(raw.reps) ||
    !finite(raw.rir) ||
    !finite(raw.estimated1RmKg)
  ) {
    return null;
  }

  let sets: WorkingSet[] | undefined;
  if (raw.sets !== undefined) {
    if (!Array.isArray(raw.sets) || raw.sets.length < 1 || raw.sets.length > 12) {
      return null;
    }
    const parsedSets: WorkingSet[] = [];
    for (const item of raw.sets) {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const s = item as Record<string, unknown>;
      if (
        !finite(s.weightKg) ||
        !finite(s.reps) ||
        !finite(s.rir) ||
        !finite(s.estimated1RmKg)
      ) {
        return null;
      }
      parsedSets.push({
        weightKg: s.weightKg,
        reps: s.reps,
        rir: s.rir,
        estimated1RmKg: s.estimated1RmKg,
        completed: s.completed === undefined ? true : Boolean(s.completed)
      });
    }
    sets = parsedSets;
  }

  const best = sets ? bestCompletedSet(sets) : null;
  const candidate: TopSet = stripUndefinedDeep({
    id,
    date: raw.date,
    exerciseId: raw.exerciseId,
    ...(text(raw.templateId) ? { templateId: raw.templateId } : {}),
    weightKg: best ? best.weightKg : raw.weightKg,
    reps: best ? best.reps : raw.reps,
    rir: best ? best.rir : raw.rir,
    ...(text(raw.note) && raw.note.trim() ? { note: raw.note.trim() } : {}),
    estimated1RmKg: best ? best.estimated1RmKg : raw.estimated1RmKg,
    ...(sets ? { sets } : {}),
    updatedAtMs: finite(raw.updatedAtMs) ? raw.updatedAtMs : updatedAtMsFallback
  });

  return validateTopSet(candidate).length === 0 ? candidate : null;
}

export function normalizeDailyRecord(
  raw: Record<string, unknown>,
  updatedAtMsFallback = Date.now()
): DailyEntry | null {
  if (!text(raw.date) || !isLocalDate(raw.date)) return null;
  const numericKeys = [
    "weightKg",
    "calories",
    "proteinGrams",
    "carbsGrams",
    "fatGrams"
  ] as const;
  for (const key of numericKeys) {
    if (raw[key] !== undefined && !finite(raw[key])) return null;
  }

  const explicitCalories = finite(raw.calories) ? raw.calories : undefined;
  const proteinGrams = finite(raw.proteinGrams) ? raw.proteinGrams : undefined;
  const carbsGrams = finite(raw.carbsGrams) ? raw.carbsGrams : undefined;
  const fatGrams = finite(raw.fatGrams) ? raw.fatGrams : undefined;
  const calories = resolveDailyEntryCalories({
    calories: explicitCalories,
    proteinGrams,
    carbsGrams,
    fatGrams
  });

  const candidate: DailyEntry = stripUndefinedDeep({
    date: raw.date,
    ...(finite(raw.weightKg) ? { weightKg: raw.weightKg } : {}),
    ...(calories !== undefined ? { calories } : {}),
    ...(proteinGrams !== undefined ? { proteinGrams } : {}),
    ...(carbsGrams !== undefined ? { carbsGrams } : {}),
    ...(fatGrams !== undefined ? { fatGrams } : {}),
    updatedAtMs: finite(raw.updatedAtMs) ? raw.updatedAtMs : updatedAtMsFallback
  });

  return validateDailyEntry(candidate).length === 0 ? candidate : null;
}
