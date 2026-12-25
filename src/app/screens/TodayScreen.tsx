import { format, subDays } from "date-fns";
import { sk } from "date-fns/locale";
import { useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { evaluatePhaseCoach } from "../../domain/coachingEngine";
import { evaluateEarlyCoachSignal } from "../../domain/earlyCoachSignal";
import {
  formatSlovakDate,
  fromLocalDate,
  isLocalDate,
  toLocalDate
} from "../../domain/date";
import { summarizePhasePerformance } from "../../domain/performance";
import {
  formatSignedRateBoundSk,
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
import { DayStrip } from "../components/DayStrip";
import { LineChart } from "../components/LineChart";
import { PhaseCoachCard } from "../components/PhaseCoachCard";
import { dailyTargetForDate, sortTargetPeriodsAsc } from "../helpers";
import {
  buildWeightTrendWindow,
  describeNextCoachCheckIn,
  resolvePhaseTrendStartDate,
  summarizePeriodNutrition
} from "../insights";
import { MobileHeaderTools } from "../ui/ThemeToggle";
import { useToast } from "../ui/toastContext";

const compactLogQuery = "(width < 768px)";

type TodayTrendRange = "7d" | "14d" | "phase" | "custom";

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

export function TodayScreen(props: TodayScreenProps) {
  const { snapshot, now, selectedDate, onDateChange } = props;
  const today = toLocalDate(now);
  const [internalDate, setInternalDate] = useState<LocalDate>(today);
  const date = selectedDate ?? internalDate;
  const setDate = (next: LocalDate) => {
    setInternalDate(next);
    onDateChange?.(next);
  };
  const [trendRange, setTrendRange] = useState<TodayTrendRange>("14d");
  const defaultCustomFrom = toLocalDate(subDays(fromLocalDate(today), 29));
  const [customFrom, setCustomFrom] = useState<string>(defaultCustomFrom);
  const [customTo, setCustomTo] = useState<string>(today);

  const entry = snapshot.dailyEntries.find((item) => item.date === date);
  const syncKey = `${date}__${entry?.updatedAtMs ?? "empty"}__${entry?.weightKg ?? ""}__${entry?.calories ?? ""}`;
  const profile = snapshot.profile!;
  const isToday = date === today;
  const logDate = fromLocalDate(date);
  const [minRate, maxRate] = resolveTargetRateRange(profile);
  const phaseTitle =
    profile.phase === "cut"
      ? "Cut"
      : profile.phase === "lean_bulk"
        ? "Lean Bulk"
        : "Maintenance";

  const loggedDates = useMemo(() => {
    const next = new Set<LocalDate>();
    for (const item of snapshot.dailyEntries) {
      if (item.weightKg !== undefined || resolveDailyEntryCalories(item) !== undefined) {
        next.add(item.date);
      }
    }
    return next;
  }, [snapshot.dailyEntries]);

  return (
    <div className="screen today-screen">
      <header className="today-masthead">
        <div>
          <h1>
            {!isToday && "Záznam · "}
            {format(logDate, "EEEE, d. MMMM yyyy", { locale: sk })}
          </h1>
          <p className="today-phase-sub">
            {phaseTitle} (<span className="mono">{formatSignedRateBoundSk(minRate)}</span>{" "}
            až <span className="mono">{formatSignedRateBoundSk(maxRate)} %</span> / týž.)
          </p>
        </div>
        <MobileHeaderTools />
      </header>

      <DayStrip
        today={today}
        selectedDate={date}
        onSelectDate={setDate}
        loggedDates={loggedDates}
        inputId="today-date-picker"
        inputLabel="Dátum záznamu"
        loggedAriaSuffix="záznam uložený"
        emptyAriaSuffix="bez záznamu"
      />

      <TodayScreenBody
        key={syncKey}
        {...props}
        today={today}
        date={date}
        entry={entry}
        trendRange={trendRange}
        setTrendRange={setTrendRange}
        customFrom={customFrom}
        setCustomFrom={setCustomFrom}
        customTo={customTo}
        setCustomTo={setCustomTo}
      />
    </div>
  );
}

function TodayScreenBody({
  snapshot,
  data,
  uid,
  today,
  date,
  entry,
  trendRange,
  setTrendRange,
  customFrom,
  setCustomFrom,
  customTo,
  setCustomTo
}: TodayScreenProps & {
  today: LocalDate;
  date: LocalDate;
  entry: DailyEntry | undefined;
  trendRange: TodayTrendRange;
  setTrendRange(next: TodayTrendRange): void;
  customFrom: string;
  setCustomFrom(next: string): void;
  customTo: string;
  setCustomTo(next: string): void;
}) {
  const { showToast } = useToast();
  const profile = snapshot.profile!;
  const isToday = date === today;
  const useDrawer = useLogDrawer() && isToday;
  const logDrawer = useRef<HTMLDialogElement>(null);

  const phaseTabLabel =
    profile.phase === "cut"
      ? "Cut"
      : profile.phase === "lean_bulk"
        ? "Bulk"
        : "Fáza";

  const { trendStart, trendEnd, trendSubtitle } = useMemo(() => {
    if (trendRange === "7d") {
      return {
        trendStart: toLocalDate(subDays(fromLocalDate(today), 6)),
        trendEnd: today,
        trendSubtitle: "Posledných 7 dní"
      };
    }
    if (trendRange === "14d") {
      return {
        trendStart: toLocalDate(subDays(fromLocalDate(today), 13)),
        trendEnd: today,
        trendSubtitle: "Posledných 14 dní"
      };
    }
    if (trendRange === "phase") {
      const phaseStart = resolvePhaseTrendStartDate(
        snapshot.dailyEntries,
        profile.phaseStartedAtDate,
        today
      );
      return {
        trendStart: phaseStart,
        trendEnd: today,
        trendSubtitle: phaseStart
          ? `${phaseTabLabel} · od ${formatSlovakDate(phaseStart)}`
          : `Fáza ${phaseTabLabel}`
      };
    }
    const validTo = isLocalDate(customTo) && customTo <= today ? customTo : today;
    const fallbackFrom = toLocalDate(subDays(fromLocalDate(validTo), 29));
    const rawFrom = isLocalDate(customFrom) ? customFrom : fallbackFrom;
    const clampedFrom = rawFrom <= validTo ? rawFrom : validTo;
    return {
      trendStart: clampedFrom,
      trendEnd: validTo,
      trendSubtitle: `${formatSlovakDate(clampedFrom)} – ${formatSlovakDate(validTo)}`
    };
  }, [
    trendRange,
    today,
    snapshot.dailyEntries,
    profile.phaseStartedAtDate,
    phaseTabLabel,
    customFrom,
    customTo
  ]);

  const weightTrend = useMemo(
    () => buildWeightTrendWindow(snapshot.dailyEntries, trendStart, trendEnd),
    [snapshot.dailyEntries, trendStart, trendEnd]
  );

  const periodNutrition = useMemo(
    () => summarizePeriodNutrition(snapshot.dailyEntries, trendStart, trendEnd),
    [snapshot.dailyEntries, trendStart, trendEnd]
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
  const [kcalSource, setKcalSource] = useState<"manual" | "auto">(() =>
    entry?.calories !== undefined ? "manual" : "auto"
  );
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

    if (kcalSource !== "auto") {
      return;
    }

    const parsedP = parseOptionalInput(nextP);
    const parsedC = parseOptionalInput(nextC);
    const parsedF = parseOptionalInput(nextF);

    if (parsedP !== undefined || parsedC !== undefined || parsedF !== undefined) {
      const p = Number.isFinite(parsedP) ? parsedP! : 0;
      const c = Number.isFinite(parsedC) ? parsedC! : 0;
      const f = Number.isFinite(parsedF) ? parsedF! : 0;
      setKcalText(String(Math.round(p * 4 + c * 4 + f * 9)));
    } else {
      setKcalText("");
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
      setKcalSource("manual");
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
  const nextCheckIn = describeNextCoachCheckIn({
    evaluation: coachEval,
    entries: snapshot.dailyEntries,
    targets: snapshot.targets,
    rejectedDecisionDates,
    alreadyDecided,
    today
  });

  const earlySignal = evaluateEarlyCoachSignal({
    profile,
    entries: snapshot.dailyEntries,
    targets: snapshot.targets,
    activeCalories: activeTargets.calories,
    rejectedDecisionDates,
    repeatedStrengthDecline: phasePerf.repeatedDeclineExerciseIds.length > 0,
    today,
    evaluation: coachEval,
    nextCheckInDaysRemaining: nextCheckIn.daysRemaining,
    previousAdaptiveTdeeKcal: latestAdaptiveTdee
  });

  const liveProtein = parseOptionalInput(pText);
  const liveCarbs = parseOptionalInput(cText);
  const liveFat = parseOptionalInput(fText);
  const manualKcalParsed = parseOptionalInput(kcalText);
  const hasAnyMacro =
    (liveProtein !== undefined && Number.isFinite(liveProtein)) ||
    (liveCarbs !== undefined && Number.isFinite(liveCarbs)) ||
    (liveFat !== undefined && Number.isFinite(liveFat));
  const macroDerivedKcal = hasAnyMacro
    ? Math.round(
        (Number.isFinite(liveProtein) ? liveProtein! : 0) * 4 +
          (Number.isFinite(liveCarbs) ? liveCarbs! : 0) * 4 +
          (Number.isFinite(liveFat) ? liveFat! : 0) * 9
      )
    : undefined;
  const showMacroKcalHint =
    kcalSource === "manual" &&
    manualKcalParsed !== undefined &&
    Number.isFinite(manualKcalParsed) &&
    macroDerivedKcal !== undefined &&
    macroDerivedKcal > 0 &&
    Math.round(manualKcalParsed) !== macroDerivedKcal;
  const liveCalories = resolveDailyEntryCalories({
    calories: manualKcalParsed,
    proteinGrams: liveProtein,
    carbsGrams: liveCarbs,
    fatGrams: liveFat
  });

  const coachCard = (
    <PhaseCoachCard
      profile={profile}
      evaluation={coachEval}
      earlySignal={earlySignal}
      activeCalories={activeTargets.calories}
      nextCheckInLabel={nextCheckIn.label}
      alreadyDecided={alreadyDecided}
      today={today}
      data={data}
      uid={uid}
    />
  );

  const trendRangeOptions: Array<[TodayTrendRange, string]> = [
    ["7d", "7D"],
    ["14d", "14D"],
    ["phase", phaseTabLabel],
    ["custom", "Vlastné"]
  ];

  const chartRangeControls = (
    <div className="trend-range-controls">
      <div
        className="segmented-group trend-range-group"
        role="group"
        aria-label="Obdobie trendu hmotnosti"
      >
        {trendRangeOptions.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={trendRange === id}
            className={trendRange === id ? "active-range" : ""}
            onClick={() => setTrendRange(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {trendRange === "custom" && (
        <div className="trend-custom-dates">
          <label htmlFor="trend-date-from">
            <span>Od</span>
            <input
              id="trend-date-from"
              type="date"
              className="mono"
              value={customFrom}
              max={isLocalDate(customTo) && customTo <= today ? customTo : today}
              onChange={(e) => setCustomFrom(e.target.value)}
            />
          </label>
          <label htmlFor="trend-date-to">
            <span>Do</span>
            <input
              id="trend-date-to"
              type="date"
              className="mono"
              value={customTo}
              min={isLocalDate(customFrom) ? customFrom : undefined}
              max={today}
              onChange={(e) => setCustomTo(e.target.value)}
            />
          </label>
        </div>
      )}
    </div>
  );

  const fmtAvg = (val: number | null, suffix: string) =>
    val !== null ? `${val.toLocaleString("sk-SK")} ${suffix}` : "—";

  const chartPeriodFooter = (
    <div
      className="trend-period-averages"
      data-testid="period-nutrition-summary"
    >
      <span className="trend-averages-label">Priemer za obdobie</span>
      <div className="trend-averages-values">
        <span>
          <strong className="mono">{fmtAvg(periodNutrition.calories, "kcal")}</strong>
        </span>
        <span>
          P <strong className="mono">{fmtAvg(periodNutrition.proteinGrams, "g")}</strong>
        </span>
        <span>
          S <strong className="mono">{fmtAvg(periodNutrition.carbsGrams, "g")}</strong>
        </span>
        <span>
          T <strong className="mono">{fmtAvg(periodNutrition.fatGrams, "g")}</strong>
        </span>
      </div>
    </div>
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
      className="surface-card today-block evening-form-card"
      onSubmit={(e) => void handleSave(e)}
      noValidate
    >
      <div className="form-card-head">
        <h2 id="today-log-title">
          {isToday ? "Večerný zápis" : "Upraviť záznam"}
        </h2>
        <div className="form-card-actions">
          <button
            type="button"
            className="secondary"
            onClick={copyYesterday}
          >
            ↺ Včerajšok
          </button>
          {useDrawer && (
            <button
              type="button"
              className="secondary log-close"
              aria-label="Zavrieť zápis"
              onClick={() => logDrawer.current?.close()}
            >
              ×
            </button>
          )}
        </div>
      </div>

      <div className="grid-2">
        <div className="today-field">
          <label htmlFor="in-weight">Ranná váha</label>
          <div className="unit-input-wrap">
            <input
              id="in-weight"
              name="weightKg"
              type="number"
              step="0.1"
              min="25"
              max="400"
              placeholder="84,5"
              value={weightText}
              onChange={(e) => setWeightText(e.target.value)}
            />
            <span className="unit-suffix" aria-hidden="true">kg</span>
          </div>
        </div>

        <div className="today-field">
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
                const nextVal = e.target.value;
                setKcalText(nextVal);
                setKcalSource(nextVal.trim() === "" ? "auto" : "manual");
              }}
            />
            <span className="unit-suffix" aria-hidden="true">kcal</span>
          </div>
          {showMacroKcalHint && macroDerivedKcal !== undefined && (
            <div className="macro-kcal-hint">
              <span>
                Z makier:{" "}
                <strong className="mono">
                  {macroDerivedKcal.toLocaleString("sk-SK")} kcal
                </strong>
              </span>
              <button
                type="button"
                className="macro-kcal-apply"
                onClick={() => {
                  setKcalText(String(macroDerivedKcal));
                  setKcalSource("auto");
                }}
              >
                Použiť
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid-3">
        <div className="today-field">
          <label htmlFor="in-p">Proteín</label>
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

        <div className="today-field">
          <label htmlFor="in-c">Sacharidy</label>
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

        <div className="today-field">
          <label htmlFor="in-f">Tuky</label>
          <div className="unit-input-wrap">
            <input
              id="in-f"
              name="fatGrams"
              type="number"
              step="0.5"
              min="0"
              max="500"
              placeholder={activeTargets.fatGrams.toLocaleString("sk-SK", {
                maximumFractionDigits: 1
              })}
              value={fText}
              onChange={(e) => updateMacroAndAutoKcal("f", e.target.value)}
            />
            <span className="unit-suffix" aria-hidden="true">g</span>
          </div>
        </div>
      </div>

      {useDrawer && drawerNotice && (
        <p className="log-notice" role="status">
          {drawerNotice}
        </p>
      )}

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

  return (
    <div className="today-layout">
      <div className="today-instrument">
        {isToday && coachEval.tone === "red" && coachCard}
        <DailyIntakeCard
          targets={activeTargets}
          liveCalories={liveCalories}
          liveProtein={liveProtein}
          liveCarbs={liveCarbs}
          liveFat={liveFat}
          adaptiveTdee={coachEval.adaptiveTdee}
        />
        {isToday && coachEval.tone !== "red" && coachCard}
        {isToday && (
          <LineChart
            title="Trend hmotnosti"
            subtitle={trendSubtitle}
            ariaLabel="Graf hmotnosti"
            unit=" kg"
            compact
            secondaryLabel="Priemer z max. 7 vážení"
            headerControls={chartRangeControls}
            footerSlot={chartPeriodFooter}
            {...weightTrend}
          />
        )}
      </div>
      {useDrawer ? (
        <>
          <div className="today-log-trigger">
            <button
              type="button"
              className="primary"
              aria-haspopup="dialog"
              onClick={() => {
                setDrawerNotice("");
                logDrawer.current?.showModal();
              }}
            >
              + Zapísať dnešný deň
            </button>
          </div>
          <dialog
            className="today-log-drawer"
            ref={logDrawer}
            aria-labelledby="today-log-title"
            onClick={(event) => {
              if (event.target === event.currentTarget) {
                logDrawer.current?.close();
              }
            }}
          >
            {logForm}
          </dialog>
        </>
      ) : (
        logForm
      )}
    </div>
  );
}
