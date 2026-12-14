import { beforeEach, describe, expect, it, vi } from "vitest";
import { CALIBRATION_PROFILE } from "../domain/defaults";
import type { StoredRecommendation } from "./trackerData";

const firestore = vi.hoisted(() => {
  class FakeFieldValue {
    readonly _methodName: string;
    constructor(methodName = "serverTimestamp") {
      this._methodName = methodName;
    }
  }
  const timestampSentinel = new FakeFieldValue();
  let resolveCommit = () => {};
  const refPath = (...parts: unknown[]) =>
    parts
      .map((part) => (typeof part === "string" ? part : ""))
      .filter(Boolean)
      .join("/");
  const collection = vi.fn((...parts: unknown[]) => refPath(...parts));
  const doc = vi.fn((...parts: unknown[]) => refPath(...parts));
  const getDoc = vi.fn();
  const getDocs = vi.fn();
  const setDoc = vi.fn();
  const onSnapshot = vi.fn();
  const commit = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        resolveCommit = resolve;
      })
  );
  const batch = {
    set: vi.fn(),
    commit
  };
  return {
    batch,
    collection,
    commit,
    doc,
    getDoc,
    getDocs,
    setDoc,
    onSnapshot,
    timestampSentinel,
    resolveCommit: () => resolveCommit()
  };
});

vi.mock("firebase/firestore", () => ({
  collection: firestore.collection,
  deleteDoc: vi.fn(() => Promise.resolve()),
  doc: firestore.doc,
  getDoc: firestore.getDoc,
  getDocs: firestore.getDocs,
  onSnapshot: firestore.onSnapshot,
  serverTimestamp: vi.fn(() => firestore.timestampSentinel),
  setDoc: firestore.setDoc,
  waitForPendingWrites: vi.fn(() => Promise.resolve()),
  writeBatch: vi.fn(() => firestore.batch)
}));
vi.mock("./firebase", () => ({ db: {} }));
vi.mock("./firebaseAuth", () => ({
  signInWithGoogle: vi.fn(),
  signOutCurrentUser: vi.fn(),
  subscribeUser: vi.fn()
}));

import {
  decideRecommendation,
  saveDailyEntry,
  saveTrainingDay,
  saveProfile,
  seedIfNeeded,
  saveTopSet,
  subscribeTracker
} from "./trackerData";

const recommendation = {
  schemaVersion: 2,
  engineVersion: "2.0.0",
  configVersion: "lean-bulk-2026-08",
  generatedAtMs: 1,
  id: "2026-07-02",
  windowStart: "2026-06-19",
  windowEnd: "2026-07-02",
  status: "rejected",
  action: "none",
  calorieDeltaTraining: 0,
  calorieDeltaRest: 0,
  confidence: "high",
  reasonCodes: [],
  missingData: [],
  dataQuality: { level: "high", score: 100, messages: ["Dostatok dát."] },
  isProvisional: false,
  metrics: {
    weightEntries: 14,
    calorieDays: 14,
    waistEntries: 14,
    observationSpanDays: 14,
    averageCalories: 2800,
    averageWeightKg: 81.4,
    calorieMeanAbsoluteErrorPct: 0,
    weeklyWeightChangePct: 0,
    weeklyWeightChangeKg: 0,
    weeklyWaistChangeCm: 0,
    performancePercent: 0,
    repeatedExerciseDecline: false,
    averageSleep: 8,
    averageReadiness: 8,
    averageTrainingQuality: 8
  }
} satisfies StoredRecommendation;

