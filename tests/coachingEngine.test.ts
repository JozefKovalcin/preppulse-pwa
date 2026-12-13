import { describe, expect, it } from "vitest";
import { CALIBRATION_PROFILE } from "../src/domain/defaults";
import {
  evaluatePhaseCoach,
  recalculateTargetMacros
} from "../src/domain/coachingEngine";
import type { DailyEntry, LocalDate, TrackerProfile } from "../src/domain/types";

const PREPPILOT_ENTRIES: DailyEntry[] = [
  { date: "2026-10-26", calories: 2310, proteinGrams: 174, carbsGrams: 268, fatGrams: 60.5, updatedAtMs: 1 },
  { date: "2026-10-27", weightKg: 87.6, calories: 2450, proteinGrams: 197, carbsGrams: 280, fatGrams: 58.5, updatedAtMs: 1 },
  { date: "2026-10-28", weightKg: 87.2, calories: 2532, proteinGrams: 192, carbsGrams: 319, fatGrams: 50, updatedAtMs: 1 },
  { date: "2026-10-29", weightKg: 86.9, calories: 2456, proteinGrams: 188, carbsGrams: 279, fatGrams: 60.8, updatedAtMs: 1 },
  { date: "2026-10-30", weightKg: 87.2, calories: 2425, proteinGrams: 187, carbsGrams: 316, fatGrams: 43, updatedAtMs: 1 },
  { date: "2026-10-31", weightKg: 86.7, calories: 2440, proteinGrams: 207, carbsGrams: 256, fatGrams: 64.1, updatedAtMs: 1 },
  { date: "2026-11-01", weightKg: 86.6, calories: 2461, proteinGrams: 177, carbsGrams: 274, fatGrams: 71.2, updatedAtMs: 1 },
  { date: "2026-11-02", weightKg: 86.6, calories: 2444, proteinGrams: 178, carbsGrams: 296, fatGrams: 59.9, updatedAtMs: 1 },
  { date: "2026-11-04", weightKg: 86.2, calories: 2385, proteinGrams: 203, carbsGrams: 259, fatGrams: 31, updatedAtMs: 1 },
  { date: "2026-11-05", weightKg: 85.7, calories: 2396, proteinGrams: 189, carbsGrams: 288, fatGrams: 51.9, updatedAtMs: 1 },
  { date: "2026-11-06", calories: 2404, proteinGrams: 186, carbsGrams: 287, fatGrams: 52.8, updatedAtMs: 1 },
  { date: "2026-11-07", weightKg: 85.9, calories: 2402, proteinGrams: 173, carbsGrams: 259, fatGrams: 71.4, updatedAtMs: 1 },
  { date: "2026-11-08", weightKg: 85.7, calories: 2365, proteinGrams: 212, carbsGrams: 312, fatGrams: 24, updatedAtMs: 1 },
  { date: "2026-11-09", weightKg: 85.5, calories: 2495, proteinGrams: 180, carbsGrams: 321, fatGrams: 24.8, updatedAtMs: 1 },
  { date: "2026-11-10", weightKg: 85.5, calories: 2409, proteinGrams: 175, carbsGrams: 271, fatGrams: 70, updatedAtMs: 1 },
  { date: "2026-11-11", weightKg: 85.8, calories: 2297, proteinGrams: 177, carbsGrams: 280, fatGrams: 48.7, updatedAtMs: 1 },
  { date: "2026-11-12", weightKg: 85.3, calories: 2376, proteinGrams: 172, carbsGrams: 299, fatGrams: 53.6, updatedAtMs: 1 },
  { date: "2026-11-13", weightKg: 85.8, calories: 1940, proteinGrams: 189, carbsGrams: 245, fatGrams: 20.5, updatedAtMs: 1 },
  { date: "2026-11-14", weightKg: 85.5, calories: 2292, proteinGrams: 198, carbsGrams: 247, fatGrams: 52.3, updatedAtMs: 1 },
  { date: "2026-11-15", weightKg: 85.3, calories: 2191, proteinGrams: 194, carbsGrams: 246, fatGrams: 44.8, updatedAtMs: 1 },
  { date: "2026-11-16", weightKg: 84.5, calories: 2213, proteinGrams: 175, carbsGrams: 276, fatGrams: 41.7, updatedAtMs: 1 },
  { date: "2026-11-17", weightKg: 85.4, calories: 2184, proteinGrams: 175, carbsGrams: 269, fatGrams: 44.3, updatedAtMs: 1 },
  { date: "2026-11-18", weightKg: 84.5, calories: 2129, proteinGrams: 186, carbsGrams: 309, fatGrams: 12.1, updatedAtMs: 1 },
  { date: "2026-11-19", weightKg: 84.6, calories: 2090, proteinGrams: 189, carbsGrams: 276, fatGrams: 20.8, updatedAtMs: 1 },
  { date: "2026-11-20", weightKg: 85.1, calories: 2096, proteinGrams: 171, carbsGrams: 312, fatGrams: 18.8, updatedAtMs: 1 },
  { date: "2026-11-21", weightKg: 84.6, calories: 2064, proteinGrams: 196, carbsGrams: 264, fatGrams: 18.8, updatedAtMs: 1 },
  { date: "2026-11-22", weightKg: 84.7, calories: 1931, proteinGrams: 194, carbsGrams: 217, fatGrams: 31.2, updatedAtMs: 1 },
  { date: "2026-11-23", weightKg: 84.5, calories: 2025, proteinGrams: 176, carbsGrams: 233, fatGrams: 50.6, updatedAtMs: 1 },
  { date: "2026-11-24", weightKg: 84.5, calories: 2090, proteinGrams: 210, carbsGrams: 249, fatGrams: 25.2, updatedAtMs: 1 }
];

