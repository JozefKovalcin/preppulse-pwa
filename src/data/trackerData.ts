import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  waitForPendingWrites,
  writeBatch,
  type DocumentData,
  type Unsubscribe
} from "firebase/firestore";
import { COACHING_ENGINE_VERSION } from "../domain/coachingEngine";
import { isLocalDate } from "../domain/date";
import {
  CALIBRATION_PROFILE,
  DEFAULT_EXERCISES,
  DEFAULT_TRAINING_DAYS,
  DEFAULT_WORKOUT_TEMPLATES
} from "../domain/defaults";
import { calculateMacros, sortTargetPeriodsAsc } from "../domain/macros";
import type { AdaptiveTdeeEstimate } from "../domain/adaptiveTdee";
import { evaluateDataQuality } from "../domain/recommendations";
import type {
  RecommendationAction,
  RecommendationDataQuality,
  RecommendationMetrics
} from "../domain/recommendations";
import type {
  Confidence,
  DailyEntry,
  Exercise,
  LocalDate,
  RecommendationStatus,
  TargetPeriod,
  TopSet,
  TrackerProfile,
  TrainingDayPlan,
  WorkoutTemplate
} from "../domain/types";
import { db } from "./firebase";
import {
  signInWithGoogle,
  signOutCurrentUser,
  subscribeUser
} from "./firebaseAuth";
import { normalizeImportedSnapshot } from "./importData";
import { syncStore } from "./syncStore";
import {
  migrateLegacyProfile,
  migrateLegacyTarget,
  migrateTrainingDaysToTemplates,
  normalizeDailyRecord,
  normalizeTopSetRecord,
  normalizeWorkoutTemplateRecord,
  stripUndefinedDeep
} from "./v3Migration";

export interface StoredRecommendation {
  schemaVersion: 2 | 3;
  engineVersion: string;
  configVersion: string;
  generatedAtMs: number;
  id: string;
  windowStart: LocalDate;
  windowEnd: LocalDate;
  status: RecommendationStatus;
  action: RecommendationAction | "increase" | "decrease" | "hold";
  calorieDelta?: number;
  calorieDeltaTraining: number;
  calorieDeltaRest: number;
  confidence: Confidence;
  reasonCodes: string[];
  missingData: string[];
  dataQuality: RecommendationDataQuality;
  isProvisional: boolean;
  metrics: RecommendationMetrics;
  adaptiveTdee?: AdaptiveTdeeEstimate;
  decidedAtMs?: number;
}

export interface TrackerSnapshot {
  profile: TrackerProfile | null;
  dailyEntries: DailyEntry[];
  exercises: Exercise[];
  trainingDays: TrainingDayPlan[];
  workoutTemplates: WorkoutTemplate[];
  topSets: TopSet[];
  targets: TargetPeriod[];
  recommendations: StoredRecommendation[];
}

export interface TrackerDataSource {
  seedIfNeeded(uid: string): Promise<void>;
  subscribeTracker(uid: string, cb: (value: TrackerSnapshot) => void): Unsubscribe;
  saveDailyEntry(uid: string, value: DailyEntry): Promise<void>;
  deleteDailyEntry(uid: string, date: LocalDate): Promise<void>;
  saveTopSet(uid: string, value: TopSet): Promise<void>;
  deleteTopSet(uid: string, id: string): Promise<void>;
  saveExercise(uid: string, value: Exercise): Promise<void>;
  saveTrainingDay(uid: string, value: TrainingDayPlan): Promise<void>;
  saveWorkoutTemplate(uid: string, value: WorkoutTemplate): Promise<void>;
  deleteWorkoutTemplate(uid: string, id: string): Promise<void>;
  saveProfile(
    uid: string,
    value: TrackerProfile,
    initialTarget?: TargetPeriod
  ): Promise<void>;
  decideRecommendation(
    uid: string,
    value: StoredRecommendation,
    nextTargets?: TargetPeriod
  ): Promise<void>;
  mergeDailyEntries(
    uid: string,
    entries: DailyEntry[],
    profilePatch?: Partial<TrackerProfile>
  ): Promise<{ imported: number }>;
  exportAll(uid: string): Promise<Record<string, unknown>>;
  importAll?(
    uid: string,
    value: unknown,
    options?: { mode: "merge" | "replace" }
  ): Promise<void>;
  reset?(): void;
}

