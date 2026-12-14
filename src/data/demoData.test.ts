import { beforeEach, describe, expect, it, vi } from "vitest";
import { calculateE1Rm } from "../domain/performance";
import type { StoredRecommendation, TrackerSnapshot } from "./trackerData";
import { createDemoTrackerData, DEMO_STORAGE_KEY } from "./demoData";

describe("demo tracker data", () => {
  beforeEach(() => localStorage.clear());

  it("saves and edits a daily entry through the same subscription", async () => {
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");
    const listener = vi.fn<(snapshot: TrackerSnapshot) => void>();
    data.subscribeTracker("demo", listener);

    await data.saveDailyEntry("demo", {
      date: "2026-06-19",
      weightKg: 81.4,
      calories: 2900,
      updatedAtMs: 1
    });
    await data.saveDailyEntry("demo", {
      date: "2026-06-19",
      weightKg: 81.7,
      calories: 2950,
      updatedAtMs: 2
    });

    const latest = listener.mock.calls.at(-1)?.[0];
    expect(latest?.dailyEntries).toEqual([
      expect.objectContaining({
        date: "2026-06-19",
        weightKg: 81.7,
        calories: 2950
      })
    ]);
    expect(JSON.parse(localStorage.getItem(DEMO_STORAGE_KEY) ?? "{}")).toBeTruthy();
  });

  it("persists a top set with the calculated e1RM", async () => {
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");

    await data.saveTopSet("demo", {
      id: "2026-06-19__rdl",
      date: "2026-06-19",
      exerciseId: "rdl",
      weightKg: 120,
      reps: 8,
      rir: 1,
      estimated1RmKg: calculateE1Rm(120, 8),
      updatedAtMs: 1
    });

    const exported = await data.exportAll("demo");
    expect(exported.topSets).toEqual([
      expect.objectContaining({
        id: "2026-06-19__rdl",
        estimated1RmKg: 152
      })
    ]);
  });

  it("round-trips both working sets", async () => {
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");

    await data.saveTopSet("demo", {
      id: "2026-06-19__rdl",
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
    });

    const exported = await data.exportAll("demo");
    expect(exported.topSets).toEqual([
      expect.objectContaining({
        sets: [
          expect.objectContaining({ weightKg: 120, reps: 8 }),
          expect.objectContaining({ weightKg: 110, reps: 10 })
        ]
      })
    ]);
  });

  it("imports a validated tracker export into demo storage", async () => {
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");

    await expect(data.importAll?.("demo", {
      profile: {
        startDate: "2026-06-19",
        startingWeightKg: 81.4,
        trainingCalories: 2900,
        restCalories: 2700,
        proteinGrams: 180,
        fatGrams: 50,
        evaluationDays: 14,
        targetGainMinPct: 0.2,
        targetGainMaxPct: 0.35
      },
      dailyEntries: [{
        date: "2026-06-20",
        weightKg: 82,
        calories: 2800,
        updatedAtMs: 2
      }],
      exercises: [],
      trainingDays: [],
      topSets: [],
      targets: [],
      recommendations: []
    })).resolves.toBeUndefined();

    await expect(data.importAll?.("demo", {
      profile: null,
      dailyEntries: [{ date: "2026-06-20", weightKg: 3, updatedAtMs: 2 }],
      exercises: [],
      trainingDays: [],
      topSets: [],
      targets: [],
      recommendations: []
    })).rejects.toThrow("Denný záznam 2026-06-20 nie je platný.");

    expect(await data.exportAll("demo")).toEqual(
      expect.objectContaining({
        dailyEntries: [expect.objectContaining({ date: "2026-06-20", weightKg: 82 })]
      })
    );
  });

  it("rejects overlapping decisions and allows a later separate decision", async () => {
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");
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

    const first = data.decideRecommendation("demo", recommendation);
    await expect(
      data.decideRecommendation("demo", recommendation)
    ).rejects.toThrow("Rozhodnutie sa už ukladá.");
    await first;

    await expect(
      data.decideRecommendation("demo", {
        ...recommendation,
        status: "accepted"
      })
    ).resolves.toBeUndefined();
  });

  it("preserves existing Tracker daily fields and topSets when merging PrepPilot weight/kcal", async () => {
    const data = createDemoTrackerData(localStorage);
    await data.seedIfNeeded("demo");

    await data.saveDailyEntry("demo", {
      date: "2026-11-24",
      weightKg: 84.8,
      updatedAtMs: 1
    });
    await data.saveTopSet("demo", {
      id: "2026-11-24__rdl",
      date: "2026-11-24",
      exerciseId: "rdl",
      weightKg: 140,
      reps: 8,
      rir: 1,
      estimated1RmKg: 177.33,
      updatedAtMs: 1
    });

    await data.mergeDailyEntries("demo", [
      {
        date: "2026-11-24",
        calories: 2090,
        proteinGrams: 210,
        carbsGrams: 249,
        fatGrams: 25.2,
        updatedAtMs: 2
      }
    ]);

    const exported = await data.exportAll("demo");
    expect(exported.dailyEntries).toEqual([
      expect.objectContaining({
        date: "2026-11-24",
        weightKg: 84.8,
        calories: 2090,
        proteinGrams: 210,
        carbsGrams: 249,
        fatGrams: 25.2
      })
    ]);
    expect(exported.topSets).toEqual([
      expect.objectContaining({
        id: "2026-11-24__rdl",
        weightKg: 140
      })
    ]);
  });
});
