import type {
  Exercise,
  TrackerProfile,
  TrainingDayPlan,
  WorkoutTemplate
} from "./types";
import { RECOMMENDATION_CONFIG } from "./recommendationConfig";

export const CALIBRATION_PROFILE: TrackerProfile = {
  schemaVersion: 3,
  startDate: "2026-06-19",
  startingWeightKg: 84.5,
  phase: "cut",
  preset: "cut_lean",
  phaseStartedAtDate: "2026-06-19",
  dailyTargets: {
    calories: 2100,
    proteinGrams: 190,
    carbsGrams: 234,
    fatGrams: 45
  },
  tolerancePctPoints: 0.15,
  calorieFloorKcal: 1400,
  waterFluctuation: false,
  redWarningSigns: false,
  activityFactor: RECOMMENDATION_CONFIG.defaultActivityFactor,
  // Transitional v2 mirror fields kept until legacy callers are retired
  trainingCalories: 2100,
  restCalories: 2100,
  proteinGrams: 190,
  fatGrams: 45,
  targetGainMinPct: RECOMMENDATION_CONFIG.targetGainMinPctPerWeek,
  targetGainMaxPct: RECOMMENDATION_CONFIG.targetGainMaxPctPerWeek,
  nutrition: {
    phase: "lean_bulk",
    experience: "advanced",
    activityFactor: RECOMMENDATION_CONFIG.defaultActivityFactor,
    proteinGPerKg: RECOMMENDATION_CONFIG.defaultProteinGPerKg,
    fatGPerKg: RECOMMENDATION_CONFIG.defaultFatGPerKg,
    trainingDayPremiumKcal: 0
  }
};

const mainExerciseRows: Array<[string, string, string, number, number]> = [
  ["incline-db-press", "Incline DB press", "Hrudník", 6, 10],
  ["machine-chest-press", "Machine chest press", "Hrudník", 8, 12],
  ["flat-bench-press", "Flat Bench Press", "Hrudník", 6, 10],
  ["chest-supported-row", "Chest-supported row", "Chrbát", 8, 12],
  ["lat-pulldown", "Lat pulldown", "Chrbát", 8, 12],
  ["chin-row", "Chin row", "Ramená", 10, 15],
  ["cable-lateral-raise", "Cable lateral raise", "Ramená", 8, 15],
  ["hack-squat-leg-press", "Hack squat / leg press", "Quads", 6, 10],
  ["seated-lying-leg-curl", "Seated/lying leg curl", "Hamstringy", 8, 15],
  ["rdl", "RDL", "Hamstringy", 6, 10],
  ["hip-thrust", "Hip thrust", "Glutes", 8, 12],
  ["walking-lunge", "Walking lunge", "Glutes", 10, 15],
  ["standing-calf-raise", "Standing calf raise", "Lýtka", 8, 15],
  ["cable-crunch", "Cable crunch", "Brucho", 10, 20],
  ["dragon-flag", "Dragon Flag", "Brucho", 8, 15]
];

export const DEFAULT_EXERCISES: Exercise[] = mainExerciseRows.map(
  ([id, name, muscleGroup, repMin, repMax]) => ({
    id,
    name,
    muscleGroup,
    repMin,
    repMax,
    isMain: true
  })
);

export const DEFAULT_WORKOUT_TEMPLATES: WorkoutTemplate[] = [
  {
    id: "push-a",
    name: "Push A",
    order: 0,
    exercises: [
      { exerciseId: "flat-bench-press", targetSets: 3 },
      { exerciseId: "incline-db-press", targetSets: 3 },
      { exerciseId: "cable-lateral-raise", targetSets: 3 }
    ],
    updatedAtMs: 1
  },
  {
    id: "pull-a",
    name: "Pull A",
    order: 1,
    exercises: [
      { exerciseId: "chest-supported-row", targetSets: 3 },
      { exerciseId: "lat-pulldown", targetSets: 3 },
      { exerciseId: "chin-row", targetSets: 3 }
    ],
    updatedAtMs: 1
  },
  {
    id: "legs-a",
    name: "Legs A",
    order: 2,
    exercises: [
      { exerciseId: "hack-squat-leg-press", targetSets: 3 },
      { exerciseId: "rdl", targetSets: 3 },
      { exerciseId: "seated-lying-leg-curl", targetSets: 3 },
      { exerciseId: "standing-calf-raise", targetSets: 3 }
    ],
    updatedAtMs: 1
  },
  {
    id: "upper-b",
    name: "Upper B",
    order: 3,
    exercises: [
      { exerciseId: "machine-chest-press", targetSets: 3 },
      { exerciseId: "lat-pulldown", targetSets: 3 },
      { exerciseId: "cable-lateral-raise", targetSets: 3 },
      { exerciseId: "cable-crunch", targetSets: 3 }
    ],
    updatedAtMs: 1
  }
];

/** @deprecated Legacy v2 schedule retained only for v2->v3 migration fallback. */
export const DEFAULT_TRAINING_DAYS: TrainingDayPlan[] = [
  {
    weekday: 1,
    label: "Lower / quads",
    enabled: true,
    categoryNames: [],
    exerciseIds: [
      "hack-squat-leg-press",
      "seated-lying-leg-curl",
      "standing-calf-raise",
      "cable-crunch"
    ]
  },
  { weekday: 2, label: "Voľno", enabled: false, exerciseIds: [], categoryNames: [] },
  {
    weekday: 3,
    label: "Hrudník priority / pull",
    enabled: true,
    categoryNames: [],
    exerciseIds: ["incline-db-press", "chest-supported-row"]
  },
  { weekday: 4, label: "Voľno", enabled: false, exerciseIds: [], categoryNames: [] },
  {
    weekday: 5,
    label: "Pump / objem",
    enabled: true,
    categoryNames: [],
    exerciseIds: ["machine-chest-press", "cable-lateral-raise", "chin-row"]
  },
  {
    weekday: 6,
    label: "Posterior / pull",
    enabled: true,
    categoryNames: [],
    exerciseIds: ["rdl", "hip-thrust", "walking-lunge", "lat-pulldown"]
  },
  {
    weekday: 7,
    label: "Hrudník weakpoint / brucho",
    enabled: true,
    categoryNames: [],
    exerciseIds: ["flat-bench-press", "dragon-flag"]
  }
];
