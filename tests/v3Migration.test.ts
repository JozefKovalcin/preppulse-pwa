import { serverTimestamp, Timestamp } from "firebase/firestore";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_EXERCISES, DEFAULT_TRAINING_DAYS } from "../src/domain/defaults";
import { createDemoTrackerData } from "../src/data/demoData";
import {
  migrateLegacyProfile,
  migrateLegacyTarget,
  migrateTrainingDaysToTemplates,
  normalizeTopSetRecord,
  stripUndefinedDeep
} from "../src/data/v3Migration";

describe("v2 to v3 migration helpers", () => {
  it("migrates a legacy v2 lean-bulk profile into a unified v3 TrackerProfile", () => {
    const migrated = migrateLegacyProfile({
      schemaVersion: 2,
      startDate: "2026-06-19",
      startingWeightKg: 81.4,
      trainingCalories: 2900,
      restCalories: 2700,
      proteinGrams: 160,
      fatGrams: 65,
      targetGainMinPct: 0.05,
      targetGainMaxPct: 0.25,
      nutrition: {
        phase: "lean_bulk",
        experience: "advanced",
        ageYears: 24,
        heightCm: 173,
        sexForEquation: "male",
        activityFactor: 1.55,
        proteinGPerKg: 1.9,
        fatGPerKg: 0.8,
        trainingDayPremiumKcal: 200
      }
    });

    expect(migrated).not.toBeNull();
    expect(migrated).toMatchObject({
      schemaVersion: 3,
      phase: "lean_bulk",
      preset: "bulk_advanced",
      phaseStartedAtDate: "2026-06-19",
      ageYears: 24,
      heightCm: 173,
      sexForEquation: "male",
      dailyTargets: {
        calories: 2800,
        proteinGrams: 160,
        fatGrams: 65
      }
    });
  });

  it("migrates legacy training/rest TargetPeriod into unified daily MacroTargets", () => {
    const target = migrateLegacyTarget(
      {
        effectiveDate: "2026-06-20",
        training: { calories: 2900, proteinGrams: 180, carbsGrams: 412, fatGrams: 60 },
        rest: { calories: 2700, proteinGrams: 180, carbsGrams: 362, fatGrams: 60 },
        averageCalories: 2814,
        reason: "Initial",
        createdAtMs: 10
      },
      "2026-06-20"
    );

    expect(target?.daily).toMatchObject({
      calories: 2814,
      proteinGrams: 180,
      fatGrams: 60
    });
  });

  it("converts enabled v2 trainingDays (including category exercises) into WorkoutTemplates", () => {
    const templates = migrateTrainingDaysToTemplates(
      DEFAULT_TRAINING_DAYS as unknown as Array<Record<string, unknown>>,
      DEFAULT_EXERCISES
    );

    expect(templates).toHaveLength(5);
    expect(templates[0]).toMatchObject({
      name: "Lower / quads",
      order: 0
    });
    expect(templates[0]?.exercises.length).toBe(4);
    expect(templates[0]?.exercises[0]?.targetSets).toBe(3);
  });

  it("normalizes legacy 2-set and new multi-set TopSet records with completed flags", () => {
    const legacy = normalizeTopSetRecord(
      {
        date: "2026-06-19",
        exerciseId: "rdl",
        weightKg: 120,
        reps: 8,
        rir: 1,
        estimated1RmKg: 152,
        sets: [
          { weightKg: 120, reps: 8, rir: 1, estimated1RmKg: 152 },
          { weightKg: 110, reps: 10, rir: 2, estimated1RmKg: 146.67 }
        ],
        updatedAtMs: 1
      },
      "2026-06-19__rdl"
    );
    expect(legacy?.sets).toHaveLength(2);
    expect(legacy?.sets?.every((s) => s.completed === true)).toBe(true);

    const fourSets = normalizeTopSetRecord(
      {
        date: "2026-11-24",
        exerciseId: "flat-bench-press",
        templateId: "push-a",
        weightKg: 100,
        reps: 8,
        rir: 2,
        estimated1RmKg: 126.67,
        sets: [
          { weightKg: 100, reps: 8, rir: 2, estimated1RmKg: 126.67, completed: true },
          { weightKg: 100, reps: 8, rir: 1.5, estimated1RmKg: 126.67, completed: true },
          { weightKg: 95, reps: 9, rir: 1, estimated1RmKg: 123.5, completed: true },
          { weightKg: 90, reps: 10, rir: 1, estimated1RmKg: 120, completed: true }
        ],
        updatedAtMs: 2
      },
      "2026-11-24__flat-bench-press"
    );
    expect(fourSets?.sets).toHaveLength(4);
    expect(fourSets?.templateId).toBe("push-a");
  });

  it("preserves Firestore FieldValue and Timestamp class instances untouched while stripping undefined and NaN from plain objects and arrays", () => {
    const sentinel = serverTimestamp();
    const ts = Timestamp.fromMillis(1700000000000);
    expect(Object.getPrototypeOf(sentinel)).not.toBe(Object.prototype);
    expect(Object.getPrototypeOf(ts)).not.toBe(Object.prototype);

    const cleaned = stripUndefinedDeep({
      date: "2026-11-24",
      optionalText: undefined,
      badNumber: Number.NaN,
      updatedAt: sentinel,
      createdAt: ts,
      nested: {
        keep: 42,
        dropUndefined: undefined,
        dropNaN: Number.NaN,
        innerSentinel: sentinel
      },
      items: [
        { a: 1, b: undefined, c: Number.NaN, at: sentinel }
      ]
    });

    expect(cleaned.updatedAt).toBe(sentinel);
    expect(cleaned.createdAt).toBe(ts);
    expect(cleaned.nested.innerSentinel).toBe(sentinel);
    expect(cleaned.items[0]?.at).toBe(sentinel);
    expect(cleaned).not.toHaveProperty("optionalText");
    expect(cleaned).not.toHaveProperty("badNumber");
    expect(cleaned.nested).toEqual({ keep: 42, innerSentinel: sentinel });
    expect(cleaned.items[0]).toEqual({ a: 1, at: sentinel });
  });
});

