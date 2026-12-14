import { calculateMacros, sortTargetPeriodsAsc } from "../domain/macros";
import {
  CALIBRATION_PROFILE,
  DEFAULT_EXERCISES,
  DEFAULT_TRAINING_DAYS,
  DEFAULT_WORKOUT_TEMPLATES
} from "../domain/defaults";
import { COACHING_ENGINE_VERSION } from "../domain/coachingEngine";
import type {
  DailyEntry,
  Exercise,
  LocalDate,
  TargetPeriod,
  TopSet,
  TrackerProfile,
  TrainingDayPlan,
  WorkoutTemplate
} from "../domain/types";
import { syncStore } from "./syncStore";
import { normalizeImportedSnapshot } from "./importData";
import {
  migrateLegacyProfile,
  migrateLegacyTarget,
  migrateTrainingDaysToTemplates,
  normalizeDailyRecord,
  normalizeTopSetRecord,
  normalizeWorkoutTemplateRecord,
  stripUndefinedDeep
} from "./v3Migration";
import type {
  StoredRecommendation,
  TrackerDataSource,
  TrackerSnapshot
} from "./trackerData";

export const DEMO_STORAGE_KEY = "lean-bulk-tracker-demo-v1";

type DemoState = TrackerSnapshot;

const seedState = (): DemoState => {
  const daily = CALIBRATION_PROFILE.dailyTargets;
  return {
    profile: structuredClone(CALIBRATION_PROFILE),
    dailyEntries: [],
    exercises: DEFAULT_EXERCISES.map((row) => ({ ...row })),
    trainingDays: DEFAULT_TRAINING_DAYS.map((row) => ({
      ...row,
      exerciseIds: [...row.exerciseIds],
      categoryNames: [...(row.categoryNames ?? [])]
    })),
    workoutTemplates: DEFAULT_WORKOUT_TEMPLATES.map((tpl) => ({
      ...tpl,
      exercises: tpl.exercises.map((slot) => ({ ...slot }))
    })),
    topSets: [],
    targets: [
      {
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
      }
    ],
    recommendations: []
  };
};

function normalizeDemoState(raw: unknown): DemoState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return seedState();
  const obj = raw as Record<string, unknown>;
  const profile =
    obj.profile && typeof obj.profile === "object"
      ? migrateLegacyProfile(obj.profile as Record<string, unknown>)
      : null;
  const exercises = Array.isArray(obj.exercises)
    ? (obj.exercises as Exercise[])
    : DEFAULT_EXERCISES.map((e) => ({ ...e }));
  const trainingDays = Array.isArray(obj.trainingDays)
    ? (obj.trainingDays as TrainingDayPlan[])
    : [];
  const rawTemplates = Array.isArray(obj.workoutTemplates)
    ? obj.workoutTemplates
        .map((t) =>
          t && typeof t === "object"
            ? normalizeWorkoutTemplateRecord(
                t as Record<string, unknown>,
                String((t as Record<string, unknown>).id ?? "")
              )
            : null
        )
        .filter((t): t is WorkoutTemplate => t !== null)
    : [];
  const workoutTemplates =
    rawTemplates.length > 0
      ? rawTemplates
      : trainingDays.length > 0
        ? migrateTrainingDaysToTemplates(
            trainingDays as unknown as Array<Record<string, unknown>>,
            exercises
          )
        : DEFAULT_WORKOUT_TEMPLATES.map((tpl) => structuredClone(tpl));
  const dailyEntries = Array.isArray(obj.dailyEntries)
    ? obj.dailyEntries
        .map((e) =>
          e && typeof e === "object"
            ? normalizeDailyRecord(e as Record<string, unknown>)
            : null
        )
        .filter((e): e is DailyEntry => e !== null)
    : [];
  const topSets = Array.isArray(obj.topSets)
    ? obj.topSets
        .map((s) =>
          s && typeof s === "object"
            ? normalizeTopSetRecord(
                s as Record<string, unknown>,
                String((s as Record<string, unknown>).id ?? "")
              )
            : null
        )
        .filter((s): s is TopSet => s !== null)
    : [];
  const targets = Array.isArray(obj.targets)
    ? sortTargetPeriodsAsc(
        obj.targets
          .map((t) =>
            t && typeof t === "object"
              ? migrateLegacyTarget(
                  t as Record<string, unknown>,
                  String((t as Record<string, unknown>).id ?? "")
                )
              : null
          )
          .filter((t): t is TargetPeriod => t !== null)
      )
    : [];
  const recommendations = Array.isArray(obj.recommendations)
    ? (obj.recommendations as StoredRecommendation[])
    : [];

  return {
    profile: profile ?? structuredClone(CALIBRATION_PROFILE),
    dailyEntries,
    exercises,
    trainingDays,
    workoutTemplates,
    topSets,
    targets,
    recommendations
  };
}