function buildLinearSeries(params: {
  endDate?: LocalDate;
  days?: number;
  startWeight: number;
  weeklyPctChange: number;
  kcal: number;
}): DailyEntry[] {
  const days = params.days ?? 14;
  const startDay = new Date("2026-11-01T12:00:00Z");
  const dailyFactor = (params.weeklyPctChange / 100) / 7;
  return Array.from({ length: days }, (_, idx) => {
    const d = new Date(startDay.getTime() + idx * 86_400_000);
    const iso = d.toISOString().slice(0, 10) as LocalDate;
    return {
      date: iso,
      weightKg: Number((params.startWeight * (1 + dailyFactor * idx)).toFixed(3)),
      calories: params.kcal,
      proteinGrams: 185,
      carbsGrams: 220,
      fatGrams: 50,
      updatedAtMs: idx + 1
    };
  });
}

function makeProfile(overrides: Partial<TrackerProfile> = {}): TrackerProfile {
  return {
    ...CALIBRATION_PROFILE,
    startDate: "2026-10-01",
    phaseStartedAtDate: "2026-10-01",
    phase: "cut",
    preset: "cut_lean",
    dailyTargets: {
      calories: 2100,
      proteinGrams: 190,
      carbsGrams: 234,
      fatGrams: 45
    },
    ...overrides
  };
}