describe("demo storage v3 operations", () => {
  beforeEach(() => localStorage.clear());

  it("supports mergeDailyEntries, deleteDailyEntry, deleteTopSet, and workoutTemplates CRUD", async () => {
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");

    await data.mergeDailyEntries(
      "demo",
      [
        { date: "2026-11-23", weightKg: 84.6, calories: 2025, updatedAtMs: 1 },
        { date: "2026-11-24", weightKg: 84.5, calories: 2090, proteinGrams: 210, updatedAtMs: 2 }
      ],
      { calorieFloorKcal: 1500 }
    );

    let snapshot: Awaited<ReturnType<typeof data.exportAll>> = await data.exportAll("demo");
    expect((snapshot.dailyEntries as unknown[]).length).toBe(2);
    expect((snapshot.profile as { calorieFloorKcal: number }).calorieFloorKcal).toBe(1500);

    await data.deleteDailyEntry("demo", "2026-11-23");
    snapshot = await data.exportAll("demo");
    expect((snapshot.dailyEntries as Array<{ date: string }>).map((e) => e.date)).toEqual([
      "2026-11-24"
    ]);

    await data.saveWorkoutTemplate("demo", {
      id: "custom-arms",
      name: "Arms & Delts",
      order: 10,
      exercises: [{ exerciseId: "cable-lateral-raise", targetSets: 4 }],
      updatedAtMs: 5
    });
    snapshot = await data.exportAll("demo");
    expect(
      (snapshot.workoutTemplates as Array<{ id: string }>).some(
        (t) => t.id === "custom-arms"
      )
    ).toBe(true);

    await data.deleteWorkoutTemplate("demo", "custom-arms");
    snapshot = await data.exportAll("demo");
    expect(
      (snapshot.workoutTemplates as Array<{ id: string }>).some(
        (t) => t.id === "custom-arms"
      )
    ).toBe(false);
  });
});
