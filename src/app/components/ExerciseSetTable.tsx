import { useState } from "react";
import {
  bestCompletedSet,
  calculateE1Rm,
  completedWorkingSets,
  evaluateExerciseInPhase
} from "../../domain/performance";
import type {
  DailyEntry,
  Exercise,
  LocalDate,
  NutritionPhase,
  TopSet,
  WorkingSet
} from "../../domain/types";
import { validateTopSet } from "../../domain/validation";
import type { TrackerDataSource } from "../../data/trackerData";
import { useToast } from "../ui/toastContext";

function currentTimestampMs(): number {
  return Date.now();
}

interface ExerciseSetTableProps {
  exercise: Exercise;
  targetSets: number;
  selectedDate: LocalDate;
  templateId?: string;
  phase: NutritionPhase;
  phaseStartedAtDate: LocalDate;
  topSets: TopSet[];
  dailyEntries: DailyEntry[];
  data: TrackerDataSource;
  uid: string;
  onOpenSwap(): void;
  onSetCompleted(): void;
}

interface SetDraft {
  prevText: string;
  weightText: string;
  repsText: string;
  rirText: string;
  completed: boolean;
}

function buildInitialDrafts(
  current: TopSet | undefined,
  latestPrevious: TopSet | undefined,
  exercise: Exercise,
  targetSets: number
): SetDraft[] {
  const prevSets = latestPrevious ? completedWorkingSets(latestPrevious) : [];
  const fmtPrev = (s: WorkingSet | undefined) =>
    s ? `${s.weightKg}×${s.reps} @${s.rir}` : "—";

  if (current && current.sets && current.sets.length > 0) {
    const savedRows: SetDraft[] = current.sets.map((s, idx) => ({
      prevText: fmtPrev(prevSets[idx] ?? prevSets.at(-1)),
      weightText: String(s.weightKg),
      repsText: String(s.reps),
      rirText: String(s.rir),
      completed: s.completed !== false
    }));
    const desiredCount = Math.max(savedRows.length, Math.min(12, targetSets || 0));
    while (savedRows.length < desiredCount) {
      const idx = savedRows.length;
      const ref = prevSets[idx] ?? prevSets.at(-1);
      savedRows.push({
        prevText: fmtPrev(ref),
        weightText: ref ? String(ref.weightKg) : "",
        repsText: ref ? String(ref.reps) : String(exercise.repMin),
        rirText: ref ? String(ref.rir) : "2",
        completed: false
      });
    }
    return savedRows;
  }

  if (current) {
    return [
      {
        prevText: fmtPrev(prevSets[0]),
        weightText: String(current.weightKg),
        repsText: String(current.reps),
        rirText: String(current.rir),
        completed: true
      }
    ];
  }

  const count = Math.max(1, Math.min(12, targetSets || prevSets.length || 3));
  return Array.from({ length: count }, (_, idx) => {
    const ref = prevSets[idx] ?? prevSets.at(-1);
    return {
      prevText: fmtPrev(ref),
      weightText: ref ? String(ref.weightKg) : "",
      repsText: ref ? String(ref.reps) : String(exercise.repMin),
      rirText: ref ? String(ref.rir) : "2",
      completed: false
    };
  });
}

function parseDraftRow(row: SetDraft): WorkingSet | null {
  const weightKg = Number(row.weightText.replace(",", "."));
  const reps = Number(row.repsText.replace(",", "."));
  const rir = Number(row.rirText.replace(",", "."));
  if (
    !Number.isFinite(weightKg) ||
    weightKg <= 0 ||
    weightKg > 1000 ||
    !Number.isFinite(reps) ||
    !Number.isInteger(reps) ||
    reps < 1 ||
    reps > 100 ||
    !Number.isFinite(rir) ||
    rir < 0 ||
    rir > 10
  ) {
    return null;
  }
  return {
    weightKg,
    reps,
    rir,
    estimated1RmKg: calculateE1Rm(weightKg, reps),
    completed: row.completed
  };
}

export function ExerciseSetTable(props: ExerciseSetTableProps) {
  const {
    exercise,
    selectedDate,
    topSets
  } = props;
  const current = topSets.find(
    (item) => item.date === selectedDate && item.exerciseId === exercise.id
  );
  const latestPrevious = [...topSets]
    .filter((item) => item.exerciseId === exercise.id && item.date < selectedDate)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const syncKey = `${selectedDate}__${exercise.id}`;

  return (
    <ExerciseSetTableBody
      key={syncKey}
      {...props}
      current={current}
      latestPrevious={latestPrevious}
    />
  );
}

