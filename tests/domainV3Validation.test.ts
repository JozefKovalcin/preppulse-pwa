import { describe, expect, it } from "vitest";
import { DEFAULT_EXERCISES, DEFAULT_WORKOUT_TEMPLATES, CALIBRATION_PROFILE } from "../src/domain/defaults";
import {
  PHASE_PRESETS,
  recommendedMacroRanges,
  resolveDailyEntryCalories,
  resolveTargetRateRange
} from "../src/domain/phasePresets";
import type { DailyEntry, TopSet, WorkoutTemplate } from "../src/domain/types";
import {
  validateDailyEntry,
  validateTopSet,
  validateTrackerProfile,
  validateWorkoutTemplate
} from "../src/domain/validation";

describe("v3 scientific phase presets", () => {
  it("defines evidence-based signed weekly rate bounds for all 7 presets", () => {
    expect(PHASE_PRESETS.cut_early.rateRangePctPerWeek).toEqual([-0.9, -0.5]);
    expect(PHASE_PRESETS.cut_lean.rateRangePctPerWeek).toEqual([-0.7, -0.4]);
    expect(PHASE_PRESETS.cut_stage.rateRangePctPerWeek).toEqual([-0.5, -0.25]);
    expect(PHASE_PRESETS.bulk_advanced.rateRangePctPerWeek).toEqual([0.1, 0.2]);
    expect(PHASE_PRESETS.bulk_intermediate.rateRangePctPerWeek).toEqual([0.15, 0.3]);
    expect(PHASE_PRESETS.bulk_novice.rateRangePctPerWeek).toEqual([0.25, 0.45]);
    expect(PHASE_PRESETS.maintenance.rateRangePctPerWeek).toEqual([-0.15, 0.15]);
  });

  it("uses custom target rate bounds when valid and falls back to preset otherwise", () => {
    expect(
      resolveTargetRateRange({
        preset: "cut_lean",
        customTargetMinPct: -0.8,
        customTargetMaxPct: -0.45
      })
    ).toEqual([-0.8, -0.45]);

    expect(
      resolveTargetRateRange({
        preset: "bulk_advanced",
        customTargetMinPct: 0.5,
        customTargetMaxPct: 0.2
      })
    ).toEqual([0.1, 0.2]);
  });

  it("calculates FFM-based protein and hormone-safe fat ranges in a cut", () => {
    const ranges = recommendedMacroRanges(
      { phase: "cut", preset: "cut_lean", bodyFatPercent: 15 },
      84.5,
      2100
    );
    // FFM = 84.5 * 0.85 = 71.825 -> 2.3..3.1 g/kg FFM = 165..223 g
    expect(ranges.proteinMinG).toBe(165);
    expect(ranges.proteinMaxG).toBe(223);
    // 15% of 2100 / 9 = 35g, but 0.5 g/kg BW floor = 42g; 30% of 2100 / 9 = 70g
    expect(ranges.fatMinG).toBe(42);
    expect(ranges.fatMaxG).toBe(70);
    expect(ranges.proteinBasisLabel).toContain("FFM");
  });

  it("calculates total-bodyweight protein ranges in lean bulk", () => {
    const ranges = recommendedMacroRanges(
      { phase: "lean_bulk", preset: "bulk_advanced" },
      80,
      2800
    );
    expect(ranges.proteinMinG).toBe(128);
    expect(ranges.proteinMaxG).toBe(176);
    expect(ranges.fatMinG).toBe(62);
    expect(ranges.fatMaxG).toBe(93);
  });
});

describe("resolveDailyEntryCalories", () => {
  it("computes calories from P/C/F when explicit calories are omitted", () => {
    expect(
      resolveDailyEntryCalories({
        proteinGrams: 210,
        carbsGrams: 249,
        fatGrams: 25.2
      })
    ).toBe(2063);
  });

  it("preserves explicit calories when provided", () => {
    expect(
      resolveDailyEntryCalories({
        calories: 2090,
        proteinGrams: 210,
        carbsGrams: 249,
        fatGrams: 25.2
      })
    ).toBe(2090);
  });

  it("returns undefined when calories are omitted and macros are incomplete", () => {
    expect(resolveDailyEntryCalories({ proteinGrams: 190, carbsGrams: 220 })).toBeUndefined();
  });
});