export function createDemoTrackerData(storage: Storage): TrackerDataSource {
  const listeners = new Set<(value: TrackerSnapshot) => void>();
  const inFlightRecommendationDecisions = new Set<string>();
  const read = (): DemoState => {
    try {
      const raw = storage.getItem(DEMO_STORAGE_KEY);
      return raw ? normalizeDemoState(JSON.parse(raw)) : seedState();
    } catch {
      return seedState();
    }
  };
  const write = (value: DemoState) => {
    const clean = stripUndefinedDeep({
      ...value,
      targets: sortTargetPeriodsAsc(value.targets)
    });
    storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(clean));
    syncStore.markLocal();
    listeners.forEach((listener) => listener(structuredClone(clean)));
    queueMicrotask(syncStore.markSynced);
  };
  const upsert = <T, K extends keyof T>(rows: T[], value: T, key: K) => {
    const index = rows.findIndex((row) => row[key] === value[key]);
    if (index >= 0) rows[index] = value;
    else rows.push(value);
  };

  return {
    async seedIfNeeded() {
      if (!storage.getItem(DEMO_STORAGE_KEY)) write(seedState());
    },
    subscribeTracker(_uid, cb) {
      listeners.add(cb);
      cb(structuredClone(read()));
      return () => listeners.delete(cb);
    },
    async saveDailyEntry(_uid, value: DailyEntry) {
      const state = read();
      upsert(state.dailyEntries, stripUndefinedDeep(value), "date");
      write(state);
    },
    async deleteDailyEntry(_uid, date: LocalDate) {
      const state = read();
      state.dailyEntries = state.dailyEntries.filter((item) => item.date !== date);
      write(state);
    },
    async saveTopSet(_uid, value: TopSet) {
      const state = read();
      upsert(state.topSets, stripUndefinedDeep(value), "id");
      write(state);
    },
    async deleteTopSet(_uid, id: string) {
      const state = read();
      state.topSets = state.topSets.filter((item) => item.id !== id);
      write(state);
    },
    async saveExercise(_uid, value: Exercise) {
      const state = read();
      upsert(state.exercises, stripUndefinedDeep(value), "id");
      write(state);
    },
    async saveTrainingDay(_uid, value: TrainingDayPlan) {
      const state = read();
      upsert(state.trainingDays, stripUndefinedDeep(value), "weekday");
      write(state);
    },
    async saveWorkoutTemplate(_uid, value: WorkoutTemplate) {
      const state = read();
      upsert(state.workoutTemplates, stripUndefinedDeep(value), "id");
      write(state);
    },
    async deleteWorkoutTemplate(_uid, id: string) {
      const state = read();
      state.workoutTemplates = state.workoutTemplates.filter((t) => t.id !== id);
      write(state);
    },
    async saveProfile(_uid, value: TrackerProfile, initialTarget?: TargetPeriod) {
      const state = read();
      state.profile = stripUndefinedDeep(value);
      if (initialTarget) upsert(state.targets, stripUndefinedDeep(initialTarget), "id");
      write(state);
    },
    async decideRecommendation(
      uid,
      value: StoredRecommendation,
      nextTargets?: TargetPeriod
    ) {
      const lockKey = `${uid}:${value.id}`;
      if (inFlightRecommendationDecisions.has(lockKey)) {
        throw new Error("Rozhodnutie sa už ukladá.");
      }
      inFlightRecommendationDecisions.add(lockKey);

      try {
        await Promise.resolve();
        const state = read();
        upsert(state.recommendations, stripUndefinedDeep(value), "id");
        if (nextTargets) {
          upsert(state.targets, stripUndefinedDeep(nextTargets), "id");
          if (state.profile && nextTargets.daily) {
            state.profile = {
              ...state.profile,
              dailyTargets: nextTargets.daily,
              trainingCalories: nextTargets.daily.calories,
              restCalories: nextTargets.daily.calories,
              proteinGrams: nextTargets.daily.proteinGrams,
              fatGrams: nextTargets.daily.fatGrams
            };
          }
        }
        write(state);
      } finally {
        inFlightRecommendationDecisions.delete(lockKey);
      }
    },
    async mergeDailyEntries(_uid, entries, profilePatch) {
      const state = read();
      for (const entry of entries) {
        const existing = state.dailyEntries.find(
          (item) => item.date === entry.date
        );
        upsert(
          state.dailyEntries,
          stripUndefinedDeep({ ...existing, ...entry }),
          "date"
        );
      }
      if (profilePatch && state.profile) {
        const merged = migrateLegacyProfile({
          ...state.profile,
          ...profilePatch
        });
        if (merged) state.profile = merged;
      }
      write(state);
      return { imported: entries.length };
    },
    async exportAll() {
      return structuredClone(read()) as unknown as Record<string, unknown>;
    },
    async importAll(_uid, value: unknown, options?: { mode: "merge" | "replace" }) {
      const imported = normalizeImportedSnapshot(value);
      if (options?.mode === "merge") {
        const state = read();
        if (imported.profile) state.profile = imported.profile;
        imported.dailyEntries.forEach((e) => upsert(state.dailyEntries, e, "date"));
        imported.exercises.forEach((e) => upsert(state.exercises, e, "id"));
        imported.workoutTemplates.forEach((t) => upsert(state.workoutTemplates, t, "id"));
        imported.topSets.forEach((s) => upsert(state.topSets, s, "id"));
        imported.targets.forEach((t) => upsert(state.targets, t, "id"));
        imported.recommendations.forEach((r) => upsert(state.recommendations, r, "id"));
        write(state);
      } else {
        write(imported);
      }
    },
    reset() {
      storage.removeItem(DEMO_STORAGE_KEY);
      write(seedState());
    }
  };
}
