import { addDays, subDays } from "date-fns";
import { formatDisplayDate, fromLocalDate, toLocalDate } from "./date";
import type {
  DailyEntry,
  LocalDate,
  NutritionPhase,
  TopSet,
  WorkingSet
} from "./types";

export interface ExercisePerformance {
  exerciseId: string;
  current: TopSet;
  previous: TopSet;
  percentChange: number;
  isPr: boolean;
  reliability: "normal" | "low";
}

export interface PerformanceSummary {
  overallPercent: number | null;
  comparableExercises: number;
  items: ExercisePerformance[];
  repeatedDeclineExerciseIds: string[];
}

export type ExercisePhaseStatus =
  | "progressed"
  | "maintained"
  | "minor_dip"
  | "declining"
  | "no_data";

export interface ExercisePhaseEvaluation {
  exerciseId: string;
  current?: TopSet;
  previous?: TopSet;
  phaseBaseline?: TopSet;
  deltaPrevPct: number | null;
  deltaBaselinePct: number | null;
  relativeStrengthDeltaPct: number | null;
  status: ExercisePhaseStatus;
  tone: "positive" | "neutral" | "warning" | "negative";
  badgeLabel: string;
  detailText: string;
  suggestionText: string;
}

export interface PhasePerformanceSummary {
  overallPercent: number | null;
  relativeStrengthPercent: number | null;
  comparableExercises: number;
  items: ExercisePhaseEvaluation[];
  repeatedDeclineExerciseIds: string[];
}

export function calculateE1Rm(weightKg: number, reps: number): number {
  return weightKg * (1 + reps / 30);
}

export function completedWorkingSets(set: TopSet): WorkingSet[] {
  if (set.sets && set.sets.length > 0) {
    return set.sets.filter((item) => item.completed !== false);
  }
  return [
    {
      weightKg: set.weightKg,
      reps: set.reps,
      rir: set.rir,
      estimated1RmKg: set.estimated1RmKg,
      completed: true
    }
  ];
}

export function bestCompletedSet(sets: WorkingSet[]): WorkingSet | null {
  const completed = sets.filter((item) => item.completed !== false);
  if (completed.length === 0) return null;
  return completed.reduce((best, candidate) =>
    candidate.estimated1RmKg > best.estimated1RmKg ? candidate : best
  );
}

export function workoutE1Rm(set: TopSet): number {
  const best = bestCompletedSet(completedWorkingSets(set));
  return best ? best.estimated1RmKg : set.estimated1RmKg;
}

function workoutRir(set: TopSet): number {
  const best = bestCompletedSet(completedWorkingSets(set));
  return best ? best.rir : set.rir;
}

function compareTopSetsAsc(a: TopSet, b: TopSet): number {
  return (
    a.date.localeCompare(b.date) ||
    a.updatedAtMs - b.updatedAtMs ||
    a.id.localeCompare(b.id)
  );
}

export function findWorkoutOnDate(
  sets: TopSet[],
  exerciseId: string,
  onDate: LocalDate
): TopSet | undefined {
  return [...sets]
    .filter(
      (item) =>
        item.exerciseId === exerciseId &&
        item.date === onDate &&
        completedWorkingSets(item).length > 0
    )
    .sort(compareTopSetsAsc)
    .at(-1);
}

export function findLatestPreviousWorkout(
  sets: TopSet[],
  exerciseId: string,
  beforeDate: LocalDate
): TopSet | undefined {
  return [...sets]
    .filter(
      (item) =>
        item.exerciseId === exerciseId &&
        item.date < beforeDate &&
        completedWorkingSets(item).length > 0
    )
    .sort(compareTopSetsAsc)
    .at(-1);
}

function percentChange(current: TopSet, previous: TopSet): number {
  const prevVal = workoutE1Rm(previous);
  if (!Number.isFinite(prevVal) || prevVal <= 0) return 0;
  return ((workoutE1Rm(current) - prevVal) / prevVal) * 100;
}