describe("cloud seeding", () => {
  beforeEach(() => {
    firestore.batch.set.mockClear();
    firestore.commit.mockClear();
    firestore.getDoc.mockReset();
    firestore.getDocs.mockReset();
  });

  it("does not overwrite existing exercises or training days when creating a missing profile", async () => {
    firestore.getDoc
      .mockResolvedValueOnce({ exists: () => false })
      .mockResolvedValueOnce({ exists: () => true });
    firestore.getDocs.mockResolvedValue({
      empty: false,
      docs: [{ id: "existing", data: () => ({}) }]
    });
    firestore.commit.mockResolvedValueOnce(undefined);

    await seedIfNeeded("user-1");

    const writtenRefs = firestore.batch.set.mock.calls.map(([ref]) => String(ref));
    expect(writtenRefs).toContain("users/user-1/profile/main");
    expect(writtenRefs).not.toContain("users/user-1/exercises/incline-db-press");
    expect(writtenRefs).not.toContain("users/user-1/trainingDays/1");
    expect(firestore.getDocs).toHaveBeenCalledWith("users/user-1/exercises");
    expect(firestore.getDocs).toHaveBeenCalledWith("users/user-1/trainingDays");
  });

  it("materializes migrated workoutTemplates for an upgrading v2 cloud user when profile exists and workoutTemplates is empty", async () => {
    firestore.getDoc.mockResolvedValueOnce({ exists: () => true });
    firestore.getDocs.mockImplementation(async (ref: string) => {
      if (ref === "users/v2-user/workoutTemplates") {
        return { empty: true, docs: [] };
      }
      if (ref === "users/v2-user/trainingDays") {
        return {
          empty: false,
          docs: [
            {
              id: "1",
              data: () => ({
                weekday: 1,
                label: "Push Day",
                enabled: true,
                exerciseIds: ["flat-bench-press"],
                categoryNames: []
              })
            },
            {
              id: "3",
              data: () => ({
                weekday: 3,
                label: "Pull Day",
                enabled: true,
                exerciseIds: ["chest-supported-row"],
                categoryNames: []
              })
            },
            {
              id: "5",
              data: () => ({
                weekday: 5,
                label: "Rest",
                enabled: false,
                exerciseIds: [],
                categoryNames: []
              })
            }
          ]
        };
      }
      if (ref === "users/v2-user/exercises") {
        return {
          empty: false,
          docs: [
            {
              id: "flat-bench-press",
              data: () => ({
                name: "Flat Bench Press",
                muscleGroup: "Hrudník",
                repMin: 6,
                repMax: 10,
                isMain: true
              })
            },
            {
              id: "chest-supported-row",
              data: () => ({
                name: "Chest-supported row",
                muscleGroup: "Chrbát",
                repMin: 8,
                repMax: 12,
                isMain: true
              })
            }
          ]
        };
      }
      return { empty: true, docs: [] };
    });
    firestore.commit.mockResolvedValueOnce(undefined);

    await seedIfNeeded("v2-user");

    expect(firestore.commit).toHaveBeenCalledOnce();
    const writtenRefs = firestore.batch.set.mock.calls.map(([ref]) => String(ref));
    expect(writtenRefs).toEqual([
      "users/v2-user/workoutTemplates/migrated-day-1",
      "users/v2-user/workoutTemplates/migrated-day-3"
    ]);
    const firstPayload = firestore.batch.set.mock.calls[0]?.[1];
    expect(firstPayload).toMatchObject({
      id: "migrated-day-1",
      name: "Push Day",
      order: 0,
      exercises: [{ exerciseId: "flat-bench-press", targetSets: 3 }]
    });
    expect(firstPayload.updatedAt).toBe(firestore.timestampSentinel);
  });
});

describe("cloud recommendation decisions", () => {
  beforeEach(() => {
    firestore.batch.set.mockClear();
    firestore.commit.mockClear();
  });

  it("rejects overlapping decisions and allows a later separate decision", async () => {
    const first = decideRecommendation("user-1", recommendation);

    await expect(
      decideRecommendation("user-1", recommendation)
    ).rejects.toThrow("Rozhodnutie sa už ukladá.");
    expect(firestore.commit).toHaveBeenCalledOnce();

    firestore.resolveCommit();
    await first;

    const later = decideRecommendation("user-1", {
      ...recommendation,
      status: "accepted"
    });
    expect(firestore.commit).toHaveBeenCalledTimes(2);
    firestore.resolveCommit();
    await expect(later).resolves.toBeUndefined();
  });
});

describe("cloud writes", () => {
  beforeEach(() => {
    firestore.setDoc.mockClear();
    firestore.batch.set.mockClear();
  });

  it("omits undefined optional fields before sending data to Firestore", async () => {
    await saveDailyEntry("user-1", {
      date: "2026-06-19",
      dayTypeOverride: undefined,
      weightKg: 80.4,
      waistCm: 82,
      calories: 2900,
      sleepScore: 8,
      readinessScore: 10,
      trainingQualityScore: 8,
      updatedAtMs: 1
    });

    const dailyPayload = firestore.setDoc.mock.calls[0][1];
    expect(dailyPayload).not.toHaveProperty("dayTypeOverride");
    expect(Object.getPrototypeOf(firestore.timestampSentinel)).not.toBe(
      Object.prototype
    );
    expect(dailyPayload.updatedAt).toBe(firestore.timestampSentinel);

    await saveTopSet("user-1", {
      id: "2026-06-19__bench",
      date: "2026-06-19",
      exerciseId: "bench",
      weightKg: 100,
      reps: 8,
      rir: 2,
      note: undefined,
      estimated1RmKg: 126.67,
      updatedAtMs: 1
    });

    const topSetPayload = firestore.setDoc.mock.calls[1][1];
    expect(topSetPayload).not.toHaveProperty("note");
  });

  it("writes both working sets to Firestore", async () => {
    await saveTopSet("user-1", {
      id: "2026-06-19__bench",
      date: "2026-06-19",
      exerciseId: "bench",
      weightKg: 100,
      reps: 6,
      rir: 2,
      estimated1RmKg: 120,
      sets: [
        { weightKg: 100, reps: 6, rir: 2, estimated1RmKg: 120 },
        { weightKg: 90, reps: 10, rir: 1, estimated1RmKg: 120 }
      ],
      updatedAtMs: 1
    });

    expect(firestore.setDoc.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        sets: [
          expect.objectContaining({ weightKg: 100, reps: 6 }),
          expect.objectContaining({ weightKg: 90, reps: 10 })
        ]
      })
    );
  });

  it("writes training day category names to Firestore", async () => {
    await saveTrainingDay("user-1", {
      weekday: 5,
      label: "Push",
      enabled: true,
      exerciseIds: ["bench"],
      categoryNames: ["Hrudník", "Triceps"]
    });

    expect(firestore.setDoc.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        weekday: 5,
        exerciseIds: ["bench"],
        categoryNames: ["Hrudník", "Triceps"]
      })
    );
  });

  it("writes a profile and explicitly selected initial target in one batch", async () => {
    firestore.commit.mockResolvedValueOnce(undefined);
    await saveProfile(
      "user-1",
      CALIBRATION_PROFILE,
      {
        id: "initial-2026-06-20",
        effectiveDate: "2026-06-20",
        training: { calories: 2900, proteinGrams: 147, carbsGrams: 431.75, fatGrams: 65 },
        rest: { calories: 2700, proteinGrams: 147, carbsGrams: 381.75, fatGrams: 65 },
        reason: "Počiatočný odhad",
        createdAtMs: 1,
        source: "initial"
      }
    );

    const writtenRefs = firestore.batch.set.mock.calls.map(([ref]) => String(ref));
    expect(writtenRefs).toEqual(expect.arrayContaining([
      "users/user-1/profile/main",
      "users/user-1/targetHistory/initial-2026-06-20"
    ]));
    expect(firestore.batch.set.mock.calls[0][1]).not.toHaveProperty("evaluationDays");
  });
});