const emptySnapshot = (): TrackerSnapshot => ({
  profile: null,
  dailyEntries: [],
  exercises: [],
  trainingDays: [],
  workoutTemplates: [],
  topSets: [],
  targets: [],
  recommendations: []
});

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const text = (value: unknown): value is string => typeof value === "string";
const stampMs = (value: DocumentData, key: string) =>
  finite(value[key])
    ? value[key]
    : value.updatedAt?.toMillis?.() ?? value.createdAt?.toMillis?.() ?? Date.now();

function mapProfile(value: DocumentData): TrackerProfile | null {
  return migrateLegacyProfile(value as Record<string, unknown>);
}

function mapDaily(value: DocumentData): DailyEntry | null {
  return normalizeDailyRecord(
    value as Record<string, unknown>,
    stampMs(value, "updatedAtMs")
  );
}

function mapExercise(value: DocumentData, id: string): Exercise | null {
  return text(value.name) &&
    text(value.muscleGroup) &&
    finite(value.repMin) &&
    finite(value.repMax) &&
    typeof value.isMain === "boolean" &&
    (value.archivedAtMs === undefined || finite(value.archivedAtMs))
    ? ({ ...value, id } as Exercise)
    : null;
}

function mapDay(value: DocumentData): TrainingDayPlan | null {
  const categoryNames = value.categoryNames;
  return Number.isInteger(value.weekday) &&
    value.weekday >= 1 &&
    value.weekday <= 7 &&
    text(value.label) &&
    typeof value.enabled === "boolean" &&
    Array.isArray(value.exerciseIds) &&
    value.exerciseIds.every(text) &&
    (categoryNames === undefined ||
      (Array.isArray(categoryNames) && categoryNames.every(text)))
    ? ({ ...value, categoryNames: categoryNames ?? [] } as TrainingDayPlan)
    : null;
}

function mapWorkoutTemplate(value: DocumentData, id: string): WorkoutTemplate | null {
  return normalizeWorkoutTemplateRecord(
    value as Record<string, unknown>,
    id,
    stampMs(value, "updatedAtMs")
  );
}

function mapTopSet(value: DocumentData, id: string): TopSet | null {
  return normalizeTopSetRecord(
    value as Record<string, unknown>,
    id,
    stampMs(value, "updatedAtMs")
  );
}

function mapTarget(value: DocumentData, id: string): TargetPeriod | null {
  return migrateLegacyTarget(
    value as Record<string, unknown>,
    id,
    stampMs(value, "createdAtMs")
  );
}

