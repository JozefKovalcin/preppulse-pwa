import { PHASE_PRESETS, recommendedMacroRanges } from "./phasePresets";
import { RECOMMENDATION_CONFIG } from "./recommendationConfig";
import type {
  MacroTargets,
  NutritionPreferences,
  TrackerProfile,
  TrainingExperience
} from "./types";

export type RmrMethod = "measured" | "cunningham" | "mifflin_st_jeor";

export interface RmrEstimate {
  kcal: number;
  method: RmrMethod;
  confidence: "medium" | "high";
}

export interface InitialTdeeEstimate extends RmrEstimate {
  tdeeKcal: number;
  leanBulkAverageCalories: number;
  surplusPercent: number;
}

export interface PhaseInitialTargetEstimate extends RmrEstimate {
  tdeeKcal: number;
  deltaPercent: number;
  dailyTargets: MacroTargets;
}

export function nutritionPreferencesFor(
  profile: TrackerProfile
): NutritionPreferences {
  const ageYears = profile.ageYears ?? profile.nutrition?.ageYears;
  const heightCm = profile.heightCm ?? profile.nutrition?.heightCm;
  const sexForEquation = profile.sexForEquation ?? profile.nutrition?.sexForEquation;
  const bodyFatPercent = profile.bodyFatPercent ?? profile.nutrition?.bodyFatPercent;
  const measuredRmrKcal = profile.measuredRmrKcal ?? profile.nutrition?.measuredRmrKcal;
  const activityFactor =
    profile.activityFactor ??
    profile.nutrition?.activityFactor ??
    RECOMMENDATION_CONFIG.defaultActivityFactor;

  return {
    phase: profile.phase ?? profile.nutrition?.phase ?? "lean_bulk",
    experience: profile.nutrition?.experience ?? "advanced",
    activityFactor,
    proteinGPerKg:
      profile.nutrition?.proteinGPerKg ??
      RECOMMENDATION_CONFIG.defaultProteinGPerKg,
    fatGPerKg:
      profile.nutrition?.fatGPerKg ?? RECOMMENDATION_CONFIG.defaultFatGPerKg,
    trainingDayPremiumKcal:
      profile.nutrition?.trainingDayPremiumKcal ??
      RECOMMENDATION_CONFIG.defaultTrainingDayPremiumKcal,
    ...(ageYears !== undefined ? { ageYears } : {}),
    ...(heightCm !== undefined ? { heightCm } : {}),
    ...(sexForEquation !== undefined ? { sexForEquation } : {}),
    ...(bodyFatPercent !== undefined ? { bodyFatPercent } : {}),
    ...(measuredRmrKcal !== undefined ? { measuredRmrKcal } : {}),
    ...(profile.nutrition?.creatineChangeDate !== undefined
      ? { creatineChangeDate: profile.nutrition.creatineChangeDate }
      : {}),
    ...(profile.nutrition?.largeCarbChangeDate !== undefined
      ? { largeCarbChangeDate: profile.nutrition.largeCarbChangeDate }
      : {}),
    ...(profile.nutrition?.setupCompletedAtMs !== undefined
      ? { setupCompletedAtMs: profile.nutrition.setupCompletedAtMs }
      : {})
  };
}

