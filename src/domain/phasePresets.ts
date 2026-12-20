import type {
  DailyEntry,
  NutritionPhase,
  PhasePresetId,
  TrackerProfile
} from "./types";

export interface PhasePresetSpec {
  id: PhasePresetId;
  phase: NutritionPhase;
  label: string;
  shortLabel: string;
  rateRangePctPerWeek: [number, number];
  proteinFfmRangeGPerKg?: [number, number];
  proteinBwRangeGPerKg: [number, number];
  fatEnergyPctRange: [number, number];
  minimumFatGPerKg: number;
  initialTdeeDeltaPct: number;
  citations: string;
}

export const PHASE_PRESETS: Record<PhasePresetId, PhasePresetSpec> = {
  cut_early: {
    id: "cut_early",
    phase: "cut",
    label: "Cut · Začiatok diéty / vyšší tuk",
    shortLabel: "Začiatok cutu",
    rateRangePctPerWeek: [-0.9, -0.5],
    proteinFfmRangeGPerKg: [2.3, 3.1],
    proteinBwRangeGPerKg: [1.8, 2.4],
    fatEnergyPctRange: [0.15, 0.3],
    minimumFatGPerKg: 0.5,
    initialTdeeDeltaPct: -18,
    citations: "Garthe et al. (2011), Helms et al. (2014), ISSN"
  },
  cut_lean: {
    id: "cut_lean",
    phase: "cut",
    label: "Cut · Pomerne nízky tuk (ochrana svalov)",
    shortLabel: "Pomerne nízky tuk",
    rateRangePctPerWeek: [-0.7, -0.4],
    proteinFfmRangeGPerKg: [2.3, 3.1],
    proteinBwRangeGPerKg: [2.0, 2.5],
    fatEnergyPctRange: [0.15, 0.3],
    minimumFatGPerKg: 0.5,
    initialTdeeDeltaPct: -16,
    citations: "Helms et al. (2014), Hector & Phillips (2018)"
  },
  cut_stage: {
    id: "cut_stage",
    phase: "cut",
    label: "Cut · Veľmi nízky tuk / záver",
    shortLabel: "Veľmi nízky tuk",
    rateRangePctPerWeek: [-0.5, -0.25],
    proteinFfmRangeGPerKg: [2.4, 3.1],
    proteinBwRangeGPerKg: [2.1, 2.6],
    fatEnergyPctRange: [0.15, 0.25],
    minimumFatGPerKg: 0.5,
    initialTdeeDeltaPct: -12,
    citations: "Helms et al. (2014), IOC REDs (2023)"
  },
  bulk_advanced: {
    id: "bulk_advanced",
    phase: "lean_bulk",
    label: "Lean Bulk · Pokročilý (> 4 roky, minimum tuku)",
    shortLabel: "Pokročilý",
    rateRangePctPerWeek: [0.1, 0.2],
    proteinBwRangeGPerKg: [1.6, 2.2],
    fatEnergyPctRange: [0.2, 0.3],
    minimumFatGPerKg: 0.6,
    initialTdeeDeltaPct: 5,
    citations: "Helms et al. (2023), Iraki et al. (2019)"
  },
  bulk_intermediate: {
    id: "bulk_intermediate",
    phase: "lean_bulk",
    label: "Lean Bulk · Stredne pokročilý (2–4 roky)",
    shortLabel: "Stredne pokročilý",
    rateRangePctPerWeek: [0.15, 0.3],
    proteinBwRangeGPerKg: [1.6, 2.2],
    fatEnergyPctRange: [0.2, 0.3],
    minimumFatGPerKg: 0.6,
    initialTdeeDeltaPct: 7.5,
    citations: "Iraki et al. (2019), Morton et al. (2018)"
  },
  bulk_novice: {
    id: "bulk_novice",
    phase: "lean_bulk",
    label: "Lean Bulk · Mierne pokročilý (< 2 roky)",
    shortLabel: "Mierne pokročilý",
    rateRangePctPerWeek: [0.25, 0.45],
    proteinBwRangeGPerKg: [1.6, 2.2],
    fatEnergyPctRange: [0.2, 0.35],
    minimumFatGPerKg: 0.6,
    initialTdeeDeltaPct: 10,
    citations: "Iraki et al. (2019), Slater et al. (2019)"
  },
  maintenance: {
    id: "maintenance",
    phase: "maintenance",
    label: "Maintenance · Prechod a stabilizácia",
    shortLabel: "Stabilizácia",
    rateRangePctPerWeek: [-0.15, 0.15],
    proteinBwRangeGPerKg: [1.6, 2.2],
    fatEnergyPctRange: [0.2, 0.3],
    minimumFatGPerKg: 0.6,
    initialTdeeDeltaPct: 0,
    citations: "Stabilizácia glykogénu a TDEE"
  }
};

export function presetsForPhase(phase: NutritionPhase): PhasePresetSpec[] {
  return Object.values(PHASE_PRESETS).filter((preset) => preset.phase === phase);
}