describe("cloud top-set reads", () => {
  beforeEach(() => {
    firestore.onSnapshot.mockClear();
  });

  it("rejects a malformed second working set", () => {
    const listener = vi.fn();
    subscribeTracker("user-1", listener);
    const topSetCallback = firestore.onSnapshot.mock.calls[4][1];

    topSetCallback({
      docs: [{
        id: "2026-06-19__bench",
        data: () => ({
          date: "2026-06-19",
          exerciseId: "bench",
          weightKg: 100,
          reps: 6,
          rir: 2,
          estimated1RmKg: 120,
          sets: [
            { weightKg: 100, reps: 6, rir: 2, estimated1RmKg: 120 },
            { weightKg: 0, reps: 10, rir: 1, estimated1RmKg: 0 }
          ],
          updatedAtMs: 1
        })
      }]
    });

    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({ topSets: [] })
    );
  });
});

describe("cloud training day reads", () => {
  beforeEach(() => {
    firestore.onSnapshot.mockClear();
  });

  it("reads category names and defaults older training days to an empty category list", () => {
    const listener = vi.fn();
    subscribeTracker("user-1", listener);
    const trainingDaysCallback = firestore.onSnapshot.mock.calls[3][1];

    trainingDaysCallback({
      docs: [
        {
          data: () => ({
            weekday: 5,
            label: "Push",
            enabled: true,
            exerciseIds: ["bench"],
            categoryNames: ["Hrudník"]
          })
        },
        {
          data: () => ({
            weekday: 6,
            label: "Pull",
            enabled: true,
            exerciseIds: ["row"]
          })
        }
      ]
    });

    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({
        trainingDays: [
          expect.objectContaining({ weekday: 5, categoryNames: ["Hrudník"] }),
          expect.objectContaining({ weekday: 6, categoryNames: [] })
        ]
      })
    );
  });
});

describe("cloud PrepPilot mergeDailyEntries", () => {
  beforeEach(() => {
    firestore.batch.set.mockClear();
    firestore.commit.mockReset();
    firestore.commit.mockResolvedValue(undefined);
  });

  it("merges dailyEntries documents with { merge: true } so overlapping Tracker fields and topSets stay intact", async () => {
    const { mergeDailyEntries } = await import("./trackerData");
    await mergeDailyEntries(
      "user-1",
      [
        {
          date: "2026-11-24",
          weightKg: 84.5,
          calories: 2063,
          proteinGrams: 210,
          carbsGrams: 249,
          fatGrams: 25.2,
          updatedAtMs: 100
        }
      ],
      { phase: "cut", calorieFloorKcal: 1450 }
    );

    expect(firestore.batch.set).toHaveBeenCalledWith(
      "users/user-1/dailyEntries/2026-11-24",
      expect.objectContaining({
        date: "2026-11-24",
        weightKg: 84.5,
        calories: 2063
      }),
      { merge: true }
    );
    expect(firestore.batch.set).toHaveBeenCalledWith(
      "users/user-1/profile/main",
      expect.objectContaining({
        phase: "cut",
        calorieFloorKcal: 1450
      }),
      { merge: true }
    );
  });
});
