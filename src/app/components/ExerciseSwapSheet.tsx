import { useState } from "react";
import type { Exercise } from "../../domain/types";
import {
  exerciseMatchesSearch,
  sortExercisesByGroupAndName
} from "../exercises";

export type SwapScope = "today_only" | "save_template";

interface ExerciseSwapSheetProps {
  open: boolean;
  mode: "swap" | "add";
  exercises: Exercise[];
  currentExerciseId?: string;
  onClose(): void;
  onSelect(exercise: Exercise, scope: SwapScope): void;
  onCreateAndSelect(name: string, muscleGroup: string, scope: SwapScope): Promise<void>;
}

export function ExerciseSwapSheet({
  open,
  mode,
  exercises,
  currentExerciseId,
  onClose,
  onSelect,
  onCreateAndSelect
}: ExerciseSwapSheetProps) {
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("Všetko");
  const [scope, setScope] = useState<SwapScope>("today_only");
  const [creating, setCreating] = useState(false);

  if (!open) return null;

  const activeCatalog = sortExercisesByGroupAndName(
    exercises.filter((ex) => !ex.archivedAtMs)
  );
  const groups = [
    "Všetko",
    ...Array.from(new Set(activeCatalog.map((ex) => ex.muscleGroup))).sort((a, b) =>
      a.localeCompare(b, "sk")
    )
  ];

  const filtered = activeCatalog.filter(
    (ex) =>
      (scope === "save_template" || ex.id !== currentExerciseId) &&
      (group === "Všetko" || ex.muscleGroup === group) &&
      exerciseMatchesSearch(ex, search)
  );

  const trimmedQuery = search.trim();
  const canQuickCreate =
    trimmedQuery.length >= 2 &&
    !activeCatalog.some(
      (ex) => ex.name.toLocaleLowerCase("sk") === trimmedQuery.toLocaleLowerCase("sk")
    );

  const handleQuickCreate = async () => {
    if (!trimmedQuery || creating) return;
    setCreating(true);
    try {
      const targetGroup = group === "Všetko" ? "Iné" : group;
      await onCreateAndSelect(trimmedQuery, targetGroup, scope);
      setSearch("");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      className="modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={mode === "swap" ? "Vymeniť cvik" : "Pridať cvik"}
        className="modal-sheet"
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <div>
            <h3 style={{ fontSize: "1.02rem" }}>
              {mode === "swap" ? "Vymeniť cvik" : "Pridať cvik do tréningu"}
            </h3>
            <small>
              {mode === "swap"
                ? "Vyber alternatívu pre aktuálny slot"
                : "Vyhľadaj alebo vytvor cvik"}
            </small>
          </div>
          <button
            type="button"
            className="secondary"
            aria-label="Zavrieť výber cviku"
            style={{ width: 44, padding: 0 }}
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="segmented-group" role="group" aria-label="Rozsah zmeny cviku">
          <button
            type="button"
            className={scope === "today_only" ? "active" : ""}
            onClick={() => setScope("today_only")}
          >
            Iba dnes
          </button>
          <button
            type="button"
            className={scope === "save_template" ? "active" : ""}
            onClick={() => setScope("save_template")}
          >
            Uložiť aj do šablóny
          </button>
        </div>

        <input
          type="search"
          aria-label="Hľadať cvik"
          placeholder="Hľadaj cvik (tlaky, kladka, drep)..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <div className="horizontal-strip no-scrollbar" role="group" aria-label="Filtrovať podľa partie">
          {groups.map((g) => (
            <button
              key={g}
              type="button"
              className={group === g ? "primary" : "secondary"}
              style={{ padding: "7px 12px", fontSize: "0.75rem", flexShrink: 0 }}
              onClick={() => setGroup(g)}
            >
              {g}
            </button>
          ))}
        </div>

        <div className="swap-list">
          {filtered.map((item) => (
            <div key={item.id} className="swap-item">
              <div>
                <strong style={{ display: "block", fontSize: "0.84rem", color: "var(--text-strong)" }}>
                  {item.name}
                </strong>
                <small>
                  {item.muscleGroup} · Cieľ {item.repMin}–{item.repMax} opak.
                </small>
              </div>
              <button
                type="button"
                className="primary"
                style={{ padding: "8px 13px", fontSize: "0.76rem", flexShrink: 0 }}
                onClick={() => {
                  setSearch("");
                  onSelect(item, scope);
                }}
              >
                Vybrať
              </button>
            </div>
          ))}

          {filtered.length === 0 && (
            <p style={{ fontSize: "0.8rem", color: "var(--muted)", textAlign: "center", padding: "12px 0", margin: 0 }}>
              Žiadny existujúci cvik nezodpovedá hľadaniu.
            </p>
          )}

          {canQuickCreate && (
            <button
              type="button"
              className="secondary"
              disabled={creating}
              onClick={() => void handleQuickCreate()}
            >
              + Vytvoriť nový cvik „{trimmedQuery}“
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