function weightNearDate(
  entries: DailyEntry[],
  targetDate: LocalDate
): number | null {
  const target = fromLocalDate(targetDate);
  const start = subDays(target, 6);
  const valid = entries
    .filter(
      (entry) =>
        entry.weightKg !== undefined &&
        Number.isFinite(entry.weightKg) &&
        entry.date <= targetDate
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  const windowWeights = valid
    .filter((entry) => fromLocalDate(entry.date) >= start)
    .map((entry) => entry.weightKg!);

  if (windowWeights.length > 0) {
    return (
      windowWeights.reduce((sum, item) => sum + item, 0) / windowWeights.length
    );
  }
  return valid.at(-1)?.weightKg ?? null;
}

function fmtSkNum(value: number, maximumFractionDigits = 2): string {
  return value.toLocaleString("sk-SK", { maximumFractionDigits });
}

function fmtSetBrief(set: TopSet): string {
  const best = bestCompletedSet(completedWorkingSets(set));
  const w = best?.weightKg ?? set.weightKg;
  const r = best?.reps ?? set.reps;
  const rir = best?.rir ?? set.rir;
  return `${fmtSkNum(w)} kg × ${r} @ RIR ${fmtSkNum(rir)}`;
}

function formatSetComparisonDelta(
  current: TopSet,
  previous: TopSet,
  deltaPrevPct: number
): string {
  const currBest = bestCompletedSet(completedWorkingSets(current));
  const prevBest = bestCompletedSet(completedWorkingSets(previous));
  const currW = currBest?.weightKg ?? current.weightKg;
  const prevW = prevBest?.weightKg ?? previous.weightKg;
  const currR = currBest?.reps ?? current.reps;
  const prevR = prevBest?.reps ?? previous.reps;

  const weightDiff = Math.round((currW - prevW) * 100) / 100;
  const repsDiff = currR - prevR;
  const parts: string[] = [];

  if (weightDiff !== 0) {
    const sign = weightDiff > 0 ? "+" : "−";
    parts.push(`váha ${sign}${fmtSkNum(Math.abs(weightDiff))} kg`);
  }
  if (repsDiff !== 0) {
    const sign = repsDiff > 0 ? "+" : "−";
    parts.push(`opak. ${sign}${Math.abs(repsDiff)}`);
  }

  const roundedPct = Math.round(deltaPrevPct * 10) / 10;
  const pctSign = roundedPct > 0 ? "+" : roundedPct < 0 ? "−" : "";
  const pctFormatted = Math.abs(roundedPct).toLocaleString("sk-SK", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  });
  parts.push(`e1RM ${pctSign}${pctFormatted} %`);

  return `(${parts.join(", ")})`;
}

function resolvePhaseBaseline(
  priorSets: TopSet[],
  phaseStartedAtDate: LocalDate
): TopSet | undefined {
  if (priorSets.length === 0) return undefined;
  const phaseWindowEnd = toLocalDate(
    addDays(fromLocalDate(phaseStartedAtDate), 13)
  );
  const earlyPhaseSets = priorSets.filter(
    (item) => item.date >= phaseStartedAtDate && item.date <= phaseWindowEnd
  );
  const prePhaseSet = priorSets
    .filter((item) => item.date < phaseStartedAtDate)
    .at(-1);

  return earlyPhaseSets.length > 0
    ? earlyPhaseSets.reduce((best, candidate) =>
        workoutE1Rm(candidate) > workoutE1Rm(best) ? candidate : best
      )
    : prePhaseSet ?? priorSets[0];
}