function mapRecommendation(
  value: DocumentData,
  id: string
): StoredRecommendation | null {
  if (!isLocalDate(value.windowStart) || !isLocalDate(value.windowEnd)) {
    return null;
  }
  if (
    !["pending", "accepted", "rejected", "insufficient", "hold"].includes(
      String(value.status)
    )
  ) {
    return null;
  }

  // v3 compact recommendation decision record
  if (value.schemaVersion === 3) {
    const delta = finite(value.calorieDelta)
      ? value.calorieDelta
      : finite(value.calorieDeltaTraining)
        ? value.calorieDeltaTraining
        : 0;
    const defaultMetrics: RecommendationMetrics = {
      weightEntries: 14,
      calorieDays: 14,
      waistEntries: 0,
      observationSpanDays: 14,
      averageCalories: 0,
      averageWeightKg: 0,
      calorieMeanAbsoluteErrorPct: 0,
      weeklyWeightChangePct: 0,
      weeklyWeightChangeKg: 0,
      weeklyWaistChangeCm: 0,
      performancePercent: null,
      repeatedExerciseDecline: false,
      averageSleep: null,
      averageReadiness: null,
      averageTrainingQuality: null
    };
    return {
      schemaVersion: 3,
      engineVersion: text(value.engineVersion)
        ? value.engineVersion
        : COACHING_ENGINE_VERSION,
      configVersion: text(value.configVersion) ? value.configVersion : "v3",
      generatedAtMs: finite(value.generatedAtMs)
        ? value.generatedAtMs
        : stampMs(value, "createdAtMs"),
      id,
      windowStart: value.windowStart,
      windowEnd: value.windowEnd,
      status: value.status,
      action: (
        [
          "increase",
          "decrease",
          "hold",
          "increase_all",
          "increase_training",
          "increase_rest",
          "decrease_all",
          "none"
        ] as const
      ).includes(value.action as StoredRecommendation["action"])
        ? (value.action as StoredRecommendation["action"])
        : "none",
      calorieDelta: delta,
      calorieDeltaTraining: delta,
      calorieDeltaRest: delta,
      confidence: ["low", "medium", "high"].includes(String(value.confidence))
        ? value.confidence
        : "high",
      reasonCodes:
        Array.isArray(value.reasonCodes) && value.reasonCodes.every(text)
          ? value.reasonCodes
          : [],
      missingData:
        Array.isArray(value.missingData) && value.missingData.every(text)
          ? value.missingData
          : [],
      dataQuality: { level: "high", score: 100, messages: [] },
      isProvisional: false,
      metrics: defaultMetrics,
      ...(finite(value.decidedAtMs)
        ? { decidedAtMs: value.decidedAtMs }
        : value.decidedAt?.toMillis?.()
          ? { decidedAtMs: value.decidedAt.toMillis() }
          : {})
    };
  }

  const metrics = value.metrics as DocumentData | undefined;
  if (!metrics) return null;
  const weightEntries = finite(metrics.weightEntries)
    ? metrics.weightEntries
    : finite(metrics.validWeightsWeek1) && finite(metrics.validWeightsWeek2)
      ? metrics.validWeightsWeek1 + metrics.validWeightsWeek2
      : Number.NaN;
  const waistEntries = finite(metrics.waistEntries)
    ? metrics.waistEntries
    : metrics.waistDays;
  const weeklyWaistChangeCm = finite(metrics.weeklyWaistChangeCm)
    ? metrics.weeklyWaistChangeCm
    : metrics.waistChangeCm;
  const observationSpanDays = finite(metrics.observationSpanDays)
    ? metrics.observationSpanDays
    : Math.max(
        1,
        Math.round(
          (new Date(`${value.windowEnd}T12:00:00`).getTime() -
            new Date(`${value.windowStart}T12:00:00`).getTime()) /
            86_400_000
        ) + 1
      );
  const normalizedMetrics: RecommendationMetrics = {
    weightEntries,
    calorieDays: metrics.calorieDays,
    waistEntries,
    observationSpanDays,
    averageCalories: finite(metrics.averageCalories) ? metrics.averageCalories : 0,
    averageWeightKg: finite(metrics.averageWeightKg) ? metrics.averageWeightKg : 0,
    calorieMeanAbsoluteErrorPct: metrics.calorieMeanAbsoluteErrorPct,
    weeklyWeightChangePct: metrics.weeklyWeightChangePct,
    weeklyWeightChangeKg: metrics.weeklyWeightChangeKg,
    weeklyWaistChangeCm,
    performancePercent: metrics.performancePercent,
    repeatedExerciseDecline: metrics.repeatedExerciseDecline,
    averageSleep: metrics.averageSleep,
    averageReadiness: metrics.averageReadiness,
    averageTrainingQuality: metrics.averageTrainingQuality
  };
  const metricNumbers = [
    normalizedMetrics.weightEntries,
    normalizedMetrics.calorieDays,
    normalizedMetrics.waistEntries,
    normalizedMetrics.observationSpanDays,
    normalizedMetrics.averageCalories,
    normalizedMetrics.averageWeightKg,
    normalizedMetrics.calorieMeanAbsoluteErrorPct,
    normalizedMetrics.weeklyWeightChangePct,
    normalizedMetrics.weeklyWeightChangeKg,
    normalizedMetrics.weeklyWaistChangeCm
  ];
  const optionalMetrics = [
    "performancePercent",
    "averageSleep",
    "averageReadiness",
    "averageTrainingQuality"
  ];
  const adaptiveTdee = value.adaptiveTdee as DocumentData | undefined;
  const adaptiveTdeeIsValid =
    adaptiveTdee === undefined ||
    (finite(adaptiveTdee.kcal) &&
      finite(adaptiveTdee.lowKcal) &&
      finite(adaptiveTdee.highKcal) &&
      finite(adaptiveTdee.observedKcal) &&
      ["medium", "high"].includes(adaptiveTdee.confidence) &&
      adaptiveTdee.method === "energy_balance_rolling");
  if (
    !(
      ["increase_training", "increase_all", "decrease_all", "none"].includes(
        value.action
      ) &&
      finite(value.calorieDeltaTraining) &&
      finite(value.calorieDeltaRest) &&
      ["low", "medium", "high"].includes(value.confidence) &&
      Array.isArray(value.reasonCodes) &&
      value.reasonCodes.every(text) &&
      Array.isArray(value.missingData) &&
      value.missingData.every(text) &&
      metricNumbers.every(finite) &&
      optionalMetrics.every((key) => metrics[key] === null || finite(metrics[key])) &&
      typeof metrics.repeatedExerciseDecline === "boolean" &&
      adaptiveTdeeIsValid
    )
  ) {
    return null;
  }

  const dataQuality = value.dataQuality as DocumentData | undefined;
  const normalizedQuality =
    dataQuality &&
    ["low", "medium", "high"].includes(dataQuality.level) &&
    finite(dataQuality.score) &&
    Array.isArray(dataQuality.messages) &&
    dataQuality.messages.every(text)
      ? (dataQuality as RecommendationDataQuality)
      : evaluateDataQuality(normalizedMetrics);
  return {
    ...value,
    id,
    schemaVersion: 2,
    engineVersion: text(value.engineVersion) ? value.engineVersion : "1.x-legacy",
    configVersion: text(value.configVersion) ? value.configVersion : "legacy",
    generatedAtMs: finite(value.generatedAtMs)
      ? value.generatedAtMs
      : stampMs(value, "createdAtMs"),
    metrics: normalizedMetrics,
    dataQuality: normalizedQuality,
    isProvisional:
      typeof value.isProvisional === "boolean"
        ? value.isProvisional
        : normalizedQuality.level !== "high"
  } as StoredRecommendation;
}

