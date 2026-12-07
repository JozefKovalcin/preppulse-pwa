import { isLocalDate } from "./date";
import { PHASE_PRESETS } from "./phasePresets";
import { RECOMMENDATION_CONFIG } from "./recommendationConfig";
import type {
  DailyEntry,
  TopSet,
  TrackerProfile,
  WorkingSet,
  WorkoutTemplate
} from "./types";

function isOutsideOptionalRange(
  value: number | undefined,
  min: number,
  max: number
): boolean {
  return value !== undefined && (!Number.isFinite(value) || value < min || value > max);
}

export function validateDailyEntry(entry: DailyEntry): string[] {
  const errors: string[] = [];

  if (isOutsideOptionalRange(entry.weightKg, 25, 400)) {
    errors.push("Váha musí byť medzi 25 a 400 kg.");
  }
  if (isOutsideOptionalRange(entry.calories, 400, 10_000)) {
    errors.push("Kalórie musia byť medzi 400 a 10 000.");
  }
  if (isOutsideOptionalRange(entry.proteinGrams, 0, 1_000)) {
    errors.push("Proteín musí byť medzi 0 a 1 000 g.");
  }
  if (isOutsideOptionalRange(entry.carbsGrams, 0, 1_500)) {
    errors.push("Sacharidy musia byť medzi 0 a 1 500 g.");
  }
  if (isOutsideOptionalRange(entry.fatGrams, 0, 500)) {
    errors.push("Tuky musia byť medzi 0 a 500 g.");
  }

  const hasAnyMetric = [
    entry.weightKg,
    entry.calories,
    entry.proteinGrams,
    entry.carbsGrams,
    entry.fatGrams
  ].some((value) => value !== undefined && Number.isFinite(value));

  if (errors.length === 0 && !hasAnyMetric) {
    errors.push("Zadaj aspoň jednu hodnotu.");
  }

  return errors;
}

export function validateTrackerProfile(profile: TrackerProfile): string[] {
  const errors: string[] = [];
  if (!isLocalDate(profile.startDate)) {
    errors.push("Dátum začiatku profilu nie je platný.");
  }
  if (
    !Number.isFinite(profile.startingWeightKg) ||
    profile.startingWeightKg < 25 ||
    profile.startingWeightKg > 400
  ) {
    errors.push("Východisková hmotnosť musí byť medzi 25 a 400 kg.");
  }

  if (profile.schemaVersion === 3 || profile.dailyTargets !== undefined) {
    if (!["cut", "lean_bulk", "maintenance"].includes(profile.phase)) {
      errors.push("Zvolená fáza nie je platná.");
    }
    if (!Object.hasOwn(PHASE_PRESETS, profile.preset)) {
      errors.push("Zvolený vedecký preset nie je platný.");
    }
    if (!isLocalDate(profile.phaseStartedAtDate)) {
      errors.push("Dátum začiatku fázy nie je platný.");
    }
    const dt = profile.dailyTargets;
    if (
      !dt ||
      !Number.isFinite(dt.calories) ||
      dt.calories < 1_000 ||
      dt.calories > 8_000
    ) {
      errors.push("Denný kalorický cieľ musí byť medzi 1 000 a 8 000 kcal.");
    }
    if (
      !dt ||
      ![dt.proteinGrams, dt.fatGrams].every((v) => Number.isFinite(v) && v > 0) ||
      !Number.isFinite(dt.carbsGrams) ||
      dt.carbsGrams < 0
    ) {
      errors.push("Makro ciele musia byť platné nezáporné čísla.");
    }
    if (
      !Number.isFinite(profile.tolerancePctPoints) ||
      profile.tolerancePctPoints < 0 ||
      profile.tolerancePctPoints > 0.3
    ) {
      errors.push("Tolerancia tempa musí byť od 0 do 0,30 p. b.");
    }
    if (
      !Number.isFinite(profile.calorieFloorKcal) ||
      profile.calorieFloorKcal < 1_000 ||
      profile.calorieFloorKcal > 5_000
    ) {
      errors.push("Stop hranica kalórií musí byť medzi 1 000 a 5 000 kcal.");
    }
    if (
      profile.customTargetMinPct !== undefined ||
      profile.customTargetMaxPct !== undefined
    ) {
      if (
        profile.customTargetMinPct === undefined ||
        profile.customTargetMaxPct === undefined ||
        !Number.isFinite(profile.customTargetMinPct) ||
        !Number.isFinite(profile.customTargetMaxPct) ||
        profile.customTargetMinPct < -2 ||
        profile.customTargetMaxPct > 2 ||
        profile.customTargetMinPct >= profile.customTargetMaxPct
      ) {
        errors.push("Vlastné hranice tempa musia byť medzi −2,00 a +2,00 % (dolná < horná).");
      }
    }
    if (
      profile.ageYears !== undefined &&
      (!Number.isInteger(profile.ageYears) || profile.ageYears < 14 || profile.ageYears > 100)
    ) {
      errors.push("Vek musí byť medzi 14 a 100 rokov.");
    }
    if (isOutsideOptionalRange(profile.heightCm, 100, 250)) {
      errors.push("Výška musí byť medzi 100 a 250 cm.");
    }
    if (isOutsideOptionalRange(profile.bodyFatPercent, 3, 60)) {
      errors.push("Telesný tuk musí byť medzi 3 a 60 %.");
    }
    if (isOutsideOptionalRange(profile.experienceYears, 0, 60)) {
      errors.push("Roky tréningu musia byť medzi 0 a 60.");
    }
    if (isOutsideOptionalRange(profile.measuredRmrKcal, 800, 4_000)) {
      errors.push("Merané RMR musí byť medzi 800 a 4 000 kcal.");
    }
    if (
      isOutsideOptionalRange(
        profile.activityFactor,
        RECOMMENDATION_CONFIG.minimumActivityFactor,
        RECOMMENDATION_CONFIG.maximumActivityFactor
      )
    ) {
      errors.push("Faktor aktivity nie je platný.");
    }
    return errors;
  }

  // Legacy v2 validation fallback for v2 migration unit checks
  if (
    ![profile.trainingCalories, profile.restCalories].every(
      (value) => Number.isFinite(value) && value >= 1_200 && value <= 7_000
    )
  ) {
    errors.push("Kalorické ciele musia byť medzi 1 200 a 7 000 kcal.");
  }
  if (
    ![profile.proteinGrams, profile.fatGrams].every(
      (value) => Number.isFinite(value) && value > 0
    )
  ) {
    errors.push("Makro ciele musia byť kladné čísla.");
  }
  return errors;
}

