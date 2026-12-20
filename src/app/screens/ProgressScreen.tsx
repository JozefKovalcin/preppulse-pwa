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
import { buildWeightTrend } from "../insights";
import { MobileHeaderTools } from "../ui/ThemeToggle";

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
  const [section, setSection] = useState<"nutrition" | "performance">("nutrition");
  const [exerciseId, setExerciseId] = useState("");
  const isPerformance = section === "performance";
  const profile = snapshot.profile!;

  const activeExercises = isPerformance
    ? sortExercisesByGroupAndName(snapshot.exercises.filter((ex) => !ex.archivedAtMs))
    : [];
  const selectedExercise =
    activeExercises.find((ex) => ex.id === exerciseId) ??
    activeExercises
      .map((exercise) => ({
        exercise,
        series: buildStrengthSeries(snapshot.topSets, exercise.id, today, range)
      }))
      .sort((left, right) => {
        const coverage =
          Math.min(right.series.length, 2) - Math.min(left.series.length, 2);
        return (
          coverage ||
          (right.series.at(-1)?.date ?? "").localeCompare(
            left.series.at(-1)?.date ?? ""
          )
        );
      })[0]?.exercise;

  const weightTrend = buildWeightTrend(snapshot.dailyEntries, today, range);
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
    <div className="screen progress-screen">
      <header className="screen-header">
        <div>
          <h1>Progres &amp; Fázy</h1>
          <p className="screen-subtitle">{rangeLabel}</p>
        </div>
        <MobileHeaderTools />
      </header>

      <div className="progress-toolbar">
        <div
          className="segmented-group progress-sections"
          role="group"
          aria-label="Sekcia progresu"
        >
          <button
            type="button"
            className={!isPerformance ? "active" : ""}
            aria-pressed={!isPerformance}
            onClick={() => setSection("nutrition")}
          >
            Hmotnosť a výživa
          </button>
          <button
            type="button"
            className={isPerformance ? "active" : ""}
            aria-pressed={isPerformance}
            onClick={() => setSection("performance")}
          >
            Výkon
          </button>
        </div>

        <div
          className="segmented-group progress-range"
          role="group"
          aria-label="Obdobie grafov"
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
              aria-pressed={range === val}
              onClick={() => setRange(val)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <h2 className="progress-print-section">
        {isPerformance ? "Výkon" : "Hmotnosť a výživa"}
      </h2>

      {isPerformance ? (
        <>
          {selectedExercise ? (
            <>
              <section className="surface-card panel progress-exercise-picker">
                <label htmlFor="progress-exercise-select">
                  <span>Cvik pre graf sily</span>
                  <select
                    id="progress-exercise-select"
                    value={selectedExercise.id}
                    onChange={(e) => setExerciseId(e.target.value)}
                  >
                    {activeExercises.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.name} ({ex.muscleGroup})
                      </option>
                    ))}
                  </select>
                </label>
              </section>
              <LineChart
                key={selectedExercise.id}
                title={`Sila · ${selectedExercise.name}`}
                subtitle="Odhad maxima na jedno opakovanie (e1RM)"
                ariaLabel={`Graf sily ${selectedExercise.name}`}
                points={strengthPoints}
                unit=" kg"
                accent="cobalt"
                deltaClassName={selectedExerciseTrend?.className}
              />
              {strengthPoints.length < 2 && range !== "all" && (
                <button
                  className="text-button progress-expand-range"
                  type="button"
                  onClick={() => setRange("all")}
                >
                  Zobraziť celé obdobie
                </button>
              )}
            </>
          ) : (
            <p className="surface-card panel" style={{ margin: 0 }}>
              Pridaj aktívny cvik v Tréningu a zapíš prvú sériu.
            </p>
          )}

          <div className="surface-card bento-card">
            <span className="bento-label">Relatívna sila vo fáze</span>
            <div className={`bento-val ${relativeStrengthTrend.className}`}>
              {fmtSignedPct(phasePerf.relativeStrengthPercent)}
            </div>
            <span className="bento-sub">
              {relativeStrengthTrend.label ?? "Odhad maxima / hmotnosť"} · e1RM/kg
            </span>
          </div>

          <section className="surface-card panel section-stack">
            <div className="section-title">
              <div>
                <h2>Stav sily vo fáze</h2>
                <small>Porovnanie najlepších sérií od začiatku fázy</small>
              </div>
              <span className="pill">
                <span className="mono">{phasePerf.comparableExercises}</span> cvikov
              </span>
            </div>

            {phasePerf.items.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-secondary)" }}>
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
                        <strong style={{ display: "block", fontSize: "0.875rem", color: "var(--text-primary)" }}>
                          {ex?.name ?? item.exerciseId}
                        </strong>
                        <small>
                          {item.current ? (
                            <>
                              Najlepšie e1RM{" "}
                              <span className="mono">
                                {workoutE1Rm(item.current).toFixed(1).replace(".", ",")} kg
                              </span>
                            </>
                          ) : (
                            ""
                          )}{" "}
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
        </>
      ) : (
        <>
          <LineChart
            title="Trend hmotnosti"
            subtitle={rangeLabel}
            ariaLabel="Graf hmotnosti"
            {...weightTrend}
            secondaryLabel="Priemer z max. 7 vážení"
            unit=" kg"
            accent="forest"
            deltaClassName={weightTrendClass.className}
          />

          <div className="progress-weight-kpis">
            <div className="surface-card bento-card">
              <span className="bento-label">14d regresia</span>
              <div className={`bento-val ${weightTrendClass.className}`}>
                {fmtSignedPct(coach.primaryRatePctPerWeek)}
              </div>
              <span className="bento-sub">% / týž. · posledných 14 dní</span>
            </div>

            <div className="surface-card bento-card">
              <span className="bento-label">7v7 priemer</span>
              <div className="bento-val">
                {fmtSignedPct(coach.shortRatePctPerWeek)}
              </div>
              <span className="bento-sub">% / týž. · 7 dní proti 7</span>
            </div>
          </div>

          <LineChart
            title="Denný príjem kalórií"
            subtitle={
              coach.avgKcal14 !== null
                ? `14-dňový priemer · ${Math.round(coach.avgKcal14).toLocaleString("sk-SK")} kcal/deň`
                : rangeLabel
            }
            ariaLabel="Graf kalórií"
            points={caloriePoints}
            unit=" kcal"
            decimals={0}
            accent="forest"
          />

          <details className="surface-card panel progress-reference">
            <summary>Vedecké pásma tempa</summary>

            <div style={{ display: "grid", gap: 10 }}>
              <div className="science-band-item">
                <div>
                  <strong style={{ fontSize: "0.875rem", color: "var(--text-primary)" }}>
                    ● Cut · Ochrana svalov
                  </strong>
                  <p style={{ margin: "3px 0 0", fontSize: "0.78rem", color: "var(--text-secondary)", fontVariantNumeric: "tabular-nums" }}>
                    Garthe 2011, Helms 2014 · P: 2,3–3,1 g/kg FFM
                  </p>
                </div>
                <span className="status-pill status-good mono">−0,4 až −0,9%</span>
              </div>

              <div className="science-band-item">
                <div>
                  <strong style={{ fontSize: "0.875rem", color: "var(--text-primary)" }}>
                    ● Lean Bulk · Minimum tuku
                  </strong>
                  <p style={{ margin: "3px 0 0", fontSize: "0.78rem", color: "var(--text-secondary)", fontVariantNumeric: "tabular-nums" }}>
                    Helms 2023, Iraki 2019 · P: 1,6–2,2 g/kg
                  </p>
                </div>
                <span className="status-pill status-info mono">
                  +0,1 až +0,25%
                </span>
              </div>

              <div className="science-band-item">
                <div>
                  <strong style={{ fontSize: "0.875rem", color: "var(--text-primary)" }}>
                    ● Maintenance · Prechod
                  </strong>
                  <p style={{ margin: "3px 0 0", fontSize: "0.78rem", color: "var(--text-secondary)", fontVariantNumeric: "tabular-nums" }}>
                    Stabilizácia glykogénu a TDEE (2–4 týž.)
                  </p>
                </div>
                <span className="status-pill mono">±0,15%</span>
              </div>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