function path(uid: string, name: string) {
  return collection(db, "users", uid, name);
}

function firestoreData<T extends Record<string, unknown>>(value: T) {
  return stripUndefinedDeep(value);
}

async function queued(write: Promise<unknown>) {
  await write;
  syncStore.markLocal();
  void waitForPendingWrites(db).then(syncStore.markSynced, syncStore.markError);
}

const MAX_BATCH_OPS = 400;

async function commitInChunks(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>
) {
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const slice = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const op of slice) op(batch);
    await queued(batch.commit());
  }
}

export { signInWithGoogle, signOutCurrentUser, subscribeUser };

export async function seedIfNeeded(uid: string) {
  const profileRef = doc(db, "users", uid, "profile", "main");
  const targetHistoryRef = path(uid, "targetHistory");
  const exercisesRef = path(uid, "exercises");
  const trainingDaysRef = path(uid, "trainingDays");
  const workoutTemplatesRef = path(uid, "workoutTemplates");

  if ((await getDoc(profileRef)).exists()) {
    const templatesSnap = await getDocs(workoutTemplatesRef);
    if (!templatesSnap || !templatesSnap.empty) return;
    const [trainingDaysSnap, exercisesSnap] = await Promise.all([
      getDocs(trainingDaysRef),
      getDocs(exercisesRef)
    ]);
    const mappedExercises = exercisesSnap.docs
      .map((row) => mapExercise(row.data(), row.id))
      .filter((row): row is Exercise => row !== null);
    const effectiveExercises =
      mappedExercises.length > 0 ? mappedExercises : DEFAULT_EXERCISES;
    const migratedTemplates = !trainingDaysSnap.empty
      ? migrateTrainingDaysToTemplates(
          trainingDaysSnap.docs.map(
            (row) => row.data() as Record<string, unknown>
          ),
          effectiveExercises
        )
      : DEFAULT_WORKOUT_TEMPLATES;
    const templatesToPersist =
      migratedTemplates.length > 0
        ? migratedTemplates
        : DEFAULT_WORKOUT_TEMPLATES;
    const batch = writeBatch(db);
    templatesToPersist.forEach((tpl) =>
      batch.set(
        doc(workoutTemplatesRef, tpl.id),
        firestoreData({ ...tpl, updatedAt: serverTimestamp() })
      )
    );
    await queued(batch.commit());
    return;
  }

  const daily = CALIBRATION_PROFILE.dailyTargets;
  const target: TargetPeriod = {
    id: CALIBRATION_PROFILE.startDate,
    effectiveDate: CALIBRATION_PROFILE.startDate,
    daily,
    phase: CALIBRATION_PROFILE.phase,
    training: calculateMacros(daily.calories, daily.proteinGrams, daily.fatGrams),
    rest: calculateMacros(daily.calories, daily.proteinGrams, daily.fatGrams),
    reason: "Počiatočná kalibrácia",
    createdAtMs: Date.now(),
    engineVersion: COACHING_ENGINE_VERSION,
    configVersion: CALIBRATION_PROFILE.preset,
    averageCalories: daily.calories,
    source: "initial"
  };
  const [targetSnap, exercisesSnap, trainingDaysSnap, templatesSnap] =
    await Promise.all([
      getDoc(doc(targetHistoryRef, target.id)),
      getDocs(exercisesRef),
      getDocs(trainingDaysRef),
      getDocs(workoutTemplatesRef)
    ]);

  const batch = writeBatch(db);
  batch.set(
    profileRef,
    firestoreData({ ...CALIBRATION_PROFILE, updatedAt: serverTimestamp() })
  );
  if (!targetSnap.exists()) {
    batch.set(
      doc(targetHistoryRef, target.id),
      firestoreData({ ...target, createdAt: serverTimestamp() })
    );
  }
  if (exercisesSnap.empty) {
    DEFAULT_EXERCISES.forEach((exercise) =>
      batch.set(
        doc(exercisesRef, exercise.id),
        firestoreData({ ...exercise, updatedAt: serverTimestamp() })
      )
    );
  }
  if (trainingDaysSnap.empty) {
    DEFAULT_TRAINING_DAYS.forEach((day) =>
      batch.set(
        doc(trainingDaysRef, String(day.weekday)),
        firestoreData({ ...day, updatedAt: serverTimestamp() })
      )
    );
  }
  if (templatesSnap && templatesSnap.empty) {
    const mappedExercises = exercisesSnap.empty
      ? DEFAULT_EXERCISES
      : exercisesSnap.docs
          .map((row) => mapExercise(row.data(), row.id))
          .filter((row): row is Exercise => row !== null);
    const initialTemplates = trainingDaysSnap.empty
      ? DEFAULT_WORKOUT_TEMPLATES
      : migrateTrainingDaysToTemplates(
          trainingDaysSnap.docs.map(
            (row) => row.data() as Record<string, unknown>
          ),
          mappedExercises.length > 0 ? mappedExercises : DEFAULT_EXERCISES
        );
    (initialTemplates.length > 0
      ? initialTemplates
      : DEFAULT_WORKOUT_TEMPLATES
    ).forEach((tpl) =>
      batch.set(
        doc(workoutTemplatesRef, tpl.id),
        firestoreData({ ...tpl, updatedAt: serverTimestamp() })
      )
    );
  }
  await queued(batch.commit());
}

