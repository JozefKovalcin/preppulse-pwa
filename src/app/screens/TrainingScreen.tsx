import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { formatDisplayDate, isLocalDate } from "../../domain/date";
import { completedWorkingSets } from "../../domain/performance";
import type {
  Exercise,
  LocalDate,
  TopSet,
  WorkoutTemplate,
  WorkoutTemplateSlot
} from "../../domain/types";
import type {
  TrackerDataSource,
  TrackerSnapshot
} from "../../data/trackerData";
import { ExerciseSetTable } from "../components/ExerciseSetTable";
import {
  ExerciseSwapSheet,
  type SwapScope
} from "../components/ExerciseSwapSheet";
import { RestTimerPill } from "../components/RestTimerPill";
import { SyncBadge } from "../ui/SyncBadge";
import { useToast } from "../ui/Toast";

interface TrainingScreenProps {
  snapshot: TrackerSnapshot;
  data: TrackerDataSource;
  uid: string;
  today: LocalDate;
  selectedDate: LocalDate;
  onDateChange(value: LocalDate): void;
  onSwitchDayToTraining?(value: LocalDate): void;
}

export function resolveNextTemplateId(
  templates: WorkoutTemplate[],
  topSets: TopSet[],
  beforeDate?: LocalDate
): string | null {
  const active = [...templates]
    .filter((t) => !t.archivedAtMs && t.exercises.length > 0)
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  if (active.length === 0) return null;

  const byId = new Map(active.map((t, idx) => [t.id, idx]));
  const eligibleSets = [...topSets]
    .filter(
      (s) =>
        s.templateId !== undefined &&
        byId.has(s.templateId) &&
        (beforeDate === undefined || s.date < beforeDate) &&
        completedWorkingSets(s).length > 0
    )
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.updatedAtMs - b.updatedAtMs
    );

  const lastSet = eligibleSets.at(-1);
  if (!lastSet || !lastSet.templateId) {
    return active[0].id;
  }
  const lastIdx = byId.get(lastSet.templateId) ?? 0;
  return active[(lastIdx + 1) % active.length].id;
}

function shortPillTitle(name: string): string {
  const withoutParens = name.split(" (")[0].trim();
  const words = withoutParens.split(/\s+/);
  return words.length > 3 ? `${words.slice(0, 3).join(" ")}…` : withoutParens;
}