export function evaluateExerciseInPhase(params: {
  exerciseId: string;
  sets: TopSet[];
  dailyEntries: DailyEntry[];
  phase: NutritionPhase;
  phaseStartedAtDate: LocalDate;
  asOfDate: LocalDate;
  requireSessionOnAsOfDate?: boolean;
}): ExercisePhaseEvaluation {
  const {
    exerciseId,
    sets,
    dailyEntries,
    phase,
    phaseStartedAtDate,
    asOfDate,
    requireSessionOnAsOfDate = false
  } = params;
  const end = fromLocalDate(asOfDate);
  const exerciseSets = [...sets]
    .filter(
      (item) =>
        item.exerciseId === exerciseId &&
        fromLocalDate(item.date) <= end &&
        completedWorkingSets(item).length > 0
    )
    .sort(compareTopSetsAsc);

  if (requireSessionOnAsOfDate) {
    const currentOnDate = exerciseSets
      .filter((item) => item.date === asOfDate)
      .at(-1);
    const priorToDate = exerciseSets.filter((item) => item.date < asOfDate);
    const latestPrev = priorToDate.at(-1);
    const baselineForPending = resolvePhaseBaseline(
      priorToDate,
      phaseStartedAtDate
    );

    if (!currentOnDate) {
      let detailText = "Zatiaľ bez histórie cviku.";
      if (latestPrev) {
        const baseNote =
          baselineForPending && baselineForPending.id !== latestPrev.id
            ? ` · Štart fázy (${formatDisplayDate(baselineForPending.date)}): ${fmtSetBrief(baselineForPending)}`
            : "";
        detailText = `Minule (${formatDisplayDate(latestPrev.date)}): ${fmtSetBrief(latestPrev)}${baseNote}`;
      }
      return {
        exerciseId,
        previous: latestPrev,
        phaseBaseline: baselineForPending,
        status: "no_data",
        tone: "neutral",
        badgeLabel: latestPrev ? "Pripravené na sériu" : "Zbieraj dáta",
        deltaPrevPct: null,
        deltaBaselinePct: null,
        relativeStrengthDeltaPct: null,
        detailText,
        suggestionText: latestPrev
          ? phase === "lean_bulk"
            ? "Potvrď dnešné série s cieľom pridať opakovanie alebo váhu."
            : "Potvrď dnešnú sériu pre vyhodnotenie oproti minulému tréningu."
          : phase === "lean_bulk"
            ? "Zapíš prvý tréning pre nastavenie cieľa progresu."
            : "Po druhom tréningu vyhodnotíme udržanie sily vo fáze."
      };
    }
  }

  const current = requireSessionOnAsOfDate
    ? exerciseSets.filter((item) => item.date === asOfDate).at(-1)
    : exerciseSets.at(-1);
  const priorSets = requireSessionOnAsOfDate
    ? exerciseSets.filter((item) => item.date < asOfDate)
    : exerciseSets.slice(0, -1);
  const previous = priorSets.at(-1);
  const beforePrevious = priorSets.length >= 2 ? priorSets.at(-2) : undefined;

  if (!current || !previous) {
    const prevHint = current
      ? `Posledný záznam (${formatDisplayDate(current.date)}): ${fmtSetBrief(current)}`
      : "Zatiaľ bez histórie cviku.";
    return {
      exerciseId,
      current,
      status: "no_data",
      tone: "neutral",
      badgeLabel: "Zbieraj dáta",
      deltaPrevPct: null,
      deltaBaselinePct: null,
      relativeStrengthDeltaPct: null,
      detailText: prevHint,
      suggestionText:
        phase === "lean_bulk"
          ? "Zapíš prvý tréning pre nastavenie cieľa progresu."
          : "Po druhom tréningu vyhodnotíme udržanie sily vo fáze."
    };
  }

  const phaseBaseline = resolvePhaseBaseline(priorSets, phaseStartedAtDate);

  const deltaPrevPct = percentChange(current, previous);
  const deltaBaselinePct = phaseBaseline
    ? percentChange(current, phaseBaseline)
    : deltaPrevPct;

  const baseWeight = phaseBaseline
    ? weightNearDate(dailyEntries, phaseBaseline.date)
    : null;
  const currWeight = weightNearDate(dailyEntries, current.date);
  const relativeStrengthDeltaPct =
    phaseBaseline &&
    baseWeight !== null &&
    currWeight !== null &&
    baseWeight > 0 &&
    currWeight > 0
      ? ((workoutE1Rm(current) / currWeight -
          workoutE1Rm(phaseBaseline) / baseWeight) /
          (workoutE1Rm(phaseBaseline) / baseWeight)) *
        100
      : null;

  const prevVsBeforePrevPct = beforePrevious
    ? percentChange(previous, beforePrevious)
    : null;
  const prevVsBasePct = phaseBaseline
    ? percentChange(previous, phaseBaseline)
    : null;

  const currentPrefix =
    current.date === asOfDate
      ? "Dnes"
      : `Naposledy (${formatDisplayDate(current.date)})`;
  const deltaNote = formatSetComparisonDelta(current, previous, deltaPrevPct);
  const baselineNote = phaseBaseline
    ? ` · Štart fázy (${formatDisplayDate(phaseBaseline.date)}): ${fmtSetBrief(phaseBaseline)}`
    : "";
  const contextDetail = `${currentPrefix}: ${fmtSetBrief(current)} · Minule: ${fmtSetBrief(previous)} ${deltaNote}${baselineNote}`;

  if (phase === "cut" || phase === "maintenance") {
    const isTwoStepDrop =
      (prevVsBeforePrevPct !== null &&
        prevVsBeforePrevPct <= -3.0 &&
        deltaPrevPct <= -3.0) ||
      (deltaPrevPct < -1.0 &&
        prevVsBasePct !== null &&
        prevVsBasePct <= -4.5 &&
        deltaBaselinePct <= -4.5 &&
        (relativeStrengthDeltaPct === null || relativeStrengthDeltaPct < -1.5));

    if (isTwoStepDrop) {
      return {
        exerciseId,
        current,
        previous,
        phaseBaseline,
        deltaPrevPct,
        deltaBaselinePct,
        relativeStrengthDeltaPct,
        status: "declining",
        tone: "negative",
        badgeLabel: "Pokles sily · skontroluj regeneráciu",
        detailText: contextDetail,
        suggestionText: "Sila klesla opakovane. Zváž kontrolu únavy a deficitu."
      };
    }

    if (deltaPrevPct >= 1.0 && deltaBaselinePct >= 0) {
      return {
        exerciseId,
        current,
        previous,
        phaseBaseline,
        deltaPrevPct,
        deltaBaselinePct,
        relativeStrengthDeltaPct,
        status: "progressed",
        tone: "positive",
        badgeLabel:
          phase === "cut"
            ? "Progres v diéte · skvelý výkon"
            : "Sila rastie",
        detailText: contextDetail,
        suggestionText: "Výborný signál ochrany svalovej hmoty."
      };
    }

    const maintainedWithinBand =
      deltaPrevPct >= -2.5 &&
      (deltaBaselinePct >= -3.5 ||
        (relativeStrengthDeltaPct !== null && relativeStrengthDeltaPct >= -1.0));

    if (maintainedWithinBand) {
      return {
        exerciseId,
        current,
        previous,
        phaseBaseline,
        deltaPrevPct,
        deltaBaselinePct,
        relativeStrengthDeltaPct,
        status: "maintained",
        tone: "positive",
        badgeLabel:
          phase === "cut"
            ? "Sila udržaná (cieľ v cute splnený)"
            : "Sila stabilná",
        detailText: contextDetail,
        suggestionText: "Udrž výkon z minulého tréningu s čistou technikou."
      };
    }

    return {
      exerciseId,
      current,
      previous,
      phaseBaseline,
      deltaPrevPct,
      deltaBaselinePct,
      relativeStrengthDeltaPct,
      status: "minor_dip",
      tone: "warning",
      badgeLabel: "Mierny výkyv · sleduj ďalší tréning",
      detailText: contextDetail,
      suggestionText:
        "Jednorazový pokles v diéte je bežný; potvrď trend ďalším tréningom."
    };
  }

  // Lean Bulk semantics
  const bestPrev = bestCompletedSet(completedWorkingSets(previous));
  const bestWeight = bestPrev?.weightKg ?? previous.weightKg;
  const bestReps = bestPrev?.reps ?? previous.reps;
  const bulkPrompt = `Cieľ v bulku: skús +1 opak. (${fmtSkNum(bestWeight)} kg × ${bestReps + 1}) alebo +2,5 kg`;

  if (
    deltaPrevPct <= -2.5 &&
    prevVsBeforePrevPct !== null &&
    prevVsBeforePrevPct <= -2.5
  ) {
    return {
      exerciseId,
      current,
      previous,
      phaseBaseline,
      deltaPrevPct,
      deltaBaselinePct,
      relativeStrengthDeltaPct,
      status: "declining",
      tone: "negative",
      badgeLabel: "Opakovaný pokles výkonu",
      detailText: contextDetail,
      suggestionText: "Skontroluj spánok, objem sérií a kalorický nadbytok."
    };
  }

  if (deltaPrevPct >= 0.5) {
    return {
      exerciseId,
      current,
      previous,
      phaseBaseline,
      deltaPrevPct,
      deltaBaselinePct,
      relativeStrengthDeltaPct,
      status: "progressed",
      tone: "positive",
      badgeLabel: "Progres · výkon hore",
      detailText: contextDetail,
      suggestionText: bulkPrompt
    };
  }

  if (deltaPrevPct < -2.0) {
    return {
      exerciseId,
      current,
      previous,
      phaseBaseline,
      deltaPrevPct,
      deltaBaselinePct,
      relativeStrengthDeltaPct,
      status: "minor_dip",
      tone: "warning",
      badgeLabel: "Mierny výkyv",
      detailText: contextDetail,
      suggestionText: "Dnes daj dôraz na techniku a regeneráciu."
    };
  }

  return {
    exerciseId,
    current,
    previous,
    phaseBaseline,
    deltaPrevPct,
    deltaBaselinePct,
    relativeStrengthDeltaPct,
    status: "maintained",
    tone: "neutral",
    badgeLabel: "Stabilné",
    detailText: contextDetail,
    suggestionText: bulkPrompt
  };
}

