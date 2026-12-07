import { describe, expect, it } from "vitest";
import { makeDailyEntry, makeTopSet } from "../test/fixtures";
import { CALIBRATION_PROFILE } from "./defaults";
import {
  validateDailyEntry,
  validateTopSet,
  validateTrackerProfile
} from "./validation";

describe("validateTrackerProfile", () => {
  it("accepts the versioned v3 defaults", () => {
    expect(validateTrackerProfile(CALIBRATION_PROFILE)).toEqual([]);
  });

  it("rejects unsafe equation, floor, and macro inputs", () => {
    expect(
      validateTrackerProfile({
        ...CALIBRATION_PROFILE,
        ageYears: 12,
        activityFactor: 3,
        calorieFloorKcal: 800,
        dailyTargets: {
          calories: 900,
          proteinGrams: 0,
          carbsGrams: -10,
          fatGrams: 0
        }
      })
    ).toEqual(
      expect.arrayContaining([
        "Denný kalorický cieľ musí byť medzi 1 000 a 8 000 kcal.",
        "Makro ciele musia byť platné nezáporné čísla.",
        "Stop hranica kalórií musí byť medzi 1 000 a 5 000 kcal.",
        "Vek musí byť medzi 14 a 100 rokov.",
        "Faktor aktivity nie je platný."
      ])
    );
  });
});

describe("validateDailyEntry", () => {
  it("returns all invalid daily-entry messages in field order", () => {
    expect(
      validateDailyEntry(
        makeDailyEntry({
          date: "2026-06-19",
          weightKg: 0,
          calories: -1,
          proteinGrams: -2,
          carbsGrams: 2000,
          fatGrams: 600
        })
      )
    ).toEqual([
      "Váha musí byť medzi 25 a 400 kg.",
      "Kalórie musia byť medzi 400 a 10 000.",
      "Proteín musí byť medzi 0 a 1 000 g.",
      "Sacharidy musia byť medzi 0 a 1 500 g.",
      "Tuky musia byť medzi 0 a 500 g."
    ]);
  });

  it("requires at least one recorded value", () => {
    expect(validateDailyEntry(makeDailyEntry())).toEqual([
      "Zadaj aspoň jednu hodnotu."
    ]);
  });

  it.each([
    { weightKg: 25 },
    { weightKg: 400, calories: 10_000 },
    { weightKg: 84.5, calories: 2090, proteinGrams: 210, carbsGrams: 249, fatGrams: 25.2 }
  ])("accepts valid daily values %#", (values) => {
    expect(validateDailyEntry(makeDailyEntry(values))).toEqual([]);
  });

  it("rejects non-finite daily numeric values", () => {
    expect(
      validateDailyEntry(
        makeDailyEntry({
          weightKg: Number.NaN,
          calories: Number.NaN,
          proteinGrams: Number.POSITIVE_INFINITY
        })
      )
    ).toEqual([
      "Váha musí byť medzi 25 a 400 kg.",
      "Kalórie musia byť medzi 400 a 10 000.",
      "Proteín musí byť medzi 0 a 1 000 g."
    ]);
  });
});

describe("validateTopSet", () => {
  it("validates multiple working sets", () => {
    expect(
      validateTopSet(
        makeTopSet({
          sets: [
            { weightKg: 100, reps: 8, rir: 2, estimated1RmKg: 126.67, completed: true },
            { weightKg: 0, reps: 8.5, rir: 11, estimated1RmKg: 0, completed: true }
          ]
        })
      )
    ).toEqual([
      "Séria 2: Váha musí byť väčšia ako 0 kg.",
      "Séria 2: Opakovania musia byť 1–100.",
      "Séria 2: RIR musí byť 0–10."
    ]);
  });

  it("rejects non-positive weight, decimal reps, and out-of-range RIR", () => {
    expect(
      validateTopSet(
        makeTopSet({
          weightKg: 0,
          reps: 1.5,
          rir: -1
        })
      )
    ).toEqual([
      "Váha musí byť väčšia ako 0 kg.",
      "Opakovania musia byť 1–100.",
      "RIR musí byť 0–10."
    ]);
  });

  it.each([
    { weightKg: 0.1, reps: 1, rir: 0 },
    { weightKg: 1000, reps: 100, rir: 10 }
  ])("accepts valid top-set boundaries %#", (values) => {
    expect(validateTopSet(makeTopSet(values))).toEqual([]);
  });
});
