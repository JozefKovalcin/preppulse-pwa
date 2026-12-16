import { format, subDays } from "date-fns";
import { sk } from "date-fns/locale";
import { useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { evaluatePhaseCoach } from "../../domain/coachingEngine";
import {
  formatDisplayDate,
  fromLocalDate,
  isLocalDate,
  toLocalDate
} from "../../domain/date";
import { summarizePhasePerformance } from "../../domain/performance";
import {
  recommendedMacroRanges,
  resolveDailyEntryCalories,
  resolveTargetRateRange
} from "../../domain/phasePresets";
import type { DailyEntry, LocalDate } from "../../domain/types";
import { validateDailyEntry } from "../../domain/validation";
import type {
  TrackerDataSource,
  TrackerSnapshot
} from "../../data/trackerData";
import { DailyIntakeCard } from "../components/DailyIntakeCard";
import { LineChart } from "../components/LineChart";
import { PhaseCoachCard } from "../components/PhaseCoachCard";
import { dailyTargetForDate, sortTargetPeriodsAsc } from "../helpers";
import { buildWeightTrend } from "../insights";
import { SyncBadge } from "../ui/SyncBadge";
import { useToast } from "../ui/toastContext";

const compactLogQuery = "(width < 768px)";

function subscribeToLogLayout(onChange: () => void) {
  const query = window.matchMedia?.(compactLogQuery);
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}

function useLogDrawer() {
  return useSyncExternalStore(subscribeToLogLayout, () =>
    window.matchMedia?.(compactLogQuery).matches ?? false
  );
}

function currentTimestampMs(): number {
  return Date.now();
}

interface TodayScreenProps {
  snapshot: TrackerSnapshot;
  data: TrackerDataSource;
  uid: string;
  now: Date;
  selectedDate?: LocalDate;
  onDateChange?(date: LocalDate): void;
  onTraining(date: DailyEntry["date"]): void;
  onSettings(): void;
}

function parseOptionalInput(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed.replace(",", "."));
  return Number.isFinite(num) ? num : Number.NaN;
}

