import { differenceInCalendarDays, subDays } from "date-fns";
import { buildEvaluationMetrics } from "../domain/analytics";
import { fromLocalDate, toLocalDate } from "../domain/date";
import { estimateAdaptiveTdee } from "../domain/adaptiveTdee";
import { resolveDayType, sortTargetPeriodsAsc } from "../domain/macros";
import { summarizePerformance } from "../domain/performance";
import { evaluateRecommendation } from "../domain/recommendations";
import {
  RECOMMENDATION_CONFIG,
  RECOMMENDATION_CONFIG_VERSION,
  RECOMMENDATION_ENGINE_VERSION
} from "../domain/recommendationConfig";
import { nutritionPreferencesFor } from "../domain/nutrition";
import type { LocalDate, TargetPeriod, TrackerProfile } from "../domain/types";
import type { StoredRecommendation, TrackerSnapshot } from "../data/trackerData";
import { targetsForDate } from "./helpers";

export interface CurrentRecommendationEvaluation {
  id: string;
  windowStart: LocalDate;
  windowEnd: LocalDate;
  entryDays: number;
  metrics: ReturnType<typeof buildEvaluationMetrics>;
  result: StoredRecommendation | ReturnType<typeof evaluateRecommendation>;
  adaptiveTdee: ReturnType<typeof estimateAdaptiveTdee>;
}

/**
 * Keeps recommendations focused on data collected under the current target.
 * A rejected recommendation also starts a fresh observation window, because
 * the user explicitly chose to keep the current target at that point.
 */
export function deriveRecommendationStart(
  profile: TrackerProfile,
  targets: TargetPeriod[],
  recommendations: StoredRecommendation[],
  today: LocalDate
): LocalDate {
  const markers = [
    profile.startDate,
    ...targets.map((target) => target.effectiveDate),
    ...recommendations
      .filter(
        (recommendation) =>
          recommendation.status === "rejected" &&
          recommendation.decidedAtMs !== undefined
      )
      .map((recommendation) => toLocalDate(new Date(recommendation.decidedAtMs!)))
  ].filter((date) => date <= today);

  return markers.sort().at(-1) ?? profile.startDate;
}

export function currentRecommendationId(today: LocalDate) {
  return `rolling-v2-${today}`;
}

export function evaluateCurrentRecommendation(
  snapshot: TrackerSnapshot,
  today: LocalDate
): CurrentRecommendationEvaluation | null {
  const profile = snapshot.profile;
  if (!profile) return null;

  const markerStart = deriveRecommendationStart(
    profile,
    snapshot.targets,
    snapshot.recommendations,
    today
  );
  const rollingStart = toLocalDate(
    subDays(fromLocalDate(today), RECOMMENDATION_CONFIG.rollingWindowDays - 1)
  );
  const windowStart = markerStart > rollingStart ? markerStart : rollingStart;
  const entries = snapshot.dailyEntries.filter(
    (entry) => entry.date >= windowStart && entry.date <= today
  );
  const performance = summarizePerformance(snapshot.topSets, today);
  const metrics = buildEvaluationMetrics(
    entries,
    (date) =>
      targetsForDate(
        snapshot.targets,
        date,
        resolveDayType(
          date,
          snapshot.trainingDays,
          entries.find((entry) => entry.date === date)?.dayTypeOverride
        )
      ),
    performance
  );
  const id = currentRecommendationId(today);
  const stored = snapshot.recommendations.find((item) => item.id === id);
  const latestTarget = sortTargetPeriodsAsc(
    snapshot.targets.filter((target) => target.effectiveDate <= today)
  ).at(-1);
  const preferences = nutritionPreferencesFor(profile);
  const recentEventDates = [
    preferences.creatineChangeDate,
    preferences.largeCarbChangeDate
  ].filter((date): date is LocalDate => date !== undefined && date <= today);
  const hasRecentWaterWeightEvent = recentEventDates.some(
    (date) =>
      differenceInCalendarDays(fromLocalDate(today), fromLocalDate(date)) <
      RECOMMENDATION_CONFIG.waterEventCooldownDays
  );
  const result = evaluateRecommendation(metrics, {
    daysSinceTargetChange: latestTarget
      ? differenceInCalendarDays(
          fromLocalDate(today),
          fromLocalDate(latestTarget.effectiveDate)
        )
      : undefined,
    hasRecentWaterWeightEvent
  });
  const adaptiveTdee = estimateAdaptiveTdee(
    metrics,
    result.dataQuality,
    latestTarget?.adaptiveTdeeKcal
  );

  return {
    id,
    windowStart,
    windowEnd: today,
    entryDays: new Set(entries.map((entry) => entry.date)).size,
    metrics,
    result: stored ?? result,
    adaptiveTdee: stored?.adaptiveTdee ?? adaptiveTdee
  };
}

export const recommendationAuditVersions = {
  engineVersion: RECOMMENDATION_ENGINE_VERSION,
  configVersion: RECOMMENDATION_CONFIG_VERSION
};
