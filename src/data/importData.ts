import { isLocalDate } from "../domain/date";
import { evaluateDataQuality } from "../domain/recommendations";
import type { RecommendationMetrics } from "../domain/recommendations";
import type {
  DailyEntry,
  Exercise,
  TargetPeriod,
  TopSet,
  TrackerProfile,
  TrainingDayPlan,
  WorkoutTemplate
} from "../domain/types";
import type { StoredRecommendation, TrackerSnapshot } from "./trackerData";
import {
  migrateLegacyProfile,
  migrateLegacyTarget,
  migrateTrainingDaysToTemplates,
  normalizeDailyRecord,
  normalizeTopSetRecord,
  normalizeWorkoutTemplateRecord
} from "./v3Migration";

type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function text(value: unknown): value is string {
  return typeof value === "string";
}

function expectArray(value: unknown): Row[] {
  if (!Array.isArray(value) || !value.every(isRow)) {
    throw new Error("Importovaný JSON nemá očakávaný formát.");
  }
  return value;
}

function normalizeProfile(value: unknown): TrackerProfile | null {
  if (value === null || value === undefined) return null;
  if (!isRow(value)) {
    throw new Error("Profil v importe nie je platný.");
  }
  const migrated = migrateLegacyProfile(value);
  if (!migrated) {
    throw new Error("Profil v importe nie je platný.");
  }
  return migrated;
}

function normalizeDaily(value: Row): DailyEntry {
  if (!text(value.date) || !isLocalDate(value.date) || !finite(value.updatedAtMs)) {
    throw new Error("Denný záznam v importe nie je platný.");
  }
  const entry = normalizeDailyRecord(value, value.updatedAtMs);
  if (!entry) {
    throw new Error(`Denný záznam ${value.date} nie je platný.`);
  }
  return entry;
}

function normalizeExercise(value: Row): Exercise {
  if (
    !text(value.id) ||
    !text(value.name) ||
    !text(value.muscleGroup) ||
    !finite(value.repMin) ||
    !finite(value.repMax) ||
    typeof value.isMain !== "boolean" ||
    (value.archivedAtMs !== undefined && !finite(value.archivedAtMs))
  ) {
    throw new Error("Cvik v importe nie je platný.");
  }

  return {
    id: value.id,
    name: value.name,
    muscleGroup: value.muscleGroup,
    repMin: value.repMin,
    repMax: value.repMax,
    isMain: value.isMain,
    ...(value.archivedAtMs !== undefined ? { archivedAtMs: value.archivedAtMs } : {})
  };
}

function normalizeTrainingDay(value: Row): TrainingDayPlan {
  const categoryNames = value.categoryNames;
  if (
    !Number.isInteger(value.weekday) ||
    (value.weekday as number) < 1 ||
    (value.weekday as number) > 7 ||
    !text(value.label) ||
    typeof value.enabled !== "boolean" ||
    !Array.isArray(value.exerciseIds) ||
    !value.exerciseIds.every(text) ||
    (categoryNames !== undefined &&
      (!Array.isArray(categoryNames) || !categoryNames.every(text)))
  ) {
    throw new Error("Tréningový deň v importe nie je platný.");
  }

  return {
    weekday: value.weekday as TrainingDayPlan["weekday"],
    label: value.label,
    enabled: value.enabled,
    exerciseIds: value.exerciseIds,
    categoryNames: categoryNames ?? []
  };
}

function normalizeTopSet(value: Row): TopSet {
  if (!text(value.id) || !finite(value.updatedAtMs)) {
    throw new Error("Top set v importe nie je platný.");
  }
  const normalized = normalizeTopSetRecord(value, value.id, value.updatedAtMs);
  if (!normalized) {
    throw new Error(`Top set ${value.id} nie je platný.`);
  }
  return normalized;
}

function normalizeTarget(value: Row): TargetPeriod {
  if (!text(value.id) || !finite(value.createdAtMs)) {
    throw new Error("Cieľ v importe nie je platný.");
  }
  const migrated = migrateLegacyTarget(value, value.id, value.createdAtMs);
  if (!migrated) {
    throw new Error("Cieľ v importe nie je platný.");
  }
  return migrated;
}

function normalizeWorkoutTemplate(value: Row): WorkoutTemplate {
  if (!text(value.id)) {
    throw new Error("Šablóna v importe nie je platná.");
  }
  const tpl = normalizeWorkoutTemplateRecord(
    value,
    value.id,
    finite(value.updatedAtMs) ? value.updatedAtMs : Date.now()
  );
  if (!tpl) {
    throw new Error(`Šablóna ${value.id} nie je platná.`);
  }
  return tpl;
}