export function estimateRmr(
  profile: TrackerProfile,
  weightKgOverride?: number
): RmrEstimate | null {
  const preferences = nutritionPreferencesFor(profile);
  const weightKg =
    weightKgOverride !== undefined && Number.isFinite(weightKgOverride) && weightKgOverride > 0
      ? weightKgOverride
      : profile.startingWeightKg;

  if (
    preferences.measuredRmrKcal !== undefined &&
    Number.isFinite(preferences.measuredRmrKcal) &&
    preferences.measuredRmrKcal >= 800 &&
    preferences.measuredRmrKcal <= 4000
  ) {
    return {
      kcal: Math.round(preferences.measuredRmrKcal),
      method: "measured",
      confidence: "high"
    };
  }

  if (
    preferences.bodyFatPercent !== undefined &&
    Number.isFinite(preferences.bodyFatPercent) &&
    preferences.bodyFatPercent >= 3 &&
    preferences.bodyFatPercent <= 60
  ) {
    const fatFreeMassKg = weightKg * (1 - preferences.bodyFatPercent / 100);
    return {
      kcal: Math.round(500 + 22 * fatFreeMassKg),
      method: "cunningham",
      confidence: "medium"
    };
  }

  if (
    preferences.ageYears !== undefined &&
    preferences.heightCm !== undefined &&
    preferences.sexForEquation !== undefined &&
    Number.isFinite(preferences.ageYears) &&
    Number.isFinite(preferences.heightCm)
  ) {
    const sexConstant = preferences.sexForEquation === "male" ? 5 : -161;
    return {
      kcal: Math.round(
        10 * weightKg +
          6.25 * preferences.heightCm -
          5 * preferences.ageYears +
          sexConstant
      ),
      method: "mifflin_st_jeor",
      confidence: "medium"
    };
  }

  return null;
}

export function surplusForExperience(experience: TrainingExperience) {
  return RECOMMENDATION_CONFIG.initialSurplusPct[experience];
}

export function estimateInitialTdee(
  profile: TrackerProfile
): InitialTdeeEstimate | null {
  const rmr = estimateRmr(profile);
  if (!rmr) return null;

  const preferences = nutritionPreferencesFor(profile);
  if (
    !Number.isFinite(preferences.activityFactor) ||
    preferences.activityFactor < RECOMMENDATION_CONFIG.minimumActivityFactor ||
    preferences.activityFactor > RECOMMENDATION_CONFIG.maximumActivityFactor
  ) {
    return null;
  }

  const tdeeKcal = Math.round(rmr.kcal * preferences.activityFactor);
  const surplusPercent = surplusForExperience(preferences.experience);
  return {
    ...rmr,
    tdeeKcal,
    leanBulkAverageCalories:
      Math.round((tdeeKcal * (1 + surplusPercent / 100)) / 25) * 25,
    surplusPercent
  };
}

export function estimatePhaseInitialTargets(
  profile: TrackerProfile,
  currentWeightKg?: number
): PhaseInitialTargetEstimate | null {
  const weightKg =
    currentWeightKg !== undefined && Number.isFinite(currentWeightKg) && currentWeightKg > 0
      ? currentWeightKg
      : profile.startingWeightKg;
  const rmr = estimateRmr(profile, weightKg);
  if (!rmr) return null;

  const activityFactor =
    profile.activityFactor ??
    profile.nutrition?.activityFactor ??
    RECOMMENDATION_CONFIG.defaultActivityFactor;
  if (
    !Number.isFinite(activityFactor) ||
    activityFactor < RECOMMENDATION_CONFIG.minimumActivityFactor ||
    activityFactor > RECOMMENDATION_CONFIG.maximumActivityFactor
  ) {
    return null;
  }

  const preset = PHASE_PRESETS[profile.preset] ?? PHASE_PRESETS.cut_lean;
  const tdeeKcal = Math.round(rmr.kcal * activityFactor);
  const rawCalories = Math.round((tdeeKcal * (1 + preset.initialTdeeDeltaPct / 100)) / 10) * 10;
  const calories =
    profile.phase === "cut"
      ? Math.max(profile.calorieFloorKcal || 1400, rawCalories)
      : Math.max(1400, rawCalories);

  const ranges = recommendedMacroRanges(profile, weightKg, calories);
  const proteinGrams = Math.round((ranges.proteinMinG + ranges.proteinMaxG) / 2);
  const fatGrams = Math.round((ranges.fatMinG + ranges.fatMaxG) / 2);
  const carbsGrams = Math.max(
    50,
    Math.round((calories - proteinGrams * 4 - fatGrams * 9) / 4)
  );

  return {
    ...rmr,
    tdeeKcal,
    deltaPercent: preset.initialTdeeDeltaPct,
    dailyTargets: {
      calories,
      proteinGrams,
      carbsGrams,
      fatGrams
    }
  };
}