export function TrainingScreen({
  snapshot,
  data,
  uid,
  today,
  selectedDate,
  onDateChange
}: TrainingScreenProps) {
  const { showToast } = useToast();
  const profile = snapshot.profile!;
  const activeTemplates = useMemo(
    () =>
      [...snapshot.workoutTemplates]
        .filter((t) => !t.archivedAtMs)
        .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
    [snapshot.workoutTemplates]
  );

  const nextInRotationId = useMemo(
    () => resolveNextTemplateId(activeTemplates, snapshot.topSets, selectedDate),
    [activeTemplates, snapshot.topSets, selectedDate]
  );

  const loggedTemplateForDate = useMemo(() => {
    const match = snapshot.topSets.find(
      (s) =>
        s.date === selectedDate &&
        s.templateId &&
        activeTemplates.some((t) => t.id === s.templateId)
    );
    return match?.templateId ?? null;
  }, [snapshot.topSets, selectedDate, activeTemplates]);

  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(
    () => loggedTemplateForDate ?? nextInRotationId ?? activeTemplates[0]?.id ?? null
  );
  const [activeExIndex, setActiveExIndex] = useState(0);
  const [sessionSlotsByKey, setSessionSlotsByKey] = useState<
    Record<string, WorkoutTemplateSlot[]>
  >({});
  const [swapModal, setSwapModal] = useState<{
    open: boolean;
    mode: "swap" | "add";
  }>({ open: false, mode: "swap" });
  const [timerTrigger, setTimerTrigger] = useState(0);
  const [dateError, setDateError] = useState("");

  useEffect(() => {
    if (
      !selectedTemplateId ||
      !activeTemplates.some((t) => t.id === selectedTemplateId)
    ) {
      setSelectedTemplateId(
        loggedTemplateForDate ?? nextInRotationId ?? activeTemplates[0]?.id ?? null
      );
    }
  }, [activeTemplates, loggedTemplateForDate, nextInRotationId, selectedTemplateId]);

  const activeTemplate =
    activeTemplates.find((t) => t.id === selectedTemplateId) ??
    activeTemplates[0] ??
    null;

  const sessionKey = `${selectedDate}__${activeTemplate?.id ?? "custom"}`;
  const effectiveSlots: WorkoutTemplateSlot[] =
    sessionSlotsByKey[sessionKey] ?? activeTemplate?.exercises ?? [];

  const exerciseById = useMemo(
    () => new Map(snapshot.exercises.map((ex) => [ex.id, ex])),
    [snapshot.exercises]
  );

  const resolvedSlots = effectiveSlots.flatMap((slot) => {
    const ex = exerciseById.get(slot.exerciseId);
    return ex ? [{ exercise: ex, targetSets: slot.targetSets }] : [];
  });

  const safeIndex =
    resolvedSlots.length === 0
      ? 0
      : Math.min(activeExIndex, resolvedSlots.length - 1);
  const activeSlot = resolvedSlots[safeIndex] ?? null;

  const selectTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    setActiveExIndex(0);
  };

  const handleDateChange = (event: ChangeEvent<HTMLInputElement>) => {
    const val = event.target.value;
    if (!isLocalDate(val) || val > today) {
      setDateError("Vyber platný dátum najneskôr dnes.");
      return;
    }
    setDateError("");
    onDateChange(val);
    setActiveExIndex(0);
  };

  const applySlotChange = async (
    chosenExercise: Exercise,
    scope: SwapScope,
    mode: "swap" | "add"
  ) => {
    const baseSlots = [...effectiveSlots];
    let nextSlots: WorkoutTemplateSlot[];
    let nextIndex = safeIndex;

    if (mode === "swap" && baseSlots[safeIndex]) {
      nextSlots = baseSlots.map((slot, idx) =>
        idx === safeIndex
          ? { exerciseId: chosenExercise.id, targetSets: slot.targetSets }
          : slot
      );
    } else {
      nextSlots = [...baseSlots, { exerciseId: chosenExercise.id, targetSets: 3 }];
      nextIndex = nextSlots.length - 1;
    }

    if (scope === "save_template" && activeTemplate) {
      await data.saveWorkoutTemplate(uid, {
        ...activeTemplate,
        exercises: nextSlots,
        updatedAtMs: Date.now()
      });
      setSessionSlotsByKey((prev) => {
        const clone = { ...prev };
        delete clone[sessionKey];
        return clone;
      });
      showToast(
        mode === "swap"
          ? "Cvik vymenený a uložený do šablóny ✓"
          : "Cvik pridaný do šablóny ✓"
      );
    } else {
      setSessionSlotsByKey((prev) => ({ ...prev, [sessionKey]: nextSlots }));
      showToast(
        mode === "swap"
          ? "Cvik vymenený pre dnešný tréning"
          : "Cvik pridaný do dnešného tréningu"
      );
    }

    setActiveExIndex(nextIndex);
    setSwapModal({ open: false, mode: "swap" });
  };

  const createAndSelectExercise = async (
    name: string,
    muscleGroup: string,
    scope: SwapScope
  ) => {
    const slug = name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const newExercise: Exercise = {
      id: `${slug || "cvik"}-${Date.now().toString(36)}`,
      name: name.trim(),
      muscleGroup,
      repMin: 8,
      repMax: 12,
      isMain: true
    };
    await data.saveExercise(uid, newExercise);
    await applySlotChange(newExercise, scope, swapModal.mode);
  };

  return (
    <div className="screen">
      <header className="screen-header">
        <div>
          <h1>Tréning{activeTemplate ? ` · ${activeTemplate.name}` : ""}</h1>
          <p className="screen-subtitle">{formatDisplayDate(selectedDate)}</p>
        </div>
        <SyncBadge />
      </header>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <label htmlFor="workout-date-picker" style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}>
          <span>Dátum tréningu:</span>
          <input
            id="workout-date-picker"
            aria-label="Dátum tréningu"
            type="date"
            value={selectedDate}
            max={today}
            onChange={handleDateChange}
            style={{ width: "auto", padding: "6px 10px" }}
          />
        </label>
        {selectedDate !== today && (
          <button
            type="button"
            className="text-button"
            onClick={() => onDateChange(today)}
          >
            Späť na dnešok
          </button>
        )}
      </div>
      {dateError && (
        <div className="error" role="alert">
          {dateError}
        </div>
      )}

      {/* 1-Tap Template Picker */}
      <section aria-label="Šablóny tréningu" style={{ display: "grid", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span className="eyebrow" style={{ marginBottom: 0 }}>
            Šablóna (1 ťuk)
          </span>
          <button
            type="button"
            className="text-button"
            onClick={() => setSwapModal({ open: true, mode: "add" })}
          >
            + Pridať cvik
          </button>
        </div>

        <div className="horizontal-strip no-scrollbar">
          {activeTemplates.map((tpl) => {
            const isSelected = tpl.id === activeTemplate?.id;
            const isNext = tpl.id === nextInRotationId;
            return (
              <button
                key={tpl.id}
                type="button"
                className={`template-pill ${isSelected ? "active" : ""}`}
                onClick={() => selectTemplate(tpl.id)}
              >
                <span>{tpl.name}</span>
                {isNext && <span className="next-badge">Na rade</span>}
              </button>
            );
          })}
        </div>
      </section>

      {/* Exercise Switcher Pills + Auto Rest Timer */}
      <div className="exercise-bar-row">
        <div className="horizontal-strip no-scrollbar" style={{ flex: 1 }}>
          {resolvedSlots.map((slot, idx) => {
            const savedSet = snapshot.topSets.find(
              (s) =>
                s.date === selectedDate && s.exerciseId === slot.exercise.id
            );
            const completedCount = savedSet
              ? completedWorkingSets(savedSet).length
              : 0;
            const isAllDone =
              savedSet !== undefined &&
              completedCount >=
                (savedSet.sets?.length ?? slot.targetSets);
            return (
              <button
                key={`${slot.exercise.id}-${idx}`}
                type="button"
                className={`exercise-pill ${idx === safeIndex ? "active" : ""}`}
                onClick={() => setActiveExIndex(idx)}
              >
                {idx + 1}. {shortPillTitle(slot.exercise.name)}
                {isAllDone ? " ✓" : completedCount > 0 ? ` (${completedCount})` : ""}
              </button>
            );
          })}
        </div>

        <RestTimerPill restartTrigger={timerTrigger} />
      </div>

      {/* Active Exercise Card */}
      {activeSlot ? (
        <ExerciseSetTable
          exercise={activeSlot.exercise}
          targetSets={activeSlot.targetSets}
          selectedDate={selectedDate}
          templateId={activeTemplate?.id}
          phase={profile.phase}
          phaseStartedAtDate={profile.phaseStartedAtDate}
          topSets={snapshot.topSets}
          dailyEntries={snapshot.dailyEntries}
          data={data}
          uid={uid}
          onOpenSwap={() => setSwapModal({ open: true, mode: "swap" })}
          onSetCompleted={() => setTimerTrigger((n) => n + 1)}
        />
      ) : (
        <section className="card-glass panel">
          <h2>Žiadne cviky v šablóne</h2>
          <p style={{ color: "var(--muted)", fontSize: "0.84rem" }}>
            Pridaj do dnešného tréningu alebo šablóny svoj prvý cvik.
          </p>
          <button
            type="button"
            className="primary"
            onClick={() => setSwapModal({ open: true, mode: "add" })}
          >
            + Pridať cvik
          </button>
        </section>
      )}

      <ExerciseSwapSheet
        open={swapModal.open}
        mode={swapModal.mode}
        exercises={snapshot.exercises}
        currentExerciseId={
          swapModal.mode === "swap" ? activeSlot?.exercise.id : undefined
        }
        onClose={() => setSwapModal({ open: false, mode: "swap" })}
        onSelect={(ex, scope) => void applySlotChange(ex, scope, swapModal.mode)}
        onCreateAndSelect={createAndSelectExercise}
      />
    </div>
  );
}