function normalizeRecommendationMetrics(
  value: Row,
  windowStart: string,
  windowEnd: string
): RecommendationMetrics {
  const weightEntries = finite(value.weightEntries)
    ? value.weightEntries
    : finite(value.validWeightsWeek1) && finite(value.validWeightsWeek2)
      ? value.validWeightsWeek1 + value.validWeightsWeek2
      : 14;
  const waistEntries = finite(value.waistEntries)
    ? value.waistEntries
    : finite(value.waistDays)
      ? value.waistDays
      : 0;
  const weeklyWaistChangeCm = finite(value.weeklyWaistChangeCm)
    ? value.weeklyWaistChangeCm
    : finite(value.waistChangeCm)
      ? value.waistChangeCm
      : 0;
  const observationSpanDays = finite(value.observationSpanDays)
    ? value.observationSpanDays
    : Math.max(
        1,
        Math.round(
          (new Date(`${windowEnd}T12:00:00`).getTime() -
            new Date(`${windowStart}T12:00:00`).getTime()) /
            86_400_000
        ) + 1
      );
  return {
    weightEntries,
    calorieDays: finite(value.calorieDays) ? value.calorieDays : 14,
    waistEntries,
    observationSpanDays,
    averageCalories: finite(value.averageCalories) ? value.averageCalories : 0,
    averageWeightKg: finite(value.averageWeightKg) ? value.averageWeightKg : 0,
    calorieMeanAbsoluteErrorPct: finite(value.calorieMeanAbsoluteErrorPct)
      ? value.calorieMeanAbsoluteErrorPct
      : 0,
    weeklyWeightChangePct: finite(value.weeklyWeightChangePct)
      ? value.weeklyWeightChangePct
      : 0,
    weeklyWeightChangeKg: finite(value.weeklyWeightChangeKg)
      ? value.weeklyWeightChangeKg
      : 0,
    weeklyWaistChangeCm,
    performancePercent: finite(value.performancePercent)
      ? value.performancePercent
      : null,
    repeatedExerciseDecline: Boolean(value.repeatedExerciseDecline),
    averageSleep: finite(value.averageSleep) ? value.averageSleep : null,
    averageReadiness: finite(value.averageReadiness) ? value.averageReadiness : null,
    averageTrainingQuality: finite(value.averageTrainingQuality)
      ? value.averageTrainingQuality
      : null
  };
}

function normalizeRecommendation(value: Row): StoredRecommendation {
  if (
    !text(value.id) ||
    !text(value.windowStart) ||
    !isLocalDate(value.windowStart) ||
    !text(value.windowEnd) ||
    !isLocalDate(value.windowEnd) ||
    !["pending", "accepted", "rejected", "insufficient", "hold"].includes(
      String(value.status)
    )
  ) {
    throw new Error("Odporúčanie v importe nie je platné.");
  }

  const metrics = isRow(value.metrics)
    ? normalizeRecommendationMetrics(value.metrics, value.windowStart, value.windowEnd)
    : normalizeRecommendationMetrics({}, value.windowStart, value.windowEnd);
  const quality = evaluateDataQuality(metrics);
  const delta = finite(value.calorieDelta)
    ? value.calorieDelta
    : finite(value.calorieDeltaTraining)
      ? value.calorieDeltaTraining
      : 0;

  return {
    id: value.id,
    schemaVersion: value.schemaVersion === 3 ? 3 : 2,
    engineVersion: text(value.engineVersion) ? value.engineVersion : "3.0.0",
    configVersion: text(value.configVersion) ? value.configVersion : "v3",
    generatedAtMs: finite(value.generatedAtMs) ? value.generatedAtMs : 0,
    windowStart: value.windowStart,
    windowEnd: value.windowEnd,
    status: value.status as StoredRecommendation["status"],
    action: (text(value.action) ? value.action : "none") as StoredRecommendation["action"],
    calorieDelta: delta,
    calorieDeltaTraining: finite(value.calorieDeltaTraining)
      ? value.calorieDeltaTraining
      : delta,
    calorieDeltaRest: finite(value.calorieDeltaRest)
      ? value.calorieDeltaRest
      : delta,
    confidence: ["low", "medium", "high"].includes(String(value.confidence))
      ? (value.confidence as StoredRecommendation["confidence"])
      : "high",
    reasonCodes: Array.isArray(value.reasonCodes) && value.reasonCodes.every(text)
      ? value.reasonCodes
      : [],
    missingData: Array.isArray(value.missingData) && value.missingData.every(text)
      ? value.missingData
      : [],
    metrics,
    dataQuality: quality,
    isProvisional: quality.level !== "high",
    ...(finite(value.decidedAtMs) ? { decidedAtMs: value.decidedAtMs } : {})
  };
}

export function normalizeImportedSnapshot(value: unknown): TrackerSnapshot {
  if (!isRow(value)) {
    throw new Error("Importovaný JSON nemá očakávaný formát.");
  }

  const exercises = expectArray(value.exercises).map(normalizeExercise);
  const trainingDays =
    value.trainingDays !== undefined
      ? expectArray(value.trainingDays).map(normalizeTrainingDay)
      : [];
  const explicitTemplates =
    value.workoutTemplates !== undefined
      ? expectArray(value.workoutTemplates).map(normalizeWorkoutTemplate)
      : [];
  const workoutTemplates =
    explicitTemplates.length > 0
      ? explicitTemplates
      : migrateTrainingDaysToTemplates(
          trainingDays as unknown as Array<Record<string, unknown>>,
          exercises
        );

  return {
    profile: normalizeProfile(value.profile),
    dailyEntries: expectArray(value.dailyEntries).map(normalizeDaily),
    exercises,
    trainingDays,
    workoutTemplates,
    topSets: expectArray(value.topSets).map(normalizeTopSet),
    targets: expectArray(value.targets ?? value.targetHistory ?? []).map(normalizeTarget),
    recommendations: expectArray(value.recommendations ?? []).map(
      normalizeRecommendation
    )
  };
}
