import { useState } from "react";
import {
  COACHING_ENGINE_VERSION,
  type CoachEvaluation
} from "../../domain/coachingEngine";
import { fromLocalDate } from "../../domain/date";
import type {
  LocalDate,
  TargetPeriod,
  TrackerProfile,
  WeeklyRecoveryState
} from "../../domain/types";
import type {
  StoredRecommendation,
  TrackerDataSource
} from "../../data/trackerData";
import { useToast } from "../ui/toastContext";

interface PhaseCoachCardProps {
  profile: TrackerProfile;
  evaluation: CoachEvaluation;
  activeCalories: number;
  nextCheckInLabel: string;
  alreadyDecided: boolean;
  today: LocalDate;
  data: TrackerDataSource;
  uid: string;
}

function formatSignedRateNumber(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) return "—";
  const rounded = Math.round(rate * 100) / 100;
  const sign = rounded < 0 ? "−" : rounded > 0 ? "+" : "";
  const formatted = Math.abs(rounded).toLocaleString("sk-SK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  return `${sign}${formatted} %`;
}

function formatSignedKcalDelta(delta: number): string {
  const sign = delta < 0 ? "−" : delta > 0 ? "+" : "";
  return `${sign}${Math.abs(Math.round(delta)).toLocaleString("sk-SK")} kcal`;
}

function formatSentenceCaseStatus(statusLabel: string): string {
  const trimmed = statusLabel.trim();
  if (!trimmed) return "";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}

function summarizeCoachReason(evaluation: CoachEvaluation): string {
  if (evaluation.statusLabel === "KONTROLA REGENERÁCIE") {
    return "Potvrď týždennú regeneráciu pred prípadným znížením kalórií.";
  }
  if (evaluation.statusLabel === "NEDOSTATOK DÁT") {
    return "Doplň aspoň 4 váženia a 5 záznamov kalórií týždenne počas posledných 2 týždňov.";
  }
  const withoutParens = evaluation.reason.replace(/\s*\([^)]*\)/g, "").trim();
  const [firstSentence] = withoutParens.split(
    /(?<=[.!?])\s+(?=[A-ZÁÄČĎÉÍĹĽŇÓÔŔŠŤÚÝŽ0-9])/
  );
  return (firstSentence ?? withoutParens).trim() || evaluation.title;
}

