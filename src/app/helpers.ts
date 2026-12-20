import { subDays } from "date-fns";
import {
  calculateMacros,
  compareTargetPeriodsAsc,
  compareTargetPeriodsDesc,
  resolveDayType,
  sortTargetPeriodsAsc,
  sortTargetPeriodsDesc
} from "../domain/macros";

export {
  compareTargetPeriodsAsc,
  compareTargetPeriodsDesc,
  sortTargetPeriodsAsc,
  sortTargetPeriodsDesc
};
import type {
  DayType,
  LocalDate,
  MacroTargets,
  TargetPeriod
} from "../domain/types";
import type { TrackerSnapshot } from "../data/trackerData";
import { fromLocalDate, toLocalDate } from "../domain/date";
import type { Screen } from "./appTypes";

export const MODE_KEY = "lean-bulk-tracker-mode";

export const EMPTY_SNAPSHOT: TrackerSnapshot = {
  profile: null,
  dailyEntries: [],
  exercises: [],
  trainingDays: [],
  workoutTemplates: [],
  topSets: [],
  targets: [],
  recommendations: []
};

export const nav: Array<[Screen, string]> = [
  ["today", "Dnes"],
  ["training", "Tréning"],
  ["progress", "Progres"],
  ["profile", "Profil"]
];

export const reasonLabels: Record<string, string> = {
  FAST_WEIGHT_GAIN: "Hmotnosť rastie príliš rýchlo",
  WAIST_GROWTH: "Pás rastie",
  FAST_WEIGHT_LOSS: "Hmotnosť klesá",
  PERFORMANCE_DECLINE: "Výkon klesá",
  STABLE_WEIGHT: "Hmotnosť je stabilná",
  STABLE_WAIST: "Pás je stabilný",
  PERFORMANCE_OK: "Výkon je stabilný",
  KEEP_MONITORING: "Pokračuj bez zmeny",
  MONITOR_NEXT_BLOCK: "Pokračuj bez zmeny",
  BELOW_TARGET_GAIN: "Prírastok hmotnosti je pod cieľovým pásmom",
  ON_TARGET: "Tempo je v cieľovom pásme",
  MONITOR_UPPER_RANGE: "Prírastok je nad cieľom, zatiaľ bez nutnosti zmeny",
  LOW_CALORIE_ADHERENCE: "Kalorický príjem zatiaľ nie je dostatočne stabilný",
  RECENT_TARGET_CHANGE: "Od poslednej zmeny cieľa ešte neprešlo dosť času",
  RECENT_WATER_WEIGHT_EVENT: "Nedávna zmena vody alebo sacharidov môže skresliť váhu",
  MORE_DATA_NEEDED: "Na odporúčanie treba doplniť dáta"
};

export const numberOrUndefined = (value: FormDataEntryValue | null) => {
  if (value === null || String(value).trim() === "") return undefined;
  const parsed = Number(String(value).replace(",", "."));
  return Number.isFinite(parsed) ? parsed : Number.NaN;
};

export const requiredNumber = (value: FormDataEntryValue | null) =>
  numberOrUndefined(value) ?? Number.NaN;

export const average = (values: Array<number | undefined>) => {
  const valid = values.filter((value): value is number => Number.isFinite(value));
  return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null;
};

export const fmt = (value: number | null, suffix = "") =>
  value === null || !Number.isFinite(value)
    ? "—"
    : `${value.toFixed(1).replace(".", ",")}${suffix}`;

export const trend = (values: Array<number | undefined>, suffix: string) => {
  const valid = values.filter((value): value is number => Number.isFinite(value));
  if (valid.length < 2) return "zbieraj merania";
  const change = valid.at(-1)! - valid[0];
  const sign = change < 0 ? "−" : "+";
  return `trend ${sign}${Math.abs(change).toFixed(1).replace(".", ",")} ${suffix}`;
};

export function dailyTargetForDate(
  snapshot: TrackerSnapshot,
  date: LocalDate
): MacroTargets {
  const period = sortTargetPeriodsDesc(
    snapshot.targets.filter((item) => item.effectiveDate <= date)
  )[0];
  if (period?.daily) return period.daily;
  if (snapshot.profile?.dailyTargets) return snapshot.profile.dailyTargets;
  return calculateMacros(2100, 190, 45);
}

export function targetsForDate(
  targets: TargetPeriod[],
  date: LocalDate,
  dayType: DayType
): MacroTargets {
  const period = sortTargetPeriodsDesc(
    targets.filter((item) => item.effectiveDate <= date)
  )[0];
  return (
    period?.daily ??
    period?.[dayType] ??
    calculateMacros(dayType === "training" ? 2900 : 2700, 180, 50)
  );
}

export function recentDates(end: LocalDate, count: number) {
  return Array.from({ length: count }, (_, index) =>
    toLocalDate(subDays(fromLocalDate(end), index))
  );
}

export function currentTargetPeriod(targets: TargetPeriod[], today: LocalDate) {
  return sortTargetPeriodsDesc(
    targets.filter((period) => period.effectiveDate <= today)
  )[0];
}

export function targetForEntry(
  snapshot: TrackerSnapshot,
  date: LocalDate,
  dayTypeOverride?: DayType
) {
  if (snapshot.profile?.dailyTargets) {
    return dailyTargetForDate(snapshot, date);
  }
  return targetsForDate(
    snapshot.targets,
    date,
    resolveDayType(date, snapshot.trainingDays, dayTypeOverride)
  );
}