describe("v3 validation", () => {
  it("validates 5-field daily entries and requires at least one recorded metric", () => {
    const empty: DailyEntry = { date: "2026-11-24", updatedAtMs: 1 };
    expect(validateDailyEntry(empty)).toEqual(["Zadaj aspoň jednu hodnotu."]);

    expect(
      validateDailyEntry({
        date: "2026-11-24",
        weightKg: 84.5,
        updatedAtMs: 1
      })
    ).toEqual([]);

    expect(
      validateDailyEntry({
        date: "2026-11-24",
        proteinGrams: 190,
        carbsGrams: 230,
        fatGrams: 45,
        updatedAtMs: 1
      })
    ).toEqual([]);

    expect(
      validateDailyEntry({
        date: "2026-11-24",
        weightKg: 20,
        calories: 250,
        proteinGrams: -5,
        carbsGrams: 1600,
        fatGrams: 600,
        updatedAtMs: 1
      })
    ).toEqual([
      "Váha musí byť medzi 25 a 400 kg.",
      "Kalórie musia byť medzi 400 a 10 000.",
      "Proteín musí byť medzi 0 a 1 000 g.",
      "Sacharidy musia byť medzi 0 a 1 500 g.",
      "Tuky musia byť medzi 0 a 500 g."
    ]);
  });

  it("accepts 1 to 12 working sets on TopSet and requires at least one completed set", () => {
    const baseSet = { weightKg: 100, reps: 8, rir: 2, estimated1RmKg: 126.67, completed: true };
    const makeSets = (count: number) => Array.from({ length: count }, () => ({ ...baseSet }));

    const singleSet: TopSet = {
      id: "2026-11-24__flat-bench-press",
      date: "2026-11-24",
      exerciseId: "flat-bench-press",
      ...baseSet,
      sets: makeSets(1),
      updatedAtMs: 1
    };
    const fourSets: TopSet = { ...singleSet, sets: makeSets(4) };
    const thirteenSets: TopSet = { ...singleSet, sets: makeSets(13) };
    const zeroCompleted: TopSet = {
      ...singleSet,
      sets: [{ ...baseSet, completed: false }, { ...baseSet, completed: false }]
    };

    expect(validateTopSet(singleSet)).toEqual([]);
    expect(validateTopSet(fourSets)).toEqual([]);
    expect(validateTopSet(thirteenSets)).toEqual(["Zadaj 1 až 12 pracovných sérií."]);
    expect(validateTopSet(zeroCompleted)).toEqual(["Odškrtni aspoň jednu dokončenú sériu."]);
  });

  it("validates WorkoutTemplate and default starter templates", () => {
    expect(DEFAULT_WORKOUT_TEMPLATES.length).toBeGreaterThanOrEqual(4);
    const knownIds = new Set(DEFAULT_EXERCISES.map((item) => item.id));
    for (const template of DEFAULT_WORKOUT_TEMPLATES) {
      expect(validateWorkoutTemplate(template)).toEqual([]);
      expect(template.exercises.every((slot) => knownIds.has(slot.exerciseId))).toBe(true);
    }

    const badTemplate: WorkoutTemplate = {
      id: "tpl-1",
      name: "   ",
      order: 0,
      exercises: [{ exerciseId: "flat-bench-press", targetSets: 15 }],
      updatedAtMs: 1
    };
    expect(validateWorkoutTemplate(badTemplate)).toEqual([
      "Názov šablóny nesmie byť prázdny.",
      "Počet cieľových sérií musí byť 1–12."
    ]);
  });

  it("accepts v3 CALIBRATION_PROFILE", () => {
    expect(CALIBRATION_PROFILE.schemaVersion).toBe(3);
    expect(validateTrackerProfile(CALIBRATION_PROFILE)).toEqual([]);
  });
});