export function summarizePhasePerformance(params: {
  sets: TopSet[];
  dailyEntries: DailyEntry[];
  phase: NutritionPhase;
  phaseStartedAtDate: LocalDate;
  endDate: LocalDate;
}): PhasePerformanceSummary {
  const { sets, dailyEntries, phase, phaseStartedAtDate, endDate } = params;
  const end = fromLocalDate(endDate);
  const recentWindowStart = subDays(end, 13);

  const exerciseIds = Array.from(
    new Set(
      sets
        .filter((set) => {
          const d = fromLocalDate(set.date);
          return d >= recentWindowStart && d <= end;
        })
        .map((set) => set.exerciseId)
    )
  ).sort();

  const evaluations = exerciseIds
    .map((exerciseId) =>
      evaluateExerciseInPhase({
        exerciseId,
        sets,
        dailyEntries,
        phase,
        phaseStartedAtDate,
        asOfDate: endDate
      })
    )
    .filter((item) => item.status !== "no_data");

  const deltas = evaluations
    .map((item) => item.deltaPrevPct)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const relDeltas = evaluations
    .map((item) => item.relativeStrengthDeltaPct)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  return {
    overallPercent:
      deltas.length === 0
        ? null
        : deltas.reduce((sum, v) => sum + v, 0) / deltas.length,
    relativeStrengthPercent:
      relDeltas.length === 0
        ? null
        : relDeltas.reduce((sum, v) => sum + v, 0) / relDeltas.length,
    comparableExercises: evaluations.length,
    items: evaluations,
    repeatedDeclineExerciseIds: evaluations
      .filter((item) => item.status === "declining")
      .map((item) => item.exerciseId)
  };
}

