import { describe, expect, it } from "vitest";
import {
  classifyCalorieAdherence,
  classifyCalorieAdherenceTrend,
  classifyRelativeStrengthTrend,
  classifyStrengthTrend,
  classifyWaistTrend,
  classifyWeightTrend
} from "./trends";

describe("semantic trend classification", () => {
  it("treats strength changes by training meaning", () => {
    expect(classifyStrengthTrend(2.4)).toMatchObject({
      tone: "positive",
      className: "trend-positive",
      badge: "zlepšenie"
    });
    expect(classifyStrengthTrend(-0.4)).toMatchObject({
      tone: "negative",
      className: "trend-negative",
      badge: "pokles"
    });
    expect(classifyStrengthTrend(0)).toMatchObject({
      tone: "neutral",
      className: "trend-neutral",
      badge: "bez zmeny"
    });
  });

  it("classifies weight gain by lean-bulk target range instead of sign", () => {
    expect(classifyWeightTrend({
      weeklyChangePct: 0.25,
      targetGainMinPct: 0.2,
      targetGainMaxPct: 0.35
    })).toMatchObject({
      tone: "positive",
      className: "trend-positive",
      badge: "zlepšenie"
    });

    expect(classifyWeightTrend({
      weeklyChangePct: 0.7,
      targetGainMinPct: 0.2,
      targetGainMaxPct: 0.35
    })).toMatchObject({
      tone: "negative",
      className: "trend-negative",
      badge: "pokles"
    });

    expect(classifyWeightTrend({
      weeklyChangePct: -0.1,
      targetGainMinPct: 0.2,
      targetGainMaxPct: 0.35
    })).toMatchObject({
      tone: "negative",
      className: "trend-negative",
      badge: "pokles"
    });
  });

  it("keeps insufficient weight data neutral", () => {
    expect(classifyWeightTrend({
      weeklyChangePct: Number.NaN,
      targetGainMinPct: 0.2,
      targetGainMaxPct: 0.35
    })).toMatchObject({
      tone: "neutral",
      className: "trend-neutral",
      badge: "málo dát"
    });
  });

  it("marks waist increases as risky and decreases as good", () => {
    expect(classifyWaistTrend(0.6)).toMatchObject({
      tone: "negative",
      className: "trend-negative",
      badge: "pokles"
    });
    expect(classifyWaistTrend(-0.4)).toMatchObject({
      tone: "positive",
      className: "trend-positive",
      badge: "zlepšenie"
    });
  });

  it("marks calorie adherence by closeness to target", () => {
    expect(classifyCalorieAdherence(6)).toMatchObject({
      tone: "positive",
      className: "status-good",
      badge: "zlepšenie"
    });
    expect(classifyCalorieAdherence(12)).toMatchObject({
      tone: "negative",
      className: "status-danger",
      badge: "pokles"
    });
    expect(classifyCalorieAdherenceTrend(4, 8)).toMatchObject({
      tone: "positive",
      className: "trend-positive",
      badge: "zlepšenie"
    });
  });

  it("classifies relative strength semantically by nutrition phase with descriptive Slovak labels", () => {
    expect(classifyRelativeStrengthTrend(null, "cut")).toMatchObject({
      tone: "neutral",
      badge: "málo dát",
      label: "Zbierame dáta"
    });

    // In cut, maintaining relative strength (>= -1.0%) is positive
    expect(classifyRelativeStrengthTrend(1.4, "cut")).toMatchObject({
      tone: "positive",
      className: "status-good",
      label: "Rast relat. sily"
    });
    expect(classifyRelativeStrengthTrend(-0.5, "cut")).toMatchObject({
      tone: "positive",
      className: "status-good",
      label: "Sila udržaná"
    });
    expect(classifyRelativeStrengthTrend(-2.0, "cut")).toMatchObject({
      tone: "warning",
      className: "status-warning",
      label: "Mierny výkyv"
    });
    expect(classifyRelativeStrengthTrend(-3.6, "cut")).toMatchObject({
      tone: "negative",
      className: "status-danger",
      label: "Pokles sily"
    });

    // In lean_bulk, progression >= +0.5% is positive, slight fluctuation is neutral, drop is warning/negative
    expect(classifyRelativeStrengthTrend(1.1, "lean_bulk")).toMatchObject({
      tone: "positive",
      className: "status-good",
      label: "Progres"
    });
    expect(classifyRelativeStrengthTrend(-0.4, "lean_bulk")).toMatchObject({
      tone: "neutral",
      label: "Stabilná"
    });
    expect(classifyRelativeStrengthTrend(-2.2, "lean_bulk")).toMatchObject({
      tone: "warning",
      className: "status-warning"
    });
  });
});