export function subscribeTracker(
  uid: string,
  cb: (value: TrackerSnapshot) => void
) {
  const value = emptySnapshot();
  let explicitTemplates: WorkoutTemplate[] = [];
  const emit = () => {
    const resolvedTemplates =
      explicitTemplates.length > 0
        ? [...explicitTemplates].sort(
            (a, b) => a.order - b.order || a.name.localeCompare(b.name)
          )
        : value.trainingDays.length > 0
          ? migrateTrainingDaysToTemplates(
              value.trainingDays as unknown as Array<Record<string, unknown>>,
              value.exercises
            )
          : DEFAULT_WORKOUT_TEMPLATES.map((tpl) => structuredClone(tpl));

    cb({
      ...value,
      dailyEntries: [...value.dailyEntries].sort((a, b) =>
        a.date.localeCompare(b.date)
      ),
      exercises: [...value.exercises].sort((a, b) =>
        a.name.localeCompare(b.name)
      ),
      trainingDays: [...value.trainingDays].sort((a, b) => a.weekday - b.weekday),
      workoutTemplates: resolvedTemplates,
      topSets: [...value.topSets].sort((a, b) => a.date.localeCompare(b.date)),
      targets: sortTargetPeriodsAsc(value.targets),
      recommendations: [...value.recommendations].sort((a, b) =>
        a.windowEnd.localeCompare(b.windowEnd)
      )
    });
  };
  const unsubs = [
    onSnapshot(doc(db, "users", uid, "profile", "main"), (snap) => {
      value.profile = snap.exists() ? mapProfile(snap.data()) : null;
      emit();
    }),
    onSnapshot(path(uid, "dailyEntries"), (snap) => {
      value.dailyEntries = snap.docs
        .map((row) => mapDaily(row.data()))
        .filter((row): row is DailyEntry => row !== null);
      emit();
    }),
    onSnapshot(path(uid, "exercises"), (snap) => {
      value.exercises = snap.docs
        .map((row) => mapExercise(row.data(), row.id))
        .filter((row): row is Exercise => row !== null);
      emit();
    }),
    onSnapshot(path(uid, "trainingDays"), (snap) => {
      value.trainingDays = snap.docs
        .map((row) => mapDay(row.data()))
        .filter((row): row is TrainingDayPlan => row !== null);
      emit();
    }),
    onSnapshot(path(uid, "topSets"), (snap) => {
      value.topSets = snap.docs
        .map((row) => mapTopSet(row.data(), row.id))
        .filter((row): row is TopSet => row !== null);
      emit();
    }),
    onSnapshot(path(uid, "targetHistory"), (snap) => {
      value.targets = snap.docs
        .map((row) => mapTarget(row.data(), row.id))
        .filter((row): row is TargetPeriod => row !== null);
      emit();
    }),
    onSnapshot(path(uid, "recommendations"), (snap) => {
      value.recommendations = snap.docs
        .map((row) => mapRecommendation(row.data(), row.id))
        .filter((row): row is StoredRecommendation => row !== null);
      emit();
    }),
    onSnapshot(path(uid, "workoutTemplates"), (snap) => {
      explicitTemplates = snap.docs
        .map((row) => mapWorkoutTemplate(row.data(), row.id))
        .filter((row): row is WorkoutTemplate => row !== null);
      emit();
    })
  ];
  return () => unsubs.forEach((unsubscribe) => unsubscribe());
}