export function summarizePerformance(
  sets: TopSet[],
  endDate: LocalDate
): PerformanceSummary {
  const end = fromLocalDate(endDate);
  const windowStart = subDays(end, 6);
  const sortedSets = [...sets]
    .map((set) => ({ set, date: fromLocalDate(set.date) }))
    .filter(({ date }) => date <= end)
    .sort(
      (left, right) =>
        left.date.getTime() - right.date.getTime() ||
        left.set.updatedAtMs - right.set.updatedAtMs ||
        left.set.id.localeCompare(right.set.id)
    );
  const setsByExercise = new Map<string, typeof sortedSets>();

  for (const entry of sortedSets) {
    const exerciseSets = setsByExercise.get(entry.set.exerciseId) ?? [];
    exerciseSets.push(entry);
    setsByExercise.set(entry.set.exerciseId, exerciseSets);
  }

  const items: ExercisePerformance[] = [];
  const repeatedDeclineExerciseIds: string[] = [];

  for (const [exerciseId, exerciseSets] of setsByExercise) {
    const currentEntry = exerciseSets.findLast(
      ({ date }) => date >= windowStart && date <= end
    );
    if (!currentEntry) {
      continue;
    }

    const previousIndex = exerciseSets.findLastIndex(
      ({ date }) => date < currentEntry.date
    );
    if (previousIndex < 0) {
      continue;
    }

    const previousEntry = exerciseSets[previousIndex];
    const historicalMax = Math.max(
      ...exerciseSets
        .slice(0, previousIndex + 1)
        .filter(({ date }) => date < currentEntry.date)
        .map(({ set }) => workoutE1Rm(set))
    );
    const currentE1Rm = workoutE1Rm(currentEntry.set);
    const currentChange = percentChange(currentEntry.set, previousEntry.set);

    items.push({
      exerciseId,
      current: currentEntry.set,
      previous: previousEntry.set,
      percentChange: currentChange,
      isPr: ((currentE1Rm - historicalMax) / historicalMax) * 100 > 0.5,
      reliability:
        Math.abs(workoutRir(currentEntry.set) - workoutRir(previousEntry.set)) > 1.5
          ? "low"
          : "normal"
    });

    const beforePreviousEntry = exerciseSets
      .slice(0, previousIndex)
      .findLast(({ date }) => date < previousEntry.date);
    if (
      beforePreviousEntry &&
      percentChange(previousEntry.set, beforePreviousEntry.set) < -1 &&
      currentChange < -1
    ) {
      repeatedDeclineExerciseIds.push(exerciseId);
    }
  }

  items.sort((left, right) => left.exerciseId.localeCompare(right.exerciseId));
  repeatedDeclineExerciseIds.sort((left, right) => left.localeCompare(right));

  return {
    overallPercent:
      items.length === 0
        ? null
        : items.reduce((sum, item) => sum + item.percentChange, 0) / items.length,
    comparableExercises: items.length,
    items,
    repeatedDeclineExerciseIds
  };
}