function formatRangeSubtitle(minPct: number, maxPct: number): string {
  const fmtVal = (v: number) => {
    const sign = v < 0 ? "−" : v > 0 ? "+" : "";
    return `${sign}${Math.abs(v).toLocaleString("sk-SK", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  };
  return `${fmtVal(minPct)} až ${fmtVal(maxPct)} %/týž.`;
}

export function TodayScreen(props: TodayScreenProps) {
  const { snapshot, now, selectedDate, onDateChange } = props;
  const today = toLocalDate(now);
  const [internalDate, setInternalDate] = useState<LocalDate>(today);
  const date = selectedDate ?? internalDate;
  const setDate = (next: LocalDate) => {
    setInternalDate(next);
    onDateChange?.(next);
  };
  const entry = snapshot.dailyEntries.find((item) => item.date === date);
  const syncKey = `${date}__${entry?.updatedAtMs ?? "empty"}__${entry?.weightKg ?? ""}__${entry?.calories ?? ""}`;

  return (
    <TodayScreenBody
      key={syncKey}
      {...props}
      today={today}
      date={date}
      setDate={setDate}
      entry={entry}
    />
  );
}

function TodayScreenBody({
  snapshot,
  data,
  uid,
  today,
  date,
  setDate,
  entry
}: TodayScreenProps & {
  today: LocalDate;
  date: LocalDate;
  setDate(next: LocalDate): void;
  entry: DailyEntry | undefined;
}) {
  const { showToast } = useToast();
  const profile = snapshot.profile!;
  const isToday = date === today;
  const useDrawer = useLogDrawer() && isToday;
  const logDrawer = useRef<HTMLDialogElement>(null);
  const weightTrend = useMemo(
    () => buildWeightTrend(snapshot.dailyEntries, today, 14),
    [snapshot.dailyEntries, today]
  );

  const [weightText, setWeightText] = useState(() =>
    entry?.weightKg !== undefined ? String(entry.weightKg) : ""
  );
  const [kcalText, setKcalText] = useState(() =>
    entry?.calories !== undefined ? String(entry.calories) : ""
  );
  const [pText, setPText] = useState(() =>
    entry?.proteinGrams !== undefined ? String(entry.proteinGrams) : ""
  );
  const [cText, setCText] = useState(() =>
    entry?.carbsGrams !== undefined ? String(entry.carbsGrams) : ""
  );
  const [fText, setFText] = useState(() =>
    entry?.fatGrams !== undefined ? String(entry.fatGrams) : ""
  );
  const [kcalAutoCalculated, setKcalAutoCalculated] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [drawerNotice, setDrawerNotice] = useState("");

  const updateMacroAndAutoKcal = (
    field: "p" | "c" | "f",
    nextVal: string
  ) => {
    const nextP = field === "p" ? nextVal : pText;
    const nextC = field === "c" ? nextVal : cText;
    const nextF = field === "f" ? nextVal : fText;
    if (field === "p") setPText(nextVal);
    if (field === "c") setCText(nextVal);
    if (field === "f") setFText(nextVal);

    const parsedP = parseOptionalInput(nextP);
    const parsedC = parseOptionalInput(nextC);
    const parsedF = parseOptionalInput(nextF);

    if (parsedP !== undefined || parsedC !== undefined || parsedF !== undefined) {
      const p = Number.isFinite(parsedP) ? parsedP! : 0;
      const c = Number.isFinite(parsedC) ? parsedC! : 0;
      const f = Number.isFinite(parsedF) ? parsedF! : 0;
      setKcalText(String(Math.round(p * 4 + c * 4 + f * 9)));
      setKcalAutoCalculated(true);
    } else if (kcalAutoCalculated) {
      setKcalText("");
      setKcalAutoCalculated(false);
    }
  };

  const previousDate = toLocalDate(subDays(fromLocalDate(date), 1));
  const previousEntry = snapshot.dailyEntries.find(
    (item) => item.date === previousDate
  );

  const copyYesterday = () => {
    if (!previousEntry) {
      const message = "Včerajší záznam zatiaľ neexistuje";
      if (useDrawer) setDrawerNotice(message);
      else showToast(message, "warning");
      return;
    }
    const prevKcal = resolveDailyEntryCalories(previousEntry);
    if (prevKcal !== undefined) {
      setKcalText(String(prevKcal));
      setKcalAutoCalculated(false);
    }
    if (previousEntry.proteinGrams !== undefined) {
      setPText(String(previousEntry.proteinGrams));
    }
    if (previousEntry.carbsGrams !== undefined) {
      setCText(String(previousEntry.carbsGrams));
    }
    if (previousEntry.fatGrams !== undefined) {
      setFText(String(previousEntry.fatGrams));
    }
    const message = "Skopírované včerajšie hodnoty";
    if (useDrawer) setDrawerNotice(message);
    else showToast(message);
  };

  const phasePerf = summarizePhasePerformance({
    sets: snapshot.topSets,
    dailyEntries: snapshot.dailyEntries,
    phase: profile.phase,
    phaseStartedAtDate: profile.phaseStartedAtDate,
    endDate: today
  });

  const rejectedDecisionDates = snapshot.recommendations
    .filter((rec) => rec.status === "rejected")
    .map((rec) =>
      rec.decidedAtMs !== undefined
        ? toLocalDate(new Date(rec.decidedAtMs))
        : rec.windowEnd
    );

  const latestAdaptiveTdee = sortTargetPeriodsAsc(
    snapshot.targets.filter(
      (t) => t.effectiveDate <= today && t.adaptiveTdeeKcal !== undefined
    )
  ).at(-1)?.adaptiveTdeeKcal;

  const coachEval = evaluatePhaseCoach({
    profile,
    entries: snapshot.dailyEntries,
    targets: snapshot.targets,
    rejectedDecisionDates,
    repeatedStrengthDecline: phasePerf.repeatedDeclineExerciseIds.length > 0,
    today,
    previousAdaptiveTdeeKcal: latestAdaptiveTdee
  });

  const alreadyDecided = snapshot.recommendations.some(
    (rec) =>
      rec.id === coachEval.id &&
      (rec.status === "accepted" || rec.status === "rejected")
  );

  const activeTargets = dailyTargetForDate(snapshot, date);
  const macroRanges = recommendedMacroRanges(
    profile, coachEval.avgWeight7Kg ?? profile.startingWeightKg, activeTargets.calories
  );
  const liveProtein = parseOptionalInput(pText);
  const liveCarbs = parseOptionalInput(cText);
  const liveFat = parseOptionalInput(fText);
  const liveCalories = resolveDailyEntryCalories({
    calories: parseOptionalInput(kcalText),
    proteinGrams: liveProtein,
    carbsGrams: liveCarbs,
    fatGrams: liveFat
  });

  const [minRate, maxRate] = resolveTargetRateRange(profile);
  const phaseTitle =
    profile.phase === "cut"
      ? "Cut"
      : profile.phase === "lean_bulk"
        ? "Lean Bulk"
        : "Maintenance";

  const coachCard = (
    <PhaseCoachCard
      profile={profile}
      evaluation={coachEval}
      alreadyDecided={alreadyDecided}
      today={today}
      data={data}
      uid={uid}
    />
  );

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const weightKg = parseOptionalInput(weightText);
    const explicitKcal = parseOptionalInput(kcalText);
    const proteinGrams = parseOptionalInput(pText);
    const carbsGrams = parseOptionalInput(cText);
    const fatGrams = parseOptionalInput(fText);
    const calories = resolveDailyEntryCalories({
      calories: explicitKcal !== undefined ? Math.round(explicitKcal) : undefined,
      proteinGrams,
      carbsGrams,
      fatGrams
    });

    const candidate: DailyEntry = {
      date,
      ...(weightKg !== undefined ? { weightKg } : {}),
      ...(calories !== undefined ? { calories } : {}),
      ...(proteinGrams !== undefined ? { proteinGrams } : {}),
      ...(carbsGrams !== undefined ? { carbsGrams } : {}),
      ...(fatGrams !== undefined ? { fatGrams } : {}),
      updatedAtMs: currentTimestampMs()
    };

    const nextErrors = validateDailyEntry(candidate);
    setErrors(nextErrors);
    if (nextErrors.length > 0) return;

    setSaving(true);
    try {
      await data.saveDailyEntry(uid, candidate);
      logDrawer.current?.close();
      showToast(isToday ? "Dnešný záznam uložený ✓" : "Záznam uložený ✓");
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Neznáma chyba.";
      setErrors([`Uloženie zlyhalo: ${msg}`]);
    } finally {
      setSaving(false);
    }
  };

  const logForm = (
      <form
        className="evening-form-card"
        onSubmit={(e) => void handleSave(e)}
        noValidate
      >
        <div className="form-card-head">
          <div>
            <span className="protocol-label">Manuálny vstup</span>
            <h2 id="today-log-title">{isToday ? "Rýchly večerný zápis" : "Upraviť záznam"}</h2>
          </div>
          <button
            type="button"
            className="secondary"
            onClick={copyYesterday}
          >
            ↺ Včerajšok
          </button>
          {useDrawer && (
            <button type="button" className="secondary log-close" aria-label="Zavrieť zápis"
              onClick={() => logDrawer.current?.close()}>
              ×
            </button>
          )}
        </div>

        <div className="today-date-row">
          <label htmlFor="today-date-picker" style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}>
            <span>Dátum:</span>
            <input
              id="today-date-picker"
              aria-label="Dátum záznamu"
              type="date"
              value={date}
              max={today}
              onChange={(e) => {
                if (isLocalDate(e.target.value) && e.target.value <= today) {
                  setDate(e.target.value);
                }
              }}
              style={{ width: "auto", padding: "6px 10px" }}
            />
          </label>
          {!isToday && (
            <button
              type="button"
              className="text-button"
              onClick={() => setDate(today)}
            >
              Späť na dnešok ({formatDisplayDate(today)})
            </button>
          )}
        </div>

        <div className="grid-2">
          <div style={{ display: "grid", gap: 6 }}>
            <label htmlFor="in-weight">Ranná váha</label>
            <div className="unit-input-wrap">
              <input
                id="in-weight"
                name="weightKg"
                type="number"
                step="0.1"
                min="25"
                max="400"
                placeholder="84.5"
                value={weightText}
                onChange={(e) => setWeightText(e.target.value)}
              />
              <span className="unit-suffix" aria-hidden="true">kg</span>
            </div>
          </div>

          <div style={{ display: "grid", gap: 6 }}>
            <label htmlFor="in-kcal">Kalórie spolu</label>
            <div className="unit-input-wrap">
              <input
                id="in-kcal"
                name="calories"
                type="number"
                step="10"
                min="400"
                max="10000"
                placeholder={String(activeTargets.calories)}
                value={kcalText}
                onChange={(e) => {
                  setKcalText(e.target.value);
                  setKcalAutoCalculated(false);
                }}
              />
              <span className="unit-suffix" aria-hidden="true">kcal</span>
            </div>
          </div>
        </div>

        <div className="grid-3">
          <div style={{ display: "grid", gap: 6 }}>
            <label htmlFor="in-p" className="label-p">Proteín</label>
            <div className="unit-input-wrap">
              <input
                id="in-p"
                name="proteinGrams"
                type="number"
                step="1"
                min="0"
                max="1000"
                placeholder={String(activeTargets.proteinGrams)}
                value={pText}
                onChange={(e) => updateMacroAndAutoKcal("p", e.target.value)}
              />
              <span className="unit-suffix" aria-hidden="true">g</span>
            </div>
          </div>

          <div style={{ display: "grid", gap: 6 }}>
            <label htmlFor="in-c" className="label-c">Sacharidy</label>
            <div className="unit-input-wrap">
              <input
                id="in-c"
                name="carbsGrams"
                type="number"
                step="1"
                min="0"
                max="1500"
                placeholder={String(Math.round(activeTargets.carbsGrams))}
                value={cText}
                onChange={(e) => updateMacroAndAutoKcal("c", e.target.value)}
              />
              <span className="unit-suffix" aria-hidden="true">g</span>
            </div>
          </div>

          <div style={{ display: "grid", gap: 6 }}>
            <label htmlFor="in-f" className="label-f">Tuky</label>
            <div className="unit-input-wrap">
              <input
                id="in-f"
                name="fatGrams"
                type="number"
                step="0.5"
                min="0"
                max="500"
                placeholder={String(activeTargets.fatGrams)}
                value={fText}
                onChange={(e) => updateMacroAndAutoKcal("f", e.target.value)}
              />
              <span className="unit-suffix" aria-hidden="true">g</span>
            </div>
          </div>
        </div>

        {useDrawer && drawerNotice && <p className="log-notice" role="status">{drawerNotice}</p>}

        {errors.length > 0 && (
          <div className="error" role="alert">
            {errors.map((item) => (
              <div key={item}>{item}</div>
            ))}
          </div>
        )}

        <button className="primary" type="submit" disabled={saving}>
          {saving ? "Ukladám…" : isToday ? "Uložiť dnešný záznam" : "Uložiť záznam"}
        </button>
      </form>
  );

  const logDate = fromLocalDate(date);
  return (
    <div className="screen today-screen">
      <header className="today-masthead">
        <div>
          <p className="protocol-label">
            <strong>PrepPulse</strong> <span aria-hidden="true">//</span> Vedecký protokol{" "}
            <span aria-hidden="true">//</span> {phaseTitle} ({formatRangeSubtitle(minRate, maxRate)})
          </p>
          <h1>
            {!isToday && "Záznam · "}
            {format(logDate, "EEEE, d. MMMM", { locale: sk })}
            {" "}<em>{format(logDate, "yyyy")}</em>
          </h1>
        </div>
        <SyncBadge />
      </header>

      <div className={isToday ? "today-layout" : "today-history"}>
        {isToday && (
          <div className="today-instrument">
            {coachEval.tone === "red" && coachCard}
            <DailyIntakeCard
              targets={activeTargets}
              liveCalories={liveCalories}
              liveProtein={liveProtein}
              liveCarbs={liveCarbs}
              liveFat={liveFat}
              adaptiveTdee={coachEval.adaptiveTdee}
              proteinNote={macroRanges.proteinBasisLabel}
              fatNote={macroRanges.fatBasisLabel}
            />
            {coachEval.tone !== "red" && coachCard}
            <LineChart title="Trend hmotnosti" subtitle="Posledných 14 dní" ariaLabel="Graf hmotnosti"
              unit=" kg" compact secondaryLabel="Priemer z max. 7 vážení" {...weightTrend} />
          </div>
        )}
        {useDrawer ? (
          <>
            <div className="today-log-trigger">
              <button type="button" className="primary" aria-haspopup="dialog"
                onClick={() => {
                  setDrawerNotice("");
                  logDrawer.current?.showModal();
                }}>
                + Zapísať dnešný deň
              </button>
            </div>
            <dialog className="today-log-drawer" ref={logDrawer} aria-labelledby="today-log-title"
              onClick={(event) => {
                if (event.target === event.currentTarget) logDrawer.current?.close();
              }}>
              {logForm}
            </dialog>
          </>
        ) : logForm}
      </div>
    </div>
  );
}
