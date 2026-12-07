export type LocalDate = `${number}-${number}-${number}`;
export type DayType = "training" | "rest";
export type RecommendationStatus = "pending" | "accepted" | "rejected" | "insufficient" | "hold";
export type Confidence = "low" | "medium" | "high";
export type NutritionPhase = "cut" | "lean_bulk" | "maintenance";
export type PhasePresetId =
  | "cut_early"
  | "cut_lean"
  | "cut_stage"
  | "bulk_advanced"
  | "bulk_intermediate"
  | "bulk_novice"
  | "maintenance";
export type WeeklyRecoveryState = "good" | "worse";
export type ThemePreference = "dark" | "light" | "system";
export type TrainingExperience = "intermediate" | "advanced";
export type SexForEquation = "male" | "female";

export interface MacroTargets {
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
}

/** @deprecated Kept only for reading/migrating schemaVersion 2 profiles. */
export interface NutritionPreferences {
  phase: NutritionPhase;
  experience: TrainingExperience;
  ageYears?: number;
  heightCm?: number;
  sexForEquation?: SexForEquation;
  bodyFatPercent?: number;
  measuredRmrKcal?: number;
  activityFactor: number;
  proteinGPerKg: number;
  fatGPerKg: number;
  trainingDayPremiumKcal: number;
  creatineChangeDate?: LocalDate;
  largeCarbChangeDate?: LocalDate;
  setupCompletedAtMs?: number;
}

export interface TrackerProfile {
  schemaVersion?: 2 | 3;
  startDate: LocalDate;
  startingWeightKg: number;
  phase: NutritionPhase;
  preset: PhasePresetId;
  phaseStartedAtDate: LocalDate;
  dailyTargets: MacroTargets;
  customTargetMinPct?: number;
  customTargetMaxPct?: number;
  tolerancePctPoints: number;
  calorieFloorKcal: number;
  waterFluctuation?: boolean;
  redWarningSigns?: boolean;
  weeklyRecovery?: WeeklyRecoveryState;
  weeklyRecoveryDate?: LocalDate;
  sexForEquation?: SexForEquation;
  ageYears?: number;
  heightCm?: number;
  experienceYears?: number;
  bodyFatPercent?: number;
  measuredRmrKcal?: number;
  activityFactor?: number;
  /** @deprecated Legacy v2 compatibility fields retained during migration. */
  trainingCalories: number;
  /** @deprecated Legacy v2 compatibility fields retained during migration. */
  restCalories: number;
  /** @deprecated Legacy v2 compatibility fields retained during migration. */
  proteinGrams: number;
  /** @deprecated Legacy v2 compatibility fields retained during migration. */
  fatGrams: number;
  /** @deprecated Legacy v1 compatibility field. */
  evaluationDays?: 14;
  /** @deprecated Legacy v2 compatibility fields retained during migration. */
  targetGainMinPct: number;
  /** @deprecated Legacy v2 compatibility fields retained during migration. */
  targetGainMaxPct: number;
  /** @deprecated Legacy v2 compatibility fields retained during migration. */
  nutrition?: NutritionPreferences;
}

export interface DailyEntry {
  date: LocalDate;
  weightKg?: number;
  calories?: number;
  proteinGrams?: number;
  carbsGrams?: number;
  fatGrams?: number;
  updatedAtMs: number;
  /** @deprecated Legacy v2 field ignored in v3 UI/coach. */
  dayTypeOverride?: DayType;
  /** @deprecated Legacy v2 field ignored in v3 UI/coach. */
  waistCm?: number;
  /** @deprecated Legacy v2 field ignored in v3 UI/coach. */
  sleepScore?: number;
  /** @deprecated Legacy v2 field ignored in v3 UI/coach. */
  readinessScore?: number;
  /** @deprecated Legacy v2 field ignored in v3 UI/coach. */
  trainingQualityScore?: number;
}

export interface Exercise {
  id: string;
  name: string;
  muscleGroup: string;
  repMin: number;
  repMax: number;
  isMain: boolean;
  archivedAtMs?: number;
}

export interface WorkoutTemplateSlot {
  exerciseId: string;
  targetSets: number;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  order: number;
  exercises: WorkoutTemplateSlot[];
  archivedAtMs?: number;
  updatedAtMs: number;
}

/** @deprecated Legacy v2 weekday schedule migrated automatically to WorkoutTemplate. */
export interface TrainingDayPlan {
  weekday: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  label: string;
  enabled: boolean;
  exerciseIds: string[];
  categoryNames?: string[];
}

export interface WorkingSet {
  weightKg: number;
  reps: number;
  rir: number;
  estimated1RmKg: number;
  completed?: boolean;
}

export interface TopSet {
  id: string;
  date: LocalDate;
  exerciseId: string;
  templateId?: string;
  weightKg: number;
  reps: number;
  rir: number;
  note?: string;
  estimated1RmKg: number;
  sets?: WorkingSet[];
  updatedAtMs: number;
}

export interface TargetPeriod {
  id: string;
  effectiveDate: LocalDate;
  daily?: MacroTargets;
  phase?: NutritionPhase;
  /** @deprecated Legacy v2 training-day macros. */
  training: MacroTargets;
  /** @deprecated Legacy v2 rest-day macros. */
  rest: MacroTargets;
  reason: string;
  createdAtMs: number;
  engineVersion?: string;
  configVersion?: string;
  adaptiveTdeeKcal?: number;
  averageCalories?: number;
  source?: "initial" | "manual" | "recommendation" | "phase_switch";
}
