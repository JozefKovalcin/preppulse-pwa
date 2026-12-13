import { useState } from "react";
import { evaluatePhaseCoach } from "../../domain/coachingEngine";
import {
  evaluateExerciseInPhase,
  summarizePhasePerformance,
  workoutE1Rm
} from "../../domain/performance";
import {
  buildDailySeries,
  buildStrengthSeries,
  type ProgressRange
} from "../../domain/progress";
import {
  classifyPhaseStrengthTrend,
  classifyPhaseWeightTrend,
  classifyRelativeStrengthTrend
} from "../../domain/trends";
import type { LocalDate } from "../../domain/types";
import type { TrackerSnapshot } from "../../data/trackerData";
import { LineChart } from "../components/LineChart";
import { sortExercisesByGroupAndName } from "../exercises";
import { buildMovingAverageSeries } from "../insights";
import { SyncBadge } from "../ui/SyncBadge";

interface ProgressScreenProps {
  snapshot: TrackerSnapshot;
  today: LocalDate;
}

function fmtSignedPct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 100) / 100;
  const sign = rounded < 0 ? "−" : rounded > 0 ? "+" : "";
  return `${sign}${Math.abs(rounded).toLocaleString("sk-SK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}%`;
}

export function ProgressScreen({ snapshot, today }: ProgressScreenProps) {
  const [range, setRange] = useState<ProgressRange>(30);
  const profile = snapshot.profile!;

  const activeExercises = sortExercisesByGroupAndName(
    snapshot.exercises.filter((ex) => !ex.archivedAtMs)
  );
  const [exerciseId, setExerciseId] = useState(activeExercises[0]?.id ?? "");
  const selectedExercise =
    activeExercises.find((ex) => ex.id === exerciseId) ?? activeExercises[0];

  const weightPoints = buildDailySeries(
    snapshot.dailyEntries,
    "weightKg",
    today,
    range
  );
  const weightMovingAvg = buildMovingAverageSeries(weightPoints, 7);
  const caloriePoints = buildDailySeries(
    snapshot.dailyEntries,
    "calories",
    today,
    range
  );
  const strengthPoints = selectedExercise
    ? buildStrengthSeries(snapshot.topSets, selectedExercise.id, today, range)
    : [];

  const phasePerf = summarizePhasePerformance({
    sets: snapshot.topSets,
    dailyEntries: snapshot.dailyEntries,
    phase: profile.phase,
    phaseStartedAtDate: profile.phaseStartedAtDate,
    endDate: today
  });

  const coach = evaluatePhaseCoach({
    profile,
    entries: snapshot.dailyEntries,
    targets: snapshot.targets,
    repeatedStrengthDecline: phasePerf.repeatedDeclineExerciseIds.length > 0,
    today
  });

  const weightTrendClass = classifyPhaseWeightTrend({
    weeklyChangePct: coach.primaryRatePctPerWeek,
    targetRangePct: coach.targetRangePct,
    tolerancePctPoints: coach.tolerancePctPoints
  });
  const relativeStrengthTrend = classifyRelativeStrengthTrend(
    phasePerf.relativeStrengthPercent,
    profile.phase
  );
  const selectedExerciseEval = selectedExercise
    ? evaluateExerciseInPhase({
        exerciseId: selectedExercise.id,
        sets: snapshot.topSets,
        dailyEntries: snapshot.dailyEntries,
        phase: profile.phase,
        phaseStartedAtDate: profile.phaseStartedAtDate,
        asOfDate: today
      })
    : null;
  const selectedExerciseTrend = selectedExerciseEval
    ? classifyPhaseStrengthTrend(selectedExerciseEval)
    : null;

  const rangeLabel =
    range === "all" ? "Všetky záznamy" : `Posledných ${range} dní`;

  return (
    <div className="screen">
      <header className="screen-header">
        <div>
          <h1>Progres &amp; Fázy</h1>
          <p className="screen-subtitle">{rangeLabel}</p>
        </div>
        <SyncBadge />
      </header>

      {/* Bento KPIs */}
      <div className="bento-3">
        <div className="card-glass bento-card">
          <span className="bento-label">14d regresia</span>
          <div className={`bento-val ${weightTrendClass.className}`}>
            {fmtSignedPct(coach.primaryRatePctPerWeek)}
          </div>
          <span className="bento-sub">hlavné tempo</span>
        </div>

        <div className="card-glass bento-card">
          <span className="bento-label">7v7 priemer</span>
          <div className="bento-val">
            {fmtSignedPct(coach.shortRatePctPerWeek)}
          </div>
          <span className="bento-sub">krátkodobé</span>
        </div>

        <div className="card-glass bento-card">
          <span className="bento-label">Relat. sila</span>
          <div className={`bento-val ${relativeStrengthTrend.className}`}>
            {fmtSignedPct(phasePerf.relativeStrengthPercent)}
          </div>
          <span className="bento-sub">
            {relativeStrengthTrend.label ?? "e1RM / váha"} · e1RM/kg
          </span>
        </div>
      </div>

      {/* Controls */}
      <section className="card-glass panel" style={{ display: "grid", gap: 12 }}>
        <div
          className="segmented-group"
          role="group"
          aria-label="Obdobie grafov"
          style={{ width: "100%", display: "grid", gridTemplateColumns: "repeat(4, 1fr)" }}
        >
          {(
            [
              [14, "14 dní"],
              [30, "30 dní"],
              [90, "90 dní"],
              ["all", "Všetko"]
            ] as Array<[ProgressRange, string]>
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className={range === val ? "active" : ""}
              onClick={() => setRange(val)}
            >
              {label}
            </button>
          ))}
        </div>

        {activeExercises.length > 0 && (
          <label htmlFor="progress-exercise-select">
            <span>Cvik pre graf sily</span>
            <select
              id="progress-exercise-select"
              aria-label="Cvik pre graf sily"
              value={selectedExercise?.id ?? ""}
              onChange={(e) => setExerciseId(e.target.value)}
            >
              {activeExercises.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name} ({ex.muscleGroup})
                </option>
              ))}
            </select>
          </label>
        )}
      </section>

      <LineChart
        title="Trend hmotnosti"
        subtitle={rangeLabel}
        ariaLabel="Graf hmotnosti"
        points={weightPoints}
        secondaryPoints={weightMovingAvg}
        secondaryLabel="7-dňový trend"
        unit=" kg"
        deltaClassName={weightTrendClass.className}
      />

      {selectedExercise && (
        <LineChart
          title={`Sila · ${selectedExercise.name}`}
          subtitle="Najlepšia séria dňa (e1RM)"
          ariaLabel={`Graf sily ${selectedExercise.name}`}
          points={strengthPoints}
          unit=" kg"
          deltaClassName={selectedExerciseTrend?.className}
        />
      )}

      <LineChart
        title="Denný príjem kalórií"
        subtitle={
          coach.avgKcal14
            ? `14d priemer: ${Math.round(coach.avgKcal14).toLocaleString("sk-SK")} kcal/deň`
            : rangeLabel
        }
        ariaLabel="Graf kalórií"
        points={caloriePoints}
        unit=" kcal"
        decimals={0}
      />

      {/* Phase Strength Overview */}
      <section className="card-glass panel" style={{ display: "grid", gap: 12 }}>
        <div className="section-title">
          <div>
            <h2>Stav sily vo fáze</h2>
            <small>Porovnanie najlepších sérií cvikov</small>
          </div>
          <span className="pill">{phasePerf.comparableExercises} cvikov</span>
        </div>

        {phasePerf.items.length === 0 ? (
          <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--muted)" }}>
            Po odcvičení aspoň dvoch tréningov rovnakého cviku tu uvidíš fázové
            vyhodnotenie sily.
          </p>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            {phasePerf.items.map((item) => {
              const ex = snapshot.exercises.find((e) => e.id === item.exerciseId);
              const cls = classifyPhaseStrengthTrend(item);
              return (
                <div key={item.exerciseId} className="science-band-item">
                  <div>
                    <strong style={{ display: "block", fontSize: "0.84rem", color: "var(--text-strong)" }}>
                      {ex?.name ?? item.exerciseId}
                    </strong>
                    <small>
                      {item.current
                        ? `Najlepšie e1RM ${workoutE1Rm(item.current).toFixed(1)} kg`
                        : ""}{" "}
                      · {item.badgeLabel}
                    </small>
                  </div>
                  <span className={`status-pill mono ${cls.className}`}>
                    {fmtSignedPct(item.deltaPrevPct)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Evidence-based Phase Reference Table */}
      <section className="card-glass panel" style={{ display: "grid", gap: 12 }}>
        <div className="section-title">
          <h2>Vedecké pásma tempa</h2>
          <span className="eyebrow" style={{ marginBottom: 0 }}>
            Evidence-based
          </span>
        </div>

        <div style={{ display: "grid", gap: 10 }}>
          <div className="science-band-item">
            <div>
              <strong style={{ fontSize: "0.82rem", color: "var(--text-strong)" }}>
                ● Cut · Ochrana svalov
              </strong>
              <p style={{ margin: "3px 0 0", fontSize: "0.73rem", color: "var(--muted)" }}>
                Garthe 2011, Helms 2014 · P: 2,3–3,1 g/kg FFM
              </p>
            </div>
            <span className="status-pill status-good mono">−0,4 až −0,9%</span>
          </div>

          <div className="science-band-item">
            <div>
              <strong style={{ fontSize: "0.82rem", color: "var(--text-strong)" }}>
                ● Lean Bulk · Minimum tuku
              </strong>
              <p style={{ margin: "3px 0 0", fontSize: "0.73rem", color: "var(--muted)" }}>
                Helms 2023, Iraki 2019 · P: 1,6–2,2 g/kg
              </p>
            </div>
            <span className="status-pill mono" style={{ color: "var(--accent-text)" }}>
              +0,1 až +0,25%
            </span>
          </div>

          <div className="science-band-item">
            <div>
              <strong style={{ fontSize: "0.82rem", color: "var(--text-strong)" }}>
                ● Maintenance · Prechod
              </strong>
              <p style={{ margin: "3px 0 0", fontSize: "0.73rem", color: "var(--muted)" }}>
                Stabilizácia glykogénu a TDEE (2–4 týž.)
              </p>
            </div>
            <span className="status-pill mono">±0,15%</span>
          </div>
        </div>
      </section>
    </div>
  );
}