describe("evaluatePhaseCoach", () => {
  it("matches PrepPilot 14d regression, 7v7, and 21d rates on the 30-day dataset", () => {
    const profile = makeProfile({
      preset: "cut_early",
      dailyTargets: { calories: 2150, proteinGrams: 190, carbsGrams: 246, fatGrams: 45 }
    });
    const evalResult = evaluatePhaseCoach({
      profile,
      entries: PREPPILOT_ENTRIES,
      targets: [],
      today: "2026-11-24"
    });

    expect(evalResult.primaryRatePctPerWeek).toBeCloseTo(-0.78, 2);
    expect(evalResult.shortRatePctPerWeek).toBeCloseTo(-0.85, 2);
    expect(evalResult.longRatePctPerWeek).toBeCloseTo(-0.65, 2);
    expect(evalResult.avgWeight7Kg).toBeCloseTo(84.64, 2);
    expect(Math.round(evalResult.avgKcal7!)).toBe(2061);
    expect(Math.round(evalResult.avgKcal14!)).toBe(2137);
    expect(evalResult.action).toBe("hold");
    expect(evalResult.tone).toBe("green");
    expect(evalResult.statusLabel).toBe("TEMPO V CIELI");
    expect(evalResult.adaptiveTdee).not.toBeNull();
  });

  it("enforces RED-S, stale data, water fluctuation, and missing data guards in priority order", () => {
    const entries = buildLinearSeries({ startWeight: 85, weeklyPctChange: -0.6, kcal: 2100 });
    const red = evaluatePhaseCoach({
      profile: makeProfile({ redWarningSigns: true }),
      entries,
      targets: [],
      today: "2026-11-14"
    });
    expect(red.tone).toBe("red");
    expect(red.statusLabel).toBe("BEZPEČNOSTNÁ PAUZA");
    expect(red.action).toBe("hold");

    const stale = evaluatePhaseCoach({
      profile: makeProfile(),
      entries,
      targets: [],
      today: "2026-11-25"
    });
    expect(stale.statusLabel).toBe("STARŠIE ÚDAJE");
    expect(stale.action).toBe("insufficient");

    const water = evaluatePhaseCoach({
      profile: makeProfile({ waterFluctuation: true }),
      entries,
      targets: [],
      today: "2026-11-14"
    });
    expect(water.statusLabel).toBe("NARUŠENÝ TREND");
    expect(water.action).toBe("hold");

    const sparse = evaluatePhaseCoach({
      profile: makeProfile(),
      entries: entries.slice(0, 6),
      targets: [],
      today: "2026-11-06"
    });
    expect(sparse.statusLabel).toBe("NEDOSTATOK DÁT");
    expect(sparse.action).toBe("insufficient");
  });

  it("holds on >10% target adherence deviation during a stall, but overrides for fast weight loss safety", () => {
    const profile = makeProfile({
      dailyTargets: { calories: 2100, proteinGrams: 190, carbsGrams: 234, fatGrams: 45 }
    });
    const stalledOffTarget = buildLinearSeries({
      startWeight: 85,
      weeklyPctChange: -0.05,
      kcal: 2380
    });
    const holdEval = evaluatePhaseCoach({
      profile,
      entries: stalledOffTarget,
      targets: [],
      today: "2026-11-14"
    });
    expect(holdEval.action).toBe("hold");
    expect(holdEval.statusLabel).toBe("NEDODRŽANÝ CIEĽ");

    const fastLossOffTarget = buildLinearSeries({
      startWeight: 85,
      weeklyPctChange: -1.25,
      kcal: 2380
    });
    const safetyEval = evaluatePhaseCoach({
      profile,
      entries: fastLossOffTarget,
      targets: [],
      today: "2026-11-14"
    });
    expect(safetyEval.action).toBe("increase");
    expect(safetyEval.calorieDelta).toBe(150);
    expect(safetyEval.suggestedTargets?.calories).toBe(2530);
  });

  it("gates slow-cut reductions behind good recovery, no strength drop, and calorie floor", () => {
    const slowEntries = buildLinearSeries({
      startWeight: 85,
      weeklyPctChange: -0.02,
      kcal: 2100
    });
    const needsRecovery = evaluatePhaseCoach({
      profile: makeProfile(),
      entries: slowEntries,
      targets: [],
      today: "2026-11-14"
    });
    expect(needsRecovery.action).toBe("hold");
    expect(needsRecovery.statusLabel).toBe("KONTROLA REGENERÁCIE");

    const strengthDropping = evaluatePhaseCoach({
      profile: makeProfile({ weeklyRecovery: "good", weeklyRecoveryDate: "2026-11-14" }),
      entries: slowEntries,
      targets: [],
      repeatedStrengthDecline: true,
      today: "2026-11-14"
    });
    expect(strengthDropping.action).toBe("hold");
    expect(strengthDropping.statusLabel).toBe("POKLES SILY");

    const approvedCut = evaluatePhaseCoach({
      profile: makeProfile({ weeklyRecovery: "good", weeklyRecoveryDate: "2026-11-14" }),
      entries: slowEntries,
      targets: [],
      today: "2026-11-14"
    });
    expect(approvedCut.action).toBe("decrease");
    expect(approvedCut.calorieDelta).toBe(-150);
    expect(approvedCut.suggestedTargets?.calories).toBe(1950);

    const floorBlocked = evaluatePhaseCoach({
      profile: makeProfile({
        weeklyRecovery: "good",
        weeklyRecoveryDate: "2026-11-14",
        calorieFloorKcal: 2000
      }),
      entries: slowEntries,
      targets: [],
      today: "2026-11-14"
    });
    expect(floorBlocked.action).toBe("hold");
    expect(floorBlocked.statusLabel).toBe("STOP HRANICA");
  });

  it("adds extra +50 kcal when losing too fast in cut with worse recovery or repeated strength decline", () => {
    const fastLoss = buildLinearSeries({
      startWeight: 85,
      weeklyPctChange: -1.15,
      kcal: 2100
    });
    const res = evaluatePhaseCoach({
      profile: makeProfile({ weeklyRecovery: "worse", weeklyRecoveryDate: "2026-11-14" }),
      entries: fastLoss,
      targets: [],
      today: "2026-11-14"
    });
    expect(res.action).toBe("increase");
    expect(res.calorieDelta).toBe(200);
    expect(res.suggestedTargets?.calories).toBe(2300);
  });

  it("guides lean_bulk to prevent excess fat gain and rescue stalls/weight loss", () => {
    const bulkProfile = makeProfile({
      phase: "lean_bulk",
      preset: "bulk_advanced",
      dailyTargets: { calories: 2800, proteinGrams: 170, carbsGrams: 372, fatGrams: 70 }
    });

    const tooFastBulk = buildLinearSeries({
      startWeight: 82,
      weeklyPctChange: 0.62,
      kcal: 2800
    });
    const cutSurplus = evaluatePhaseCoach({
      profile: bulkProfile,
      entries: tooFastBulk,
      targets: [],
      today: "2026-11-14"
    });
    expect(cutSurplus.action).toBe("decrease");
    expect(cutSurplus.calorieDelta).toBe(-150);
    expect(cutSurplus.suggestedTargets?.calories).toBe(2650);

    const losingInBulk = buildLinearSeries({
      startWeight: 82,
      weeklyPctChange: -0.18,
      kcal: 2800
    });
    const addSurplus = evaluatePhaseCoach({
      profile: bulkProfile,
      entries: losingInBulk,
      targets: [],
      today: "2026-11-14"
    });
    expect(addSurplus.action).toBe("increase");
    expect(addSurplus.calorieDelta).toBe(150);
    expect(addSurplus.suggestedTargets?.calories).toBe(2950);
  });

  it("respects 7-day reject cooldown when user chose Ponechať aktuálny", () => {
    const slowEntries = buildLinearSeries({
      startWeight: 85,
      weeklyPctChange: -0.02,
      kcal: 2100
    });
    const snoozed = evaluatePhaseCoach({
      profile: makeProfile({ weeklyRecovery: "good", weeklyRecoveryDate: "2026-11-14" }),
      entries: slowEntries,
      targets: [],
      rejectedDecisionDates: ["2026-11-11"],
      today: "2026-11-14"
    });
    expect(snoozed.action).toBe("hold");
    expect(snoozed.statusLabel).toBe("NEDÁVNO PONECHANÉ");
  });

  it("holds with STOP HRANICA when macro-squeeze absoluteFloor prevents reducing calories below activeDailyTargets", () => {
    // At 85 kg: minFat = round(85 * 0.5) = 43g (387 kcal), minCarbs = 50g (200 kcal).
    // With 235g protein (940 kcal), absoluteFloor = 940 + 387 + 200 = 1527 -> 1530 kcal > 1500 kcal,
    // while calorieFloorKcal = 1400 and step = 100 (candidateCalories = 1400 >= calorieFloorKcal).
    const macroSqueezedCutEntries = buildLinearSeries({
      startWeight: 85,
      weeklyPctChange: -0.2,
      kcal: 1500
    });
    const squeezedCut = evaluatePhaseCoach({
      profile: makeProfile({
        calorieFloorKcal: 1400,
        weeklyRecovery: "good",
        weeklyRecoveryDate: "2026-11-14",
        dailyTargets: {
          calories: 1500,
          proteinGrams: 235,
          carbsGrams: 50,
          fatGrams: 45
        }
      }),
      entries: macroSqueezedCutEntries,
      targets: [],
      today: "2026-11-14"
    });
    expect(squeezedCut.action).toBe("hold");
    expect(squeezedCut.statusLabel).toBe("STOP HRANICA");
    expect(squeezedCut.calorieDelta).toBe(0);
    expect(squeezedCut.suggestedTargets).toBeUndefined();

    // Also verify calorieFloorKcal = 1400 with 1500 kcal target on stalled cut (-150 step)
    const floorSqueezedCut = evaluatePhaseCoach({
      profile: makeProfile({
        calorieFloorKcal: 1400,
        weeklyRecovery: "good",
        weeklyRecoveryDate: "2026-11-14",
        dailyTargets: {
          calories: 1500,
          proteinGrams: 190,
          carbsGrams: 90,
          fatGrams: 45
        }
      }),
      entries: buildLinearSeries({
        startWeight: 85,
        weeklyPctChange: -0.02,
        kcal: 1500
      }),
      targets: [],
      today: "2026-11-14"
    });
    expect(floorSqueezedCut.action).toBe("hold");
    expect(floorSqueezedCut.statusLabel).toBe("STOP HRANICA");
    expect(floorSqueezedCut.calorieDelta).toBe(0);
    expect(floorSqueezedCut.suggestedTargets).toBeUndefined();

    // Also verify lean_bulk and partial clamp delta accuracy (1560 -> 1530 = -30 kcal)
    const squeezedBulk = evaluatePhaseCoach({
      profile: makeProfile({
        phase: "lean_bulk",
        preset: "bulk_advanced",
        calorieFloorKcal: 1400,
        dailyTargets: {
          calories: 1500,
          proteinGrams: 235,
          carbsGrams: 50,
          fatGrams: 45
        }
      }),
      entries: buildLinearSeries({
        startWeight: 85,
        weeklyPctChange: 0.65,
        kcal: 1500
      }),
      targets: [],
      today: "2026-11-14"
    });
    expect(squeezedBulk.action).toBe("hold");
    expect(squeezedBulk.statusLabel).toBe("STOP HRANICA");
    expect(squeezedBulk.suggestedTargets).toBeUndefined();

    const partiallyClampedBulk = evaluatePhaseCoach({
      profile: makeProfile({
        phase: "lean_bulk",
        preset: "bulk_advanced",
        calorieFloorKcal: 1400,
        dailyTargets: {
          calories: 1560,
          proteinGrams: 235,
          carbsGrams: 55,
          fatGrams: 45
        }
      }),
      entries: buildLinearSeries({
        startWeight: 85,
        weeklyPctChange: 0.65,
        kcal: 1560
      }),
      targets: [],
      today: "2026-11-14"
    });
    expect(partiallyClampedBulk.action).toBe("decrease");
    expect(partiallyClampedBulk.suggestedTargets?.calories).toBe(1530);
    expect(partiallyClampedBulk.calorieDelta).toBe(-30);
  });
});

describe("recalculateTargetMacros", () => {
  it("keeps protein fixed, lowers fat toward 0.5 g/kg when carbs would fall below 50 g, and clamps safe floor", () => {
    const squeezed = recalculateTargetMacros(
      { calories: 1650, proteinGrams: 190, carbsGrams: 110, fatGrams: 50 },
      1450,
      80,
      1400
    );
    expect(squeezed.proteinGrams).toBe(190);
    expect(squeezed.fatGrams).toBeGreaterThanOrEqual(40);
    expect(squeezed.carbsGrams).toBeGreaterThanOrEqual(50);
    expect(squeezed.calories).toBeGreaterThanOrEqual(1400);
  });
});
