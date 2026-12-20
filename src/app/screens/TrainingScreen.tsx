import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { formatDisplayDate, isLocalDate } from "../../domain/date";
import { completedWorkingSets } from "../../domain/performance";
import type {
  Exercise,
  LocalDate,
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
import { resolveNextTemplateId } from "../exercises";
import { MobileHeaderTools } from "../ui/ThemeToggle";
import { useToast } from "../ui/toastContext";

function currentTimestampMs(): number {
  return Date.now();
}

interface TrainingScreenProps {
  snapshot: TrackerSnapshot;
  data: TrackerDataSource;
  uid: string;
  today: LocalDate;
  selectedDate: LocalDate;
  onDateChange(value: LocalDate): void;
  onSwitchDayToTraining?(value: LocalDate): void;
  onManageTemplates?(): void;
}

function revealPill(button: HTMLButtonElement | null) {
  const strip = button?.parentElement;
  if (!button || !strip) return;

  const pill = button.getBoundingClientRect();
  const viewport = strip.getBoundingClientRect();

  if (strip.scrollWidth > strip.clientWidth) {
    if (pill.left < viewport.left) {
      strip.scrollLeft += pill.left - viewport.left;
    } else if (pill.right > viewport.right) {
      strip.scrollLeft += pill.right - viewport.right;
    }
  }

  if (strip.scrollHeight > strip.clientHeight) {
    if (pill.top < viewport.top) {
      strip.scrollTop += pill.top - viewport.top - 8;
    } else if (pill.bottom > viewport.bottom) {
      strip.scrollTop += pill.bottom - viewport.bottom + 8;
    }
  }
}

export function TrainingScreen({
  snapshot,
  data,
  uid,
  today,
  selectedDate,
  onDateChange,
  onManageTemplates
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

  const resolvedSelectedId =
    selectedTemplateId && activeTemplates.some((t) => t.id === selectedTemplateId)
      ? selectedTemplateId
      : loggedTemplateForDate ?? nextInRotationId ?? activeTemplates[0]?.id ?? null;

  const activeTemplate =
    activeTemplates.find((t) => t.id === resolvedSelectedId) ??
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
  const selectedTemplateButton = useRef<HTMLButtonElement>(null);
  const selectedExerciseButton = useRef<HTMLButtonElement>(null);
  const activeExerciseId = activeSlot?.exercise.id;

  useEffect(() => {
    revealPill(selectedTemplateButton.current);
  }, [resolvedSelectedId]);

  useEffect(() => {
    revealPill(selectedExerciseButton.current);
  }, [activeExerciseId, safeIndex]);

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
        updatedAtMs: currentTimestampMs()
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
      id: `${slug || "cvik"}-${currentTimestampMs().toString(36)}`,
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
    <div className="screen training-screen">
      <header className="screen-header">
        <div>
          <h1>Tréning{activeTemplate ? ` · ${activeTemplate.name}` : ""}</h1>
          <p className="screen-subtitle mono">{formatDisplayDate(selectedDate)}</p>
        </div>
        <MobileHeaderTools />
      </header>

      <div className="training-date-row">
        <label htmlFor="workout-date-picker" className="training-date-label">
          <span>Dátum tréningu</span>
          <input
            id="workout-date-picker"
            aria-label="Dátum tréningu"
            type="date"
            className="mono"
            value={selectedDate}
            max={today}
            onChange={handleDateChange}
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
      <section aria-label="Šablóny tréningu" className="training-picker">
        <div className="exercise-bar-row">
          <span className="section-kicker" style={{ marginBottom: 0 }}>
            Šablóny
          </span>
        </div>

        <div className="horizontal-strip">
          {activeTemplates.map((tpl) => {
            const isSelected = tpl.id === activeTemplate?.id;
            const isNext = tpl.id === nextInRotationId;
            return (
              <button
                key={tpl.id}
                type="button"
                className={`template-pill ${isSelected ? "active" : ""}`}
                aria-pressed={isSelected}
                ref={isSelected ? selectedTemplateButton : undefined}
                onFocus={(event) => revealPill(event.currentTarget)}
                onClick={() => selectTemplate(tpl.id)}
              >
                <span>{tpl.name}</span>
                {isNext && <span className="next-badge">Na rade</span>}
              </button>
            );
          })}
          {onManageTemplates && (
            <button
              type="button"
              className="template-pill"
              onFocus={(event) => revealPill(event.currentTarget)}
              onClick={onManageTemplates}
            >
              <span>+ Šablóny</span>
            </button>
          )}
        </div>
      </section>

      {activeSlot ? (
        <section className="training-picker" aria-label="Výber cviku">
          <div className="exercise-bar-row">
            <span className="exercise-position">
              Cvik <span className="mono">{safeIndex + 1}</span> z{" "}
              <span className="mono">{resolvedSlots.length}</span>
            </span>
            <div className="exercise-bar-tools">
              <button
                type="button"
                className="text-button add-exercise-inline-btn"
                onClick={() => setSwapModal({ open: true, mode: "add" })}
              >
                + Pridať cvik
              </button>
              <RestTimerPill restartTrigger={timerTrigger} />
            </div>
          </div>

          <div className="training-workspace">
            <div
              className="horizontal-strip exercise-list-strip"
              role="group"
              aria-label="Cviky tréningu"
            >
              {resolvedSlots.map((slot, idx) => {
                const savedSet = snapshot.topSets.find(
                  (s) =>
                    s.date === selectedDate && s.exerciseId === slot.exercise.id
                );
                const completedCount = savedSet
                  ? completedWorkingSets(savedSet).length
                  : 0;
                const expectedTotal = Math.max(
                  savedSet?.sets?.length ?? 0,
                  slot.targetSets
                );
                const isAllDone =
                  savedSet !== undefined && completedCount >= expectedTotal;
                const isSelected = idx === safeIndex;
                return (
                  <button
                    key={`${slot.exercise.id}-${idx}`}
                    type="button"
                    className={`exercise-pill ${isSelected ? "active" : ""}`}
                    aria-pressed={isSelected}
                    ref={isSelected ? selectedExerciseButton : undefined}
                    onFocus={(event) => revealPill(event.currentTarget)}
                    onClick={() => setActiveExIndex(idx)}
                  >
                    <span className="mono">{idx + 1}.</span>{" "}
                    <span className="exercise-pill-name">{slot.exercise.name}</span>
                    {isAllDone ? (
                      " ✓"
                    ) : completedCount > 0 ? (
                      <>
                        {" "}
                        (<span className="mono">{completedCount}</span>)
                      </>
                    ) : (
                      ""
                    )}
                  </button>
                );
              })}
            </div>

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
          </div>
        </section>
      ) : (
        <section className="surface-card panel section-stack">
          <h2>Žiadne cviky v šablóne</h2>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.875rem", margin: 0 }}>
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