function validateWorkingSet(set: WorkingSet, prefix = ""): string[] {
  const errors: string[] = [];

  if (!Number.isFinite(set.weightKg) || set.weightKg <= 0 || set.weightKg > 1000) {
    errors.push(`${prefix}Váha musí byť väčšia ako 0 kg.`);
  }
  if (!Number.isFinite(set.reps) || !Number.isInteger(set.reps) || set.reps < 1 || set.reps > 100) {
    errors.push(`${prefix}Opakovania musia byť 1–100.`);
  }
  if (!Number.isFinite(set.rir) || set.rir < 0 || set.rir > 10) {
    errors.push(`${prefix}RIR musí byť 0–10.`);
  }

  return errors;
}

export function validateTopSet(topSet: TopSet): string[] {
  if (topSet.sets !== undefined) {
    if (topSet.sets.length < 1 || topSet.sets.length > 12) {
      return ["Zadaj 1 až 12 pracovných sérií."];
    }
    const completedSets = topSet.sets.filter((set) => set.completed !== false);
    if (completedSets.length === 0) {
      return ["Odškrtni aspoň jednu dokončenú sériu."];
    }
    return topSet.sets.flatMap((set, index) =>
      set.completed === false
        ? []
        : validateWorkingSet(set, `Séria ${index + 1}: `)
    );
  }

  return validateWorkingSet(topSet);
}

export function validateWorkoutTemplate(template: WorkoutTemplate): string[] {
  const errors: string[] = [];
  if (!template.name || !template.name.trim()) {
    errors.push("Názov šablóny nesmie byť prázdny.");
  }
  if (!Number.isFinite(template.order)) {
    errors.push("Poradie šablóny musí byť číslo.");
  }
  if (!Array.isArray(template.exercises)) {
    errors.push("Šablóna musí obsahovať zoznam cvikov.");
    return errors;
  }
  for (const slot of template.exercises) {
    if (!slot.exerciseId || !slot.exerciseId.trim()) {
      errors.push("Cvik v šablóne nie je platný.");
    }
    if (
      !Number.isInteger(slot.targetSets) ||
      slot.targetSets < 1 ||
      slot.targetSets > 12
    ) {
      errors.push("Počet cieľových sérií musí byť 1–12.");
    }
  }
  return errors;
}