export function PhaseCoachCard({
  profile,
  evaluation,
  activeCalories,
  nextCheckInLabel,
  alreadyDecided,
  today,
  data,
  uid
}: PhaseCoachCardProps) {
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);

  const saveRecovery = async (state: WeeklyRecoveryState) => {
    setBusy(true);
    try {
      await data.saveProfile(uid, {
        ...profile,
        weeklyRecovery: state,
        weeklyRecoveryDate: today
      });
      showToast(
        state === "good"
          ? "Regenerácia potvrdená: V poriadku ✓"
          : "Regenerácia uložená: Zhoršuje sa"
      );
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Nepodarilo sa uložiť regeneráciu",
        "error"
      );
    } finally {
      setBusy(false);
    }
  };

  const applyDecision = async (accept: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const nowMs = fromLocalDate(today).valueOf();
      const record: StoredRecommendation = {
        schemaVersion: 3,
        engineVersion: COACHING_ENGINE_VERSION,
        configVersion: profile.preset,
        generatedAtMs: nowMs,
        id: evaluation.id,
        windowStart: evaluation.windowStart,
        windowEnd: evaluation.windowEnd,
        status: accept ? "accepted" : "rejected",
        action: evaluation.action === "insufficient" ? "hold" : evaluation.action,
        calorieDelta: evaluation.calorieDelta,
        calorieDeltaTraining: evaluation.calorieDelta,
        calorieDeltaRest: evaluation.calorieDelta,
        confidence: "high",
        reasonCodes: [evaluation.statusLabel],
        missingData: [],
        dataQuality: { level: "high", score: 100, messages: [] },
        isProvisional: false,
        metrics: {
          weightEntries: evaluation.weightDaysRecent + evaluation.weightDaysPrevious,
          calorieDays: evaluation.kcalDaysRecent + evaluation.kcalDaysPrevious,
          waistEntries: 0,
          observationSpanDays: 14,
          averageCalories: evaluation.avgKcal14 ?? 0,
          averageWeightKg: evaluation.avgWeight7Kg ?? profile.startingWeightKg,
          calorieMeanAbsoluteErrorPct: 0,
          weeklyWeightChangePct: evaluation.primaryRatePctPerWeek ?? 0,
          weeklyWeightChangeKg: 0,
          weeklyWaistChangeCm: 0,
          performancePercent: null,
          repeatedExerciseDecline: false,
          averageSleep: null,
          averageReadiness: null,
          averageTrainingQuality: null
        },
        decidedAtMs: nowMs
      };

      let nextTarget: TargetPeriod | undefined;
      if (accept && evaluation.suggestedTargets) {
        const daily = evaluation.suggestedTargets;
        nextTarget = {
          id: `${today}-${daily.calories}`,
          effectiveDate: today,
          daily,
          phase: profile.phase,
          training: daily,
          rest: daily,
          reason: `${evaluation.statusLabel}: ${evaluation.title}`,
          createdAtMs: nowMs,
          engineVersion: COACHING_ENGINE_VERSION,
          configVersion: profile.preset,
          ...(evaluation.adaptiveTdee
            ? { adaptiveTdeeKcal: evaluation.adaptiveTdee.kcal }
            : {}),
          averageCalories: daily.calories,
          source: "recommendation"
        };
      }

      await data.decideRecommendation(uid, record, nextTarget);
      showToast(
        accept && evaluation.suggestedTargets
          ? `Denný cieľ upravený na ${evaluation.suggestedTargets.calories.toLocaleString("sk-SK")} kcal ✓`
          : "Aktuálny cieľ ponechaný (odklad 7 dní)"
      );
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Rozhodnutie sa nepodarilo uložiť",
        "error"
      );
    } finally {
      setBusy(false);
    }
  };

  const canAct =
    !alreadyDecided &&
    (evaluation.action === "increase" || evaluation.action === "decrease") &&
    evaluation.suggestedTargets !== undefined;

  const effectiveDelta =
    evaluation.suggestedTargets !== undefined
      ? evaluation.suggestedTargets.calories - activeCalories
      : evaluation.calorieDelta;

  return (
    <section
      className="surface-card today-block coach-card"
      data-tone={evaluation.tone}
      aria-label="Tempo a korekcia"
    >
      <div className="coach-head">
        <div className="coach-title-group">
          <h2>Tempo a korekcia</h2>
          <span className="coach-status-badge">
            {formatSentenceCaseStatus(evaluation.statusLabel)}
          </span>
        </div>
        <span className="coach-rate-pill">
          <span className="mono">
            {formatSignedRateNumber(evaluation.primaryRatePctPerWeek)}
          </span>{" "}
          <span className="coach-rate-unit">/ týž.</span>
        </span>
      </div>

      <div className="pace-scale-wrap">
        <div className="pace-scale-track" aria-hidden="true">
          <div className="pace-scale-zone" />
          {evaluation.primaryRatePctPerWeek !== null && (
            <div
              className="pace-scale-marker"
              style={{ left: `${evaluation.paceMarkerPercent}%` }}
              aria-hidden="true"
            />
          )}
        </div>
        <div className="pace-scale-labels">
          <span>Pomaly</span>
          <span className="opt">Optimálne pásmo</span>
          <span>Agresívne</span>
        </div>
      </div>

      <p className="coach-reason">{summarizeCoachReason(evaluation)}</p>

      <div className="coach-schedule-meta">
        <div className="coach-meta-row">
          <span className="coach-meta-label">Ďalšie vyhodnotenie:</span>
          <strong className="coach-meta-val">{nextCheckInLabel}</strong>
        </div>
        {!canAct && (
          <div className="coach-meta-row">
            <span className="coach-meta-label">Odporúčanie:</span>
            <span className="coach-meta-val" style={{ fontVariantNumeric: "tabular-nums" }}>
              Ponechať {Math.round(activeCalories).toLocaleString("sk-SK")} kcal (úprava nie je potrebná)
            </span>
          </div>
        )}
      </div>

      {canAct && evaluation.suggestedTargets && (
        <div className="coach-proposal-box">
          <div className="coach-proposal-head">
            <span className="coach-proposal-label">Návrh úpravy:</span>
            <strong className="coach-proposal-value mono">
              {formatSignedKcalDelta(effectiveDelta)} →{" "}
              {evaluation.suggestedTargets.calories.toLocaleString("sk-SK")} kcal
            </strong>
          </div>
          <div className="coach-action-row">
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void applyDecision(true)}
            >
              Použiť návrh
            </button>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => void applyDecision(false)}
            >
              Ponechať aktuálny
            </button>
          </div>
        </div>
      )}

      <div className="coach-recovery-bar">
        <span className="coach-recovery-label">Týždenná regenerácia</span>
        <div
          className="segmented-group"
          role="group"
          aria-label="Týždenná regenerácia"
        >
          <button
            type="button"
            disabled={busy}
            aria-pressed={evaluation.recoveryActive === "good"}
            className={evaluation.recoveryActive === "good" ? "active-good" : ""}
            onClick={() => void saveRecovery("good")}
          >
            V poriadku ✓
          </button>
          <button
            type="button"
            disabled={busy}
            aria-pressed={evaluation.recoveryActive === "worse"}
            className={evaluation.recoveryActive === "worse" ? "active-warn" : ""}
            onClick={() => void saveRecovery("worse")}
          >
            Zhoršuje sa
          </button>
        </div>
      </div>
    </section>
  );
}