export const saveDailyEntry = (uid: string, value: DailyEntry) =>
  queued(
    setDoc(
      doc(path(uid, "dailyEntries"), value.date),
      firestoreData({ ...value, updatedAt: serverTimestamp() })
    )
  );

export const deleteDailyEntry = (uid: string, date: LocalDate) =>
  queued(deleteDoc(doc(path(uid, "dailyEntries"), date)));

export const saveTopSet = (uid: string, value: TopSet) =>
  queued(
    setDoc(
      doc(path(uid, "topSets"), value.id),
      firestoreData({ ...value, updatedAt: serverTimestamp() })
    )
  );

export const deleteTopSet = (uid: string, id: string) =>
  queued(deleteDoc(doc(path(uid, "topSets"), id)));

export const saveExercise = (uid: string, value: Exercise) =>
  queued(
    setDoc(
      doc(path(uid, "exercises"), value.id),
      firestoreData({ ...value, updatedAt: serverTimestamp() })
    )
  );

export const saveTrainingDay = (uid: string, value: TrainingDayPlan) =>
  queued(
    setDoc(
      doc(path(uid, "trainingDays"), String(value.weekday)),
      firestoreData({ ...value, updatedAt: serverTimestamp() })
    )
  );

export const saveWorkoutTemplate = (uid: string, value: WorkoutTemplate) =>
  queued(
    setDoc(
      doc(path(uid, "workoutTemplates"), value.id),
      firestoreData({ ...value, updatedAt: serverTimestamp() })
    )
  );

export const deleteWorkoutTemplate = (uid: string, id: string) =>
  queued(deleteDoc(doc(path(uid, "workoutTemplates"), id)));

export const saveProfile = (
  uid: string,
  value: TrackerProfile,
  initialTarget?: TargetPeriod
) => {
  const { evaluationDays: _legacyEval, ...cleanProfile } = value;
  void _legacyEval;
  const batch = writeBatch(db);
  batch.set(
    doc(db, "users", uid, "profile", "main"),
    firestoreData({ ...cleanProfile, updatedAt: serverTimestamp() })
  );
  if (initialTarget) {
    batch.set(
      doc(path(uid, "targetHistory"), initialTarget.id),
      firestoreData({
        ...initialTarget,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      })
    );
  }
  return queued(batch.commit());
};

const inFlightRecommendationDecisions = new Set<string>();

export async function decideRecommendation(
  uid: string,
  value: StoredRecommendation,
  nextTargets?: TargetPeriod
) {
  const lockKey = `${uid}:${value.id}`;
  if (inFlightRecommendationDecisions.has(lockKey)) {
    throw new Error("Rozhodnutie sa už ukladá.");
  }
  inFlightRecommendationDecisions.add(lockKey);

  try {
    const batch = writeBatch(db);
    batch.set(
      doc(path(uid, "recommendations"), value.id),
      firestoreData({
        ...value,
        decidedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      })
    );
    if (nextTargets) {
      batch.set(
        doc(path(uid, "targetHistory"), nextTargets.id),
        firestoreData({
          ...nextTargets,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        })
      );
      if (nextTargets.daily) {
        batch.set(
          doc(db, "users", uid, "profile", "main"),
          firestoreData({
            dailyTargets: nextTargets.daily,
            trainingCalories: nextTargets.daily.calories,
            restCalories: nextTargets.daily.calories,
            proteinGrams: nextTargets.daily.proteinGrams,
            fatGrams: nextTargets.daily.fatGrams,
            updatedAt: serverTimestamp()
          }),
          { merge: true }
        );
      }
    }
    await queued(batch.commit());
  } finally {
    inFlightRecommendationDecisions.delete(lockKey);
  }
}