function ExerciseSetTableBody({
  exercise,
  targetSets,
  selectedDate,
  templateId,
  phase,
  phaseStartedAtDate,
  topSets,
  dailyEntries,
  data,
  uid,
  onOpenSwap,
  onSetCompleted,
  current,
  latestPrevious
}: ExerciseSetTableProps & {
  current: TopSet | undefined;
  latestPrevious: TopSet | undefined;
}) {
  const { showToast } = useToast();
  const topSetId = `${selectedDate}__${exercise.id}`;
  const snapshotSig = `${current?.updatedAtMs ?? "none"}__${current?.sets?.length ?? 0}__${latestPrevious?.updatedAtMs ?? "none"}`;

  const [isDirty, setIsDirty] = useState(false);
  const [syncedSig, setSyncedSig] = useState(snapshotSig);
  const [drafts, setDrafts] = useState<SetDraft[]>(() =>
    buildInitialDrafts(current, latestPrevious, exercise, targetSets)
  );
  const [note, setNote] = useState(current?.note ?? "");
  const [showNote, setShowNote] = useState(Boolean(current?.note));
  const [error, setError] = useState("");

  if (syncedSig !== snapshotSig) {
    setSyncedSig(snapshotSig);
    if (!isDirty) {
      setDrafts(buildInitialDrafts(current, latestPrevious, exercise, targetSets));
      setNote(current?.note ?? "");
      setShowNote(Boolean(current?.note));
    }
  }

  const persistDrafts = async (nextDrafts: SetDraft[], nextNote = note) => {
    const completedRows = nextDrafts.filter((row) => row.completed);
    if (completedRows.length === 0) {
      if (current) {
        await data.deleteTopSet(uid, topSetId);
      }
      setError("");
      return true;
    }

    const workingSets: WorkingSet[] = [];
    for (let i = 0; i < nextDrafts.length; i++) {
      const row = nextDrafts[i];
      if (!row.completed) {
        const parsedOptional = parseDraftRow(row);
        if (parsedOptional) {
          workingSets.push({ ...parsedOptional, completed: false });
        }
        continue;
      }
      const parsed = parseDraftRow(row);
      if (!parsed) {
        setError(
          `Séria ${i + 1}: zadaj platnú váhu (> 0 kg), celé opakovania (1–100) a RIR (0–10).`
        );
        return false;
      }
      workingSets.push({ ...parsed, completed: true });
    }

    const best = bestCompletedSet(workingSets);
    if (!best) return false;

    const record: TopSet = {
      id: topSetId,
      date: selectedDate,
      exerciseId: exercise.id,
      ...(templateId ? { templateId } : {}),
      weightKg: best.weightKg,
      reps: best.reps,
      rir: best.rir,
      ...(nextNote.trim() ? { note: nextNote.trim() } : {}),
      estimated1RmKg: best.estimated1RmKg,
      sets: workingSets,
      updatedAtMs: currentTimestampMs()
    };

    const validationErrors = validateTopSet(record);
    if (validationErrors.length > 0) {
      setError(validationErrors.join(" "));
      return false;
    }

    setError("");
    await data.saveTopSet(uid, record);
    return true;
  };

  const toggleSetDone = async (idx: number) => {
    const wasDone = drafts[idx]?.completed ?? false;
    const nextDrafts = drafts.map((row, i) =>
      i === idx ? { ...row, completed: !wasDone } : row
    );

    if (!wasDone && !parseDraftRow(nextDrafts[idx])) {
      setError(
        `Séria ${idx + 1}: zadaj platnú váhu (> 0 kg), celé opakovania (1–100) a RIR (0–10).`
      );
      return;
    }

    setIsDirty(true);
    setDrafts(nextDrafts);
    try {
      const ok = await persistDrafts(nextDrafts);
      if (ok && !wasDone) {
        onSetCompleted();
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Sériu sa nepodarilo uložiť",
        "error"
      );
    }
  };

  const updateField = (
    idx: number,
    field: "weightText" | "repsText" | "rirText",
    value: string
  ) => {
    setIsDirty(true);
    setDrafts((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const handleRowBlur = async (idx: number) => {
    if (drafts[idx]?.completed) {
      await persistDrafts(drafts);
    }
  };

  const addSet = () => {
    if (drafts.length >= 12) return;
    setIsDirty(true);
    const last = drafts.at(-1) ?? {
      prevText: "—",
      weightText: "",
      repsText: String(exercise.repMin),
      rirText: "2",
      completed: false
    };
    const next = [...drafts, { ...last, completed: false }];
    setDrafts(next);
    if (next.some((row) => row.completed)) {
      void persistDrafts(next);
    }
  };

  const removeSet = async () => {
    if (drafts.length <= 1) return;
    setIsDirty(true);
    const removedWasCompleted = drafts.at(-1)?.completed ?? false;
    const next = drafts.slice(0, -1);
    setDrafts(next);
    if (
      removedWasCompleted ||
      next.some((row) => row.completed) ||
      Boolean(current)
    ) {
      await persistDrafts(next);
    }
  };

  const phaseEvaluation = evaluateExerciseInPhase({
    exerciseId: exercise.id,
    sets: topSets,
    dailyEntries,
    phase,
    phaseStartedAtDate,
    asOfDate: selectedDate
  });

  const bannerToneClass =
    phaseEvaluation.tone === "positive"
      ? "tone-positive"
      : phaseEvaluation.tone === "warning"
        ? "tone-warning"
        : phaseEvaluation.tone === "negative"
          ? "tone-negative"
          : "";

  return (
    <section className="card-glass workout-card" aria-label={`Cvik ${exercise.name}`}>
      <div className="workout-card-head">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="muscle-tag">{exercise.muscleGroup}</span>
            <span style={{ fontSize: "0.75rem", color: "var(--muted)", fontWeight: 600 }}>
              Cieľ {exercise.repMin}–{exercise.repMax} opak.
            </span>
          </div>
          <h2 style={{ fontSize: "1.14rem", marginTop: 6 }}>{exercise.name}</h2>
        </div>

        <button
          type="button"
          className="secondary"
          style={{ padding: "8px 12px", fontSize: "0.76rem", flexShrink: 0 }}
          onClick={onOpenSwap}
        >
          ⇄ Vymeniť
        </button>
      </div>

      <div className={`strength-banner ${bannerToneClass}`}>
        <span className="strength-banner-title">● {phaseEvaluation.badgeLabel}</span>
        <p className="strength-banner-sub">{phaseEvaluation.detailText}</p>
        {phase === "lean_bulk" && phaseEvaluation.suggestionText && (
          <p className="strength-banner-sub" style={{ color: "var(--accent-text)", fontWeight: 600 }}>
            {phaseEvaluation.suggestionText}
          </p>
        )}
      </div>

      <div style={{ display: "grid", gap: 8 }}>
        <div className="sets-table-head" aria-hidden="true">
          <div style={{ textAlign: "center" }}>#</div>
          <div>Predtým</div>
          <div style={{ textAlign: "center" }}>Váha</div>
          <div style={{ textAlign: "center" }}>Opak.</div>
          <div style={{ textAlign: "center" }}>RIR</div>
          <div style={{ textAlign: "right" }}>Stav</div>
        </div>

        {drafts.map((row, idx) => (
          <div
            key={idx}
            className={`set-row ${row.completed ? "done" : ""}`}
          >
            <div className="set-index">{idx + 1}</div>
            <div className="set-prev" title={row.prevText}>
              {row.prevText}
            </div>
            <div>
              <input
                aria-label={`Séria ${idx + 1} váha (kg)`}
                type="number"
                step="2.5"
                min="0"
                placeholder="kg"
                value={row.weightText}
                onChange={(e) => updateField(idx, "weightText", e.target.value)}
                onBlur={() => void handleRowBlur(idx)}
              />
            </div>
            <div>
              <input
                aria-label={`Séria ${idx + 1} opakovania`}
                type="number"
                step="1"
                min="1"
                placeholder="op."
                value={row.repsText}
                onChange={(e) => updateField(idx, "repsText", e.target.value)}
                onBlur={() => void handleRowBlur(idx)}
              />
            </div>
            <div>
              <input
                aria-label={`Séria ${idx + 1} RIR`}
                type="number"
                step="0.5"
                min="0"
                max="10"
                placeholder="RIR"
                value={row.rirText}
                onChange={(e) => updateField(idx, "rirText", e.target.value)}
                onBlur={() => void handleRowBlur(idx)}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                aria-label={`Dokončiť sériu ${idx + 1}`}
                aria-pressed={row.completed}
                className={`set-check-btn ${row.completed ? "done" : ""}`}
                onClick={() => void toggleSetDone(idx)}
              >
                ✓
              </button>
            </div>
          </div>
        ))}
      </div>

      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}

      {showNote && (
        <label htmlFor={`note-${exercise.id}`}>
          <span>Poznámka k cviku</span>
          <input
            id={`note-${exercise.id}`}
            type="text"
            placeholder="Nastavenie lavičky, pocit v sérii…"
            value={note}
            onChange={(e) => {
              setIsDirty(true);
              setNote(e.target.value);
            }}
            onBlur={() => {
              if (drafts.some((d) => d.completed)) {
                void persistDrafts(drafts, note);
              }
            }}
          />
        </label>
      )}

      <div className="workout-card-actions">
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className="secondary"
            style={{ padding: "8px 13px", fontSize: "0.78rem" }}
            disabled={drafts.length >= 12}
            onClick={addSet}
          >
            + Pridať sériu
          </button>
          <button
            type="button"
            className="text-button"
            onClick={() => setShowNote((v) => !v)}
          >
            {showNote ? "Skryť pozn." : "+ Poznámka"}
          </button>
        </div>

        <button
          type="button"
          className="text-button danger"
          disabled={drafts.length <= 1}
          onClick={() => void removeSet()}
        >
          − Odobrať sériu
        </button>
      </div>
    </section>
  );
}