export function defaultPresetForPhase(phase: NutritionPhase): PhasePresetId {
  if (phase === "cut") return "cut_lean";
  if (phase === "lean_bulk") return "bulk_advanced";
  return "maintenance";
}

export function resolveTargetRateRange(
  profile: Pick<TrackerProfile, "preset" | "customTargetMinPct" | "customTargetMaxPct">
): [number, number] {
  const preset = PHASE_PRESETS[profile.preset] ?? PHASE_PRESETS.cut_lean;
  const min = profile.customTargetMinPct;
  const max = profile.customTargetMaxPct;
  if (
    min !== undefined &&
    max !== undefined &&
    Number.isFinite(min) &&
    Number.isFinite(max) &&
    min >= -2 &&
    max <= 2 &&
    min < max
  ) {
    return [min, max];
  }
  return preset.rateRangePctPerWeek;
}

export function hasCustomTargetRateOverride(
  profile: Pick<TrackerProfile, "preset" | "customTargetMinPct" | "customTargetMaxPct">
): boolean {
  const preset = PHASE_PRESETS[profile.preset] ?? PHASE_PRESETS.cut_lean;
  const resolved = resolveTargetRateRange(profile);
  return (
    resolved[0] !== preset.rateRangePctPerWeek[0] ||
    resolved[1] !== preset.rateRangePctPerWeek[1]
  );
}

export function formatSignedRateBoundSk(value: number): string {
  const sign = value < 0 ? "−" : value > 0 ? "+" : "";
  return `${sign}${Math.abs(value).toLocaleString("sk-SK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

export function formatRateRangeSk(range: [number, number]): string {
  return `${formatSignedRateBoundSk(range[0])} až ${formatSignedRateBoundSk(range[1])} % / týž.`;
}

export interface RecommendedMacroRanges {
  proteinMinG: number;
  proteinMaxG: number;
  fatMinG: number;
  fatMaxG: number;
  proteinBasisLabel: string;
  fatBasisLabel: string;
}

export function recommendedMacroRanges(
  profile: Pick<TrackerProfile, "phase" | "preset" | "bodyFatPercent">,
  weightKg: number,
  calories: number
): RecommendedMacroRanges {
  const preset = PHASE_PRESETS[profile.preset] ?? PHASE_PRESETS[defaultPresetForPhase(profile.phase)];
  const safeWeight = Number.isFinite(weightKg) && weightKg > 0 ? weightKg : 80;
  const safeCalories = Number.isFinite(calories) && calories > 0 ? calories : 2200;
  const bf = profile.bodyFatPercent;
  const useFfm =
    preset.proteinFfmRangeGPerKg !== undefined &&
    bf !== undefined &&
    Number.isFinite(bf) &&
    bf >= 3 &&
    bf <= 55;

  const basisMass = useFfm ? safeWeight * (1 - bf / 100) : safeWeight;
  const [pLow, pHigh] = useFfm ? preset.proteinFfmRangeGPerKg! : preset.proteinBwRangeGPerKg;
  const proteinMinG = Math.round(basisMass * pLow);
  const proteinMaxG = Math.round(basisMass * pHigh);

  const [fatPctLow, fatPctHigh] = preset.fatEnergyPctRange;
  const fatFloorG = Math.round(safeWeight * preset.minimumFatGPerKg);
  const fatFromPctLow = Math.round((safeCalories * fatPctLow) / 9);
  const fatFromPctHigh = Math.round((safeCalories * fatPctHigh) / 9);
  const fatMinG = Math.max(fatFloorG, fatFromPctLow);
  const fatMaxG = Math.max(fatMinG, fatFromPctHigh);

  const fmtSk = (n: number) => n.toFixed(1).replace(".", ",");
  const proteinBasisLabel = useFfm
    ? `${fmtSk(pLow)}–${fmtSk(pHigh)} g/kg FFM`
    : `${fmtSk(pLow)}–${fmtSk(pHigh)} g/kg váhy`;
  const fatBasisLabel = `${Math.round(fatPctLow * 100)}–${Math.round(fatPctHigh * 100)} % kcal`;

  return {
    proteinMinG,
    proteinMaxG,
    fatMinG,
    fatMaxG,
    proteinBasisLabel,
    fatBasisLabel
  };
}

export function resolveDailyEntryCalories(
  entry: Pick<DailyEntry, "calories" | "proteinGrams" | "carbsGrams" | "fatGrams">
): number | undefined {
  if (entry.calories !== undefined && Number.isFinite(entry.calories)) {
    return entry.calories;
  }
  if (
    entry.proteinGrams !== undefined &&
    entry.carbsGrams !== undefined &&
    entry.fatGrams !== undefined &&
    Number.isFinite(entry.proteinGrams) &&
    Number.isFinite(entry.carbsGrams) &&
    Number.isFinite(entry.fatGrams)
  ) {
    return Math.round(
      entry.proteinGrams * 4 + entry.carbsGrams * 4 + entry.fatGrams * 9
    );
  }
  return undefined;
}