export async function mergeDailyEntries(
  uid: string,
  entries: DailyEntry[],
  profilePatch?: Partial<TrackerProfile>
): Promise<{ imported: number }> {
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const entry of entries) {
    ops.push((batch) =>
      batch.set(
        doc(path(uid, "dailyEntries"), entry.date),
        firestoreData({ ...entry, updatedAt: serverTimestamp() }),
        { merge: true }
      )
    );
  }
  if (profilePatch && Object.keys(profilePatch).length > 0) {
    ops.push((batch) =>
      batch.set(
        doc(db, "users", uid, "profile", "main"),
        firestoreData({ ...profilePatch, updatedAt: serverTimestamp() }),
        { merge: true }
      )
    );
  }
  await commitInChunks(ops);
  return { imported: entries.length };
}

export async function importAll(
  uid: string,
  value: unknown
): Promise<void> {
  const snapshot = normalizeImportedSnapshot(value);
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  if (snapshot.profile) {
    ops.push((batch) =>
      batch.set(
        doc(db, "users", uid, "profile", "main"),
        firestoreData({ ...snapshot.profile, updatedAt: serverTimestamp() })
      )
    );
  }
  for (const entry of snapshot.dailyEntries) {
    ops.push((batch) =>
      batch.set(
        doc(path(uid, "dailyEntries"), entry.date),
        firestoreData({ ...entry, updatedAt: serverTimestamp() })
      )
    );
  }
  for (const exercise of snapshot.exercises) {
    ops.push((batch) =>
      batch.set(
        doc(path(uid, "exercises"), exercise.id),
        firestoreData({ ...exercise, updatedAt: serverTimestamp() })
      )
    );
  }
  for (const tpl of snapshot.workoutTemplates) {
    ops.push((batch) =>
      batch.set(
        doc(path(uid, "workoutTemplates"), tpl.id),
        firestoreData({ ...tpl, updatedAt: serverTimestamp() })
      )
    );
  }
  for (const topSet of snapshot.topSets) {
    ops.push((batch) =>
      batch.set(
        doc(path(uid, "topSets"), topSet.id),
        firestoreData({ ...topSet, updatedAt: serverTimestamp() })
      )
    );
  }
  for (const target of snapshot.targets) {
    ops.push((batch) =>
      batch.set(
        doc(path(uid, "targetHistory"), target.id),
        firestoreData({
          ...target,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        })
      )
    );
  }
  for (const rec of snapshot.recommendations) {
    ops.push((batch) =>
      batch.set(
        doc(path(uid, "recommendations"), rec.id),
        firestoreData({ ...rec, updatedAt: serverTimestamp() })
      )
    );
  }
  await commitInChunks(ops);
}

export async function exportAll(uid: string) {
  const names = [
    "dailyEntries",
    "exercises",
    "trainingDays",
    "workoutTemplates",
    "topSets",
    "targetHistory",
    "recommendations"
  ] as const;
  const profile = await getDoc(doc(db, "users", uid, "profile", "main"));
  const rows = await Promise.all(
    names.map(
      async (name) =>
        [
          name,
          (await getDocs(path(uid, name))).docs.map((item) => ({
            id: item.id,
            ...item.data()
          }))
        ] as const
    )
  );
  return { profile: profile.data() ?? null, ...Object.fromEntries(rows) };
}

export const cloudTrackerData: TrackerDataSource = {
  seedIfNeeded,
  subscribeTracker,
  saveDailyEntry,
  deleteDailyEntry,
  saveTopSet,
  deleteTopSet,
  saveExercise,
  saveTrainingDay,
  saveWorkoutTemplate,
  deleteWorkoutTemplate,
  saveProfile,
  decideRecommendation,
  mergeDailyEntries,
  exportAll,
  importAll
};
