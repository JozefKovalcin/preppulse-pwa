import { useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { COACHING_ENGINE_VERSION } from "../../domain/coachingEngine";
import { formatSlovakDate } from "../../domain/date";
import { estimatePhaseInitialTargets } from "../../domain/nutrition";
import {
  defaultPresetForPhase,
  formatRateRangeSk,
  hasCustomTargetRateOverride,
  PHASE_PRESETS,
  presetsForPhase,
  resolveDailyEntryCalories,
  resolveTargetRateRange
} from "../../domain/phasePresets";
import type {
  DailyEntry,
  Exercise,
  LocalDate,
  MacroTargets,
  NutritionPhase,
  PhasePresetId,
  TargetPeriod,
  ThemePreference,
  TrackerProfile,
  WorkoutTemplate
} from "../../domain/types";
import { validateTrackerProfile } from "../../domain/validation";
import { DEMO_STORAGE_KEY } from "../../data/demoData";
import {
  exportDailyEntriesCsv,
  parsePrepPilotCsv,
  parsePrepPilotHtml
} from "../../data/preppilotImport";
import type {
  TrackerDataSource,
  TrackerSnapshot
} from "../../data/trackerData";
import type { Mode } from "../appTypes";
import { sortExercisesByGroupAndName } from "../exercises";
import { resolveEffectiveTheme } from "../theme";
import { MobileHeaderTools } from "../ui/ThemeToggle";
import { useToast } from "../ui/toastContext";

function currentTimestampMs(): number {
  return Date.now();
}

interface ProfileScreenProps {
  snapshot: TrackerSnapshot;
  data: TrackerDataSource;
  uid: string;
  userEmail?: string | null;
  mode: Mode;
  today: LocalDate;
  theme: ThemePreference;
  onThemeChange(next: ThemePreference): void;
  onEditDay(date: LocalDate): void;
  onSignOut(): void;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function parseNum(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const val = Number(trimmed.replace(",", "."));
  return Number.isFinite(val) ? val : undefined;
}

export function ProfileScreen(props: ProfileScreenProps) {
  const p = props.snapshot.profile!;
  const profileSyncKey = [
    p.phase,
    p.preset,
    p.customTargetMinPct ?? "",
    p.customTargetMaxPct ?? "",
    p.dailyTargets.calories,
    p.dailyTargets.proteinGrams,
    p.dailyTargets.carbsGrams,
    p.dailyTargets.fatGrams,
    p.calorieFloorKcal,
    p.sexForEquation ?? "",
    p.ageYears ?? "",
    p.heightCm ?? "",
    p.bodyFatPercent ?? "",
    p.measuredRmrKcal ?? "",
    p.experienceYears ?? "",
    p.activityFactor ?? "",
    String(Boolean(p.waterFluctuation)),
    String(Boolean(p.redWarningSigns))
  ].join("|");

  return <ProfileScreenBody key={profileSyncKey} {...props} />;
}

function ProfileScreenBody({
  snapshot,
  data,
  uid,
  userEmail,
  mode,
  today,
  theme,
  onThemeChange,
  onEditDay,
  onSignOut
}: ProfileScreenProps) {
  const { showToast } = useToast();
  const profile = snapshot.profile!;

  const hasImportedCustomRate = hasCustomTargetRateOverride(profile);
  const [phase, setPhase] = useState<NutritionPhase>(profile.phase);
  const [preset, setPreset] = useState<PhasePresetId>(profile.preset);
  const [keepCustomRate, setKeepCustomRate] = useState<boolean>(
    hasImportedCustomRate
  );
  const [calories, setCalories] = useState(String(profile.dailyTargets.calories));
  const [protein, setProtein] = useState(String(profile.dailyTargets.proteinGrams));
  const [carbs, setCarbs] = useState(String(Math.round(profile.dailyTargets.carbsGrams)));
  const [fat, setFat] = useState(String(profile.dailyTargets.fatGrams));
  const [floor, setFloor] = useState(String(profile.calorieFloorKcal));
  const [sex, setSex] = useState(profile.sexForEquation ?? "");
  const [age, setAge] = useState(profile.ageYears !== undefined ? String(profile.ageYears) : "");
  const [height, setHeight] = useState(profile.heightCm !== undefined ? String(profile.heightCm) : "");
  const [bodyFat, setBodyFat] = useState(
    profile.bodyFatPercent !== undefined ? String(profile.bodyFatPercent) : ""
  );
  const [measuredRmr, setMeasuredRmr] = useState(
    profile.measuredRmrKcal !== undefined ? String(profile.measuredRmrKcal) : ""
  );
  const [experienceYears, setExperienceYears] = useState(
    profile.experienceYears !== undefined ? String(profile.experienceYears) : ""
  );
  const [activityFactor, setActivityFactor] = useState(
    String(profile.activityFactor ?? 1.55)
  );
  const [waterFluctuation, setWaterFluctuation] = useState(
    Boolean(profile.waterFluctuation)
  );
  const [redWarningSigns, setRedWarningSigns] = useState(
    Boolean(profile.redWarningSigns)
  );
  const [profileErrors, setProfileErrors] = useState<string[]>([]);
  const [savingProfile, setSavingProfile] = useState(false);

  // Template & Exercise management
  const [newTemplateName, setNewTemplateName] = useState("");
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editingTemplateName, setEditingTemplateName] = useState("");
  const [newExName, setNewExName] = useState("");
  const [newExGroup, setNewExGroup] = useState("Hrudník");
  const [confirmDeleteEntryDate, setConfirmDeleteEntryDate] =
    useState<LocalDate | null>(null);
  const [confirmDeleteTemplateId, setConfirmDeleteTemplateId] = useState<
    string | null
  >(null);
  const [showAllEntries, setShowAllEntries] = useState(false);
  const [importStatus, setImportStatus] = useState("");
  const [pendingImport, setPendingImport] = useState<
    | {
        kind: "html" | "csv";
        fileName: string;
        entries: DailyEntry[];
        profilePatch?: Partial<TrackerProfile>;
      }
    | {
        kind: "json";
        fileName: string;
        payload: unknown;
        recordCount: number;
      }
    | null
  >(null);

  const latestWeight =
    [...snapshot.dailyEntries]
      .filter((e) => e.weightKg !== undefined && e.date <= today)
      .sort((a, b) => a.date.localeCompare(b.date))
      .at(-1)?.weightKg ?? profile.startingWeightKg;

  const selectPhase = (nextPhase: NutritionPhase) => {
    setPhase(nextPhase);
    setKeepCustomRate(false);
    if (PHASE_PRESETS[preset]?.phase !== nextPhase) {
      setPreset(defaultPresetForPhase(nextPhase));
    }
  };

  const draftProfileForEstimate = useMemo<TrackerProfile>(
    () => ({
      ...profile,
      phase,
      preset,
      ...(keepCustomRate && phase === profile.phase
        ? {}
        : { customTargetMinPct: undefined, customTargetMaxPct: undefined }),
      calorieFloorKcal: parseNum(floor) ?? 1400,
      sexForEquation: sex === "male" || sex === "female" ? sex : undefined,
      ageYears: parseNum(age) !== undefined ? Math.round(parseNum(age)!) : undefined,
      heightCm: parseNum(height),
      bodyFatPercent: parseNum(bodyFat),
      measuredRmrKcal:
        parseNum(measuredRmr) !== undefined
          ? Math.round(parseNum(measuredRmr)!)
          : undefined,
      experienceYears: parseNum(experienceYears),
      activityFactor: parseNum(activityFactor) ?? 1.55
    }),
    [
      activityFactor,
      age,
      bodyFat,
      experienceYears,
      floor,
      height,
      keepCustomRate,
      measuredRmr,
      phase,
      preset,
      profile,
      sex
    ]
  );

  const initialEstimate = useMemo(
    () => estimatePhaseInitialTargets(draftProfileForEstimate, latestWeight),
    [draftProfileForEstimate, latestWeight]
  );

  const applyEstimatedTargetsToForm = () => {
    if (!initialEstimate) return;
    setCalories(String(initialEstimate.dailyTargets.calories));
    setProtein(String(initialEstimate.dailyTargets.proteinGrams));
    setCarbs(String(initialEstimate.dailyTargets.carbsGrams));
    setFat(String(initialEstimate.dailyTargets.fatGrams));
    showToast("Vypočítané ciele predvyplnené – potvrď uložením profilu");
  };

  const handleSaveProfile = async (event: FormEvent) => {
    event.preventDefault();
    const dailyTargets: MacroTargets = {
      calories: Math.round(parseNum(calories) ?? 0),
      proteinGrams: Math.round(parseNum(protein) ?? 0),
      carbsGrams: Math.max(0, Math.round(parseNum(carbs) ?? 0)),
      fatGrams: Math.round(parseNum(fat) ?? 0)
    };
    const phaseChanged = phase !== profile.phase;
    const clearCustomRate = phaseChanged || !keepCustomRate;
    const targetsChanged =
      dailyTargets.calories !== profile.dailyTargets.calories ||
      dailyTargets.proteinGrams !== profile.dailyTargets.proteinGrams ||
      dailyTargets.carbsGrams !== Math.round(profile.dailyTargets.carbsGrams) ||
      dailyTargets.fatGrams !== profile.dailyTargets.fatGrams;

    const nextProfile: TrackerProfile = {
      ...profile,
      schemaVersion: 3,
      phase,
      preset,
      phaseStartedAtDate: phaseChanged ? today : profile.phaseStartedAtDate,
      ...(clearCustomRate
        ? {
            customTargetMinPct: undefined,
            customTargetMaxPct: undefined
          }
        : {}),
      dailyTargets,
      calorieFloorKcal: Math.round(parseNum(floor) ?? 1400),
      waterFluctuation,
      redWarningSigns,
      sexForEquation: sex === "male" || sex === "female" ? sex : undefined,
      ageYears: parseNum(age) !== undefined ? Math.round(parseNum(age)!) : undefined,
      heightCm: parseNum(height),
      bodyFatPercent: parseNum(bodyFat),
      measuredRmrKcal:
        parseNum(measuredRmr) !== undefined
          ? Math.round(parseNum(measuredRmr)!)
          : undefined,
      experienceYears: parseNum(experienceYears),
      activityFactor: parseNum(activityFactor) ?? 1.55,
      trainingCalories: dailyTargets.calories,
      restCalories: dailyTargets.calories,
      proteinGrams: dailyTargets.proteinGrams,
      fatGrams: dailyTargets.fatGrams
    };

    const errs = validateTrackerProfile(nextProfile);
    setProfileErrors(errs);
    if (errs.length > 0) return;

    let nextTargetPeriod: TargetPeriod | undefined;
    if (phaseChanged || targetsChanged) {
      nextTargetPeriod = {
        id: `${today}-${currentTimestampMs().toString(36)}`,
        effectiveDate: today,
        daily: dailyTargets,
        phase,
        training: dailyTargets,
        rest: dailyTargets,
        reason: phaseChanged ? `Prepnutie fázy na ${phase}` : "Manuálna úprava cieľov",
        createdAtMs: currentTimestampMs(),
        engineVersion: COACHING_ENGINE_VERSION,
        configVersion: preset,
        averageCalories: dailyTargets.calories,
        source: phaseChanged ? "phase_switch" : "manual"
      };
    }

    setSavingProfile(true);
    try {
      await data.saveProfile(uid, nextProfile, nextTargetPeriod);
      showToast("Profil a nastavenia fázy uložené ✓");
    } catch (err) {
      setProfileErrors([
        err instanceof Error ? err.message : "Profil sa nepodarilo uložiť."
      ]);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleFileImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setImportStatus("");
    setPendingImport(null);
    try {
      const content = await file.text();
      const lower = file.name.toLowerCase();

      if (lower.endsWith(".html") || lower.endsWith(".htm") || content.includes("preppilot-portable")) {
        const parsed = parsePrepPilotHtml(content, today);
        setPendingImport({
          kind: "html",
          fileName: file.name,
          entries: parsed.entries,
          profilePatch: parsed.profilePatch
        });
      } else if (lower.endsWith(".csv")) {
        const parsed = parsePrepPilotCsv(content, today);
        setPendingImport({
          kind: "csv",
          fileName: file.name,
          entries: parsed.entries
        });
      } else {
        const payload = JSON.parse(content) as Record<string, unknown>;
        const recordCount = Array.isArray(payload.dailyEntries)
          ? payload.dailyEntries.length
          : 0;
        setPendingImport({
          kind: "json",
          fileName: file.name,
          payload,
          recordCount
        });
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : "Neznáma chyba.";
      setImportStatus(`Import zlyhal: ${detail}`);
      showToast(`Import zlyhal: ${detail}`, "error");
    } finally {
      event.target.value = "";
    }
  };

  const confirmPendingImport = async (importMode: "merge" | "replace" = "merge") => {
    if (!pendingImport) return;
    const current = pendingImport;
    setPendingImport(null);
    try {
      if (current.kind === "html") {
        const res = await data.mergeDailyEntries(
          uid,
          current.entries,
          current.profilePatch
        );
        const msg = `Importovaných ${res.imported} záznamov z PrepPilot HTML ✓`;
        setImportStatus(msg);
        showToast(msg);
      } else if (current.kind === "csv") {
        const res = await data.mergeDailyEntries(uid, current.entries);
        const msg = `Importovaných ${res.imported} záznamov z CSV ✓`;
        setImportStatus(msg);
        showToast(msg);
      } else if (current.kind === "json") {
        await data.importAll?.(uid, current.payload, { mode: importMode });
        const msg = "JSON záloha úspešne naimportovaná ✓";
        setImportStatus(msg);
        showToast(msg);
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : "Neznáma chyba.";
      setImportStatus(`Import zlyhal: ${detail}`);
      showToast(`Import zlyhal: ${detail}`, "error");
    }
  };

  const handleExportCsv = () => {
    const csv = exportDailyEntriesCsv(snapshot.dailyEntries);
    downloadBlob(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
      `preppulse-dennik-${today}.csv`
    );
    showToast("CSV denník pripravený na stiahnutie");
  };

  const handleExportJson = async () => {
    const payload = await data.exportAll(uid);
    downloadBlob(
      new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
      `preppulse-export-${today}.json`
    );
    showToast("JSON záloha pripravená na stiahnutie");
  };

  const mergeLocalDemoToCloud = async () => {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw || !data.importAll) return;
    try {
      await data.importAll(uid, JSON.parse(raw), { mode: "merge" });
      showToast("Lokálne záznamy zlúčené do Google účtu ✓");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Zlúčenie zlyhalo",
        "error"
      );
    }
  };

  const addTemplate = async () => {
    if (!newTemplateName.trim()) return;
    const slug = newTemplateName
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const firstEx = snapshot.exercises.find((e) => !e.archivedAtMs);
    const nowMs = currentTimestampMs();
    const tpl: WorkoutTemplate = {
      id: `${slug || "sablona"}-${nowMs.toString(36)}`,
      name: newTemplateName.trim(),
      order: snapshot.workoutTemplates.length,
      exercises: firstEx ? [{ exerciseId: firstEx.id, targetSets: 3 }] : [],
      updatedAtMs: nowMs
    };
    await data.saveWorkoutTemplate(uid, tpl);
    setNewTemplateName("");
    showToast(`Šablóna „${tpl.name}“ vytvorená`);
  };

  const saveTemplateRename = async (tpl: WorkoutTemplate) => {
    const trimmed = editingTemplateName.trim();
    if (!trimmed) return;
    await data.saveWorkoutTemplate(uid, {
      ...tpl,
      name: trimmed,
      updatedAtMs: currentTimestampMs()
    });
    setEditingTemplateId(null);
    setEditingTemplateName("");
    showToast(`Šablóna premenovaná na „${trimmed}“`);
  };

  const moveTemplate = async (index: number, direction: -1 | 1) => {
    const swapIndex = index + direction;
    if (swapIndex < 0 || swapIndex >= activeTemplates.length) return;
    const reordered = [...activeTemplates];
    const [picked] = reordered.splice(index, 1);
    reordered.splice(swapIndex, 0, picked);
    const baseNow = currentTimestampMs();
    await Promise.all(
      reordered.map((item, order) =>
        data.saveWorkoutTemplate(uid, {
          ...item,
          order,
          updatedAtMs: baseNow + order
        })
      )
    );
    showToast("Poradie šablón upravené");
  };

  const addExercise = async () => {
    if (!newExName.trim()) return;
    const slug = newExName
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const ex: Exercise = {
      id: `${slug || "cvik"}-${currentTimestampMs().toString(36)}`,
      name: newExName.trim(),
      muscleGroup: newExGroup.trim() || "Iné",
      repMin: 8,
      repMax: 12,
      isMain: true
    };
    await data.saveExercise(uid, ex);
    setNewExName("");
    showToast(`Cvik „${ex.name}“ pridaný`);
  };

  const activeExercises = sortExercisesByGroupAndName(
    snapshot.exercises.filter((e) => !e.archivedAtMs)
  );
  const activeTemplates = [...snapshot.workoutTemplates]
    .filter((t) => !t.archivedAtMs)
    .sort((a, b) => a.order - b.order);
  const reverseEntries = [...snapshot.dailyEntries].sort((a, b) =>
    b.date.localeCompare(a.date)
  );
  const hasLocalDemoBackup =
    mode === "cloud" && Boolean(localStorage.getItem(DEMO_STORAGE_KEY));
  const effectiveTheme = resolveEffectiveTheme(theme);

  return (
    <div className="screen">
      <header className="screen-header">
        <div>
          <h1>Profil &amp; Dáta</h1>
          <p className="screen-subtitle">
            {mode === "demo"
              ? "Lokálny Offline režim"
              : userEmail
                ? `Synchronizované cez Google · ${userEmail}`
                : "Synchronizované cez Google"}
          </p>
        </div>
        <MobileHeaderTools />
      </header>

      {/* 1. Phase, Scientific Preset & Daily Targets */}
      <form
        className="surface-card panel profile-card"
        onSubmit={(e) => void handleSaveProfile(e)}
        noValidate
      >
        <div>
          <span className="section-kicker">Fáza a výživa</span>
          <h2>Režim postavy a denný cieľ</h2>
        </div>

        <div
          className="segmented-group full-segmented"
          role="group"
          aria-label="Aktívna fáza"
        >
          <button
            type="button"
            className={phase === "cut" ? "active" : ""}
            aria-pressed={phase === "cut"}
            onClick={() => selectPhase("cut")}
          >
            Cut
          </button>
          <button
            type="button"
            className={phase === "lean_bulk" ? "active" : ""}
            aria-pressed={phase === "lean_bulk"}
            onClick={() => selectPhase("lean_bulk")}
          >
            Lean Bulk
          </button>
          <button
            type="button"
            className={phase === "maintenance" ? "active" : ""}
            aria-pressed={phase === "maintenance"}
            onClick={() => selectPhase("maintenance")}
          >
            Maintenance
          </button>
        </div>

        {phase !== profile.phase && (
          <div className="science-band-item" role="note">
            <small style={{ color: "var(--accent-forest)" }}>
              Prepnutie fázy posunie začiatok novej fázy na dnešok (
              <span className="mono">{formatSlovakDate(today)}</span>) a prepočíta referenčnú silu.
            </small>
          </div>
        )}

        <label htmlFor="prof-preset">
          <span>Vedecké odporúčané pásmo (podľa štúdií)</span>
          <select
            id="prof-preset"
            value={
              keepCustomRate && hasImportedCustomRate && phase === profile.phase
                ? "__custom__"
                : preset
            }
            onChange={(e) => {
              if (e.target.value === "__custom__") {
                setKeepCustomRate(true);
                setPreset(profile.preset);
              } else {
                setKeepCustomRate(false);
                setPreset(e.target.value as PhasePresetId);
              }
            }}
          >
            {hasImportedCustomRate && phase === profile.phase && (
              <option value="__custom__">
                {PHASE_PRESETS[profile.preset]?.label ?? "Vlastné pásmo"} · vlastné (
                {formatRateRangeSk(resolveTargetRateRange(profile))})
              </option>
            )}
            {presetsForPhase(phase).map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} ({formatRateRangeSk(p.rateRangePctPerWeek)})
              </option>
            ))}
          </select>
          <small>{PHASE_PRESETS[preset]?.citations}</small>
        </label>

        <div className="grid-2">
          <label htmlFor="prof-kcal">
            <span>Denný cieľ kcal (každý deň)</span>
            <input
              id="prof-kcal"
              type="number"
              value={calories}
              onChange={(e) => setCalories(e.target.value)}
            />
          </label>
          <label htmlFor="prof-floor">
            <span>Stop hranica kcal</span>
            <input
              id="prof-floor"
              type="number"
              value={floor}
              onChange={(e) => setFloor(e.target.value)}
            />
          </label>
        </div>

        <div className="grid-3">
          <label htmlFor="prof-p">
            <span className="label-p">Proteín (g)</span>
            <input
              id="prof-p"
              type="number"
              value={protein}
              onChange={(e) => setProtein(e.target.value)}
            />
          </label>
          <label htmlFor="prof-c">
            <span className="label-c">Sacharidy (g)</span>
            <input
              id="prof-c"
              type="number"
              value={carbs}
              onChange={(e) => setCarbs(e.target.value)}
            />
          </label>
          <label htmlFor="prof-f">
            <span className="label-f">Tuky (g)</span>
            <input
              id="prof-f"
              type="number"
              value={fat}
              onChange={(e) => setFat(e.target.value)}
            />
          </label>
        </div>

        <details>
          <summary>
            Voliteľné údaje a kalkulačka počiatočného TDEE
          </summary>
          <div style={{ display: "grid", gap: 12, paddingTop: 10 }}>
            <div className="grid-2">
              <label htmlFor="prof-sex">
                <span>Pohlavie</span>
                <select id="prof-sex" value={sex} onChange={(e) => setSex(e.target.value)}>
                  <option value="">Neuvedené</option>
                  <option value="male">Muž</option>
                  <option value="female">Žena</option>
                </select>
              </label>
              <label htmlFor="prof-age">
                <span>Vek</span>
                <input id="prof-age" type="number" value={age} onChange={(e) => setAge(e.target.value)} />
              </label>
              <label htmlFor="prof-height">
                <span>Výška (cm)</span>
                <input id="prof-height" type="number" value={height} onChange={(e) => setHeight(e.target.value)} />
              </label>
              <label htmlFor="prof-bf">
                <span>Odhad tuku (%)</span>
                <input id="prof-bf" type="number" step="0.5" value={bodyFat} onChange={(e) => setBodyFat(e.target.value)} />
              </label>
              <label htmlFor="prof-exp">
                <span>Roky tréningu</span>
                <input id="prof-exp" type="number" step="0.5" value={experienceYears} onChange={(e) => setExperienceYears(e.target.value)} />
              </label>
              <label htmlFor="prof-act">
                <span>Faktor aktivity</span>
                <input id="prof-act" type="number" step="0.05" value={activityFactor} onChange={(e) => setActivityFactor(e.target.value)} />
              </label>
              <label htmlFor="prof-rmr">
                <span>Merané RMR (kcal)</span>
                <input
                  id="prof-rmr"
                  type="number"
                  min="800"
                  max="4000"
                  placeholder="voliteľné"
                  value={measuredRmr}
                  onChange={(e) => setMeasuredRmr(e.target.value)}
                />
              </label>
            </div>

            {initialEstimate && (
              <div className="science-band-item" style={{ flexWrap: "wrap" }}>
                <div>
                  <strong style={{ fontSize: "0.875rem", color: "var(--text-primary)" }}>
                    Odhad TDEE: ~<span className="mono">{initialEstimate.tdeeKcal.toLocaleString("sk-SK")}</span> kcal → návrh{" "}
                    <span className="mono">{initialEstimate.dailyTargets.calories.toLocaleString("sk-SK")}</span> kcal
                  </strong>
                  <small className="mono" style={{ display: "block" }}>
                    {initialEstimate.dailyTargets.proteinGrams.toLocaleString("sk-SK")}P ·{" "}
                    {initialEstimate.dailyTargets.carbsGrams.toLocaleString("sk-SK")}S ·{" "}
                    {initialEstimate.dailyTargets.fatGrams.toLocaleString("sk-SK", { maximumFractionDigits: 1 })}T
                  </small>
                </div>
                <button
                  type="button"
                  className="secondary"
                  style={{ fontSize: "0.8125rem", padding: "8px 12px" }}
                  onClick={applyEstimatedTargetsToForm}
                >
                  Použiť vypočítané ciele
                </button>
              </div>
            )}
          </div>
        </details>

        <div style={{ display: "grid", gap: 10 }}>
          <label className="check-row">
            <input
              type="checkbox"
              checked={waterFluctuation}
              onChange={(e) => setWaterFluctuation(e.target.checked)}
            />
            <span>
              <strong>Kolísanie vody / kreatín / refeed.</strong> Dočasne pozastaví
              návrhy na zmenu kalórií.
            </span>
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              checked={redWarningSigns}
              onChange={(e) => setRedWarningSigns(e.target.checked)}
            />
            <span>
              <strong>Výstražné príznaky (RED-S / silná únava).</strong> Okamžitá
              bezpečnostná pauza ďalšieho deficitu.
            </span>
          </label>
        </div>

        {profileErrors.length > 0 && (
          <div className="error" role="alert">
            {profileErrors.map((err) => (
              <div key={err}>{err}</div>
            ))}
          </div>
        )}

        <button className="primary" type="submit" disabled={savingProfile}>
          {savingProfile ? "Ukladám…" : "Uložiť fázu a profil"}
        </button>
      </form>

      {/* 2. Import / Export (PrepPilot HTML + CSV + JSON) */}
      <section className="surface-card panel profile-card">
        <div>
          <span className="section-kicker">Zlúčenie dát a zálohy</span>
          <h2>Import z PrepPilotu a export</h2>
          <small>
            Nahraj priamo súbor <strong>PrepPilot.html</strong>,{" "}
            <strong>PrepPilot-data.csv</strong> alebo JSON zálohu.
          </small>
        </div>

        <label
          htmlFor="unified-file-import"
          className="secondary file-upload-trigger file-upload-box"
        >
          <span>Importovať súbor (.html / .csv / .json)</span>
          <input
            id="unified-file-import"
            aria-label="Importovať súbor"
            type="file"
            className="sr-only"
            accept=".html,.htm,.csv,.json,text/html,text/csv,application/json"
            onChange={(e) => void handleFileImport(e)}
          />
        </label>

        {pendingImport && (
          <div
            className="sub-box-stack"
            role="region"
            aria-label="Potvrdenie importu"
          >
            <div>
              <strong style={{ fontSize: "0.875rem", color: "var(--text-primary)" }}>
                {pendingImport.kind === "json"
                  ? `Pripravená JSON záloha (${pendingImport.recordCount} denných záznamov). Zlúčiť do účtu?`
                  : `Nájdených ${pendingImport.entries.length} záznamov zo súboru ${pendingImport.fileName}. Zlúčiť do účtu?`}
              </strong>
              <small style={{ display: "block", marginTop: 2 }}>
                Existujúce tréningy ostanú zachované; zhodné dátumy sa aktualizujú.
              </small>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <button
                type="button"
                className="primary"
                onClick={() => void confirmPendingImport("merge")}
              >
                Zlúčiť dáta
              </button>
              {pendingImport.kind === "json" && mode === "demo" && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => void confirmPendingImport("replace")}
                >
                  Nahradiť všetko
                </button>
              )}
              <button
                type="button"
                className="secondary"
                onClick={() => setPendingImport(null)}
              >
                Zrušiť
              </button>
            </div>
          </div>
        )}

        {importStatus && (
          <p
            role="status"
            className={importStatus.startsWith("Import zlyhal") ? "error" : "save-success"}
          >
            {importStatus}
          </p>
        )}

        <div className="grid-2">
          <button type="button" className="secondary" onClick={handleExportCsv}>
            Exportovať CSV denník
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => void handleExportJson()}
          >
            Exportovať JSON
          </button>
        </div>
      </section>

      {/* 3. Denník záznamov (PrepPilot history table) */}
      <section className="surface-card panel profile-card">
        <div className="section-title">
          <div>
            <h2>Denník záznamov</h2>
            <small>
              <span className="mono">{reverseEntries.length}</span> uložených dní
            </small>
          </div>
        </div>

        {reverseEntries.length === 0 ? (
          <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-secondary)" }}>
            Zatiaľ žiadne denné záznamy. Zapíš dnešok alebo naimportuj dáta z
            PrepPilotu.
          </p>
        ) : (
          <>
            <div className="table-wrap">
              <table className="log-table">
                <thead>
                  <tr>
                    <th>Dátum</th>
                    <th>kg</th>
                    <th>kcal</th>
                    <th>P</th>
                    <th>S</th>
                    <th>T</th>
                    <th>Akcie</th>
                  </tr>
                </thead>
                <tbody>
                  {(showAllEntries
                    ? reverseEntries
                    : reverseEntries.slice(0, 60)
                  ).map((entry) => {
                    const dateLabel = formatSlovakDate(entry.date);
                    const resolvedKcal = resolveDailyEntryCalories(entry);
                    const isConfirming = confirmDeleteEntryDate === entry.date;
                    return (
                      <tr key={entry.date}>
                        <td>{dateLabel}</td>
                        <td>
                          {entry.weightKg !== undefined
                            ? entry.weightKg.toLocaleString("sk-SK", {
                                minimumFractionDigits: 1,
                                maximumFractionDigits: 1
                              })
                            : "—"}
                        </td>
                        <td>
                          {resolvedKcal !== undefined
                            ? resolvedKcal.toLocaleString("sk-SK")
                            : "—"}
                        </td>
                        <td>
                          {entry.proteinGrams !== undefined
                            ? entry.proteinGrams.toLocaleString("sk-SK", {
                                maximumFractionDigits: 1
                              })
                            : "—"}
                        </td>
                        <td>
                          {entry.carbsGrams !== undefined
                            ? entry.carbsGrams.toLocaleString("sk-SK", {
                                maximumFractionDigits: 1
                              })
                            : "—"}
                        </td>
                        <td>
                          {entry.fatGrams !== undefined
                            ? entry.fatGrams.toLocaleString("sk-SK", {
                                maximumFractionDigits: 1
                              })
                            : "—"}
                        </td>
                        <td>
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                className="text-button danger"
                                aria-label={`Potvrdiť zmazanie záznamu ${dateLabel}`}
                                onClick={async () => {
                                  await data.deleteDailyEntry(uid, entry.date);
                                  setConfirmDeleteEntryDate(null);
                                  showToast(`Záznam ${dateLabel} bol zmazaný`);
                                }}
                              >
                                Potvrdiť zmazanie
                              </button>
                              <button
                                type="button"
                                className="text-button"
                                onClick={() => setConfirmDeleteEntryDate(null)}
                              >
                                Zrušiť
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="text-button"
                                aria-label={`Upraviť záznam ${dateLabel}`}
                                onClick={() => onEditDay(entry.date)}
                              >
                                Upraviť
                              </button>
                              <button
                                type="button"
                                className="text-button danger"
                                aria-label={`Zmazať záznam ${dateLabel}`}
                                onClick={() =>
                                  setConfirmDeleteEntryDate(entry.date)
                                }
                              >
                                Zmazať
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!showAllEntries && reverseEntries.length > 60 && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setShowAllEntries(true)}
                >
                  Zobraziť všetky záznamy (<span className="mono">{reverseEntries.length}</span>)
                </button>
              )}
          </>
        )}
      </section>

      {/* 4. Workout Templates & Exercise Catalog */}
      <section className="surface-card panel profile-card">
        <div>
          <span className="section-kicker">Tréningový systém</span>
          <h2>Šablóny a katalóg cvikov</h2>
        </div>

        <div className="inline-input-row">
          <input
            placeholder="Nová šablóna (napr. Lower B)"
            value={newTemplateName}
            onChange={(e) => setNewTemplateName(e.target.value)}
          />
          <button
            type="button"
            className="primary"
            disabled={!newTemplateName.trim()}
            onClick={() => void addTemplate()}
          >
            Pridať
          </button>
        </div>

        <div style={{ display: "grid", gap: 8 }}>
          {activeTemplates.map((tpl, idx) => (
            <div key={tpl.id} className="science-band-item" style={{ flexWrap: "wrap", gap: 8 }}>
              {editingTemplateId === tpl.id ? (
                <div style={{ display: "flex", gap: 6, flex: 1, minWidth: 200 }}>
                  <input
                    aria-label={`Nový názov šablóny ${tpl.name}`}
                    value={editingTemplateName}
                    onChange={(e) => setEditingTemplateName(e.target.value)}
                  />
                  <button
                    type="button"
                    className="primary"
                    onClick={() => void saveTemplateRename(tpl)}
                  >
                    Uložiť
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setEditingTemplateId(null)}
                  >
                    Zrušiť
                  </button>
                </div>
              ) : (
                <div>
                  <strong style={{ fontSize: "0.875rem", color: "var(--text-primary)" }}>
                    {tpl.name}
                  </strong>
                  <small style={{ display: "block" }}>
                    <span className="mono">{tpl.exercises.length}</span> cvikov v šablóne
                  </small>
                </div>
              )}
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <button
                  type="button"
                  className="text-button"
                  aria-label={`Posunúť šablónu ${tpl.name} vyššie`}
                  disabled={idx === 0}
                  onClick={() => void moveTemplate(idx, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="text-button"
                  aria-label={`Posunúť šablónu ${tpl.name} nižšie`}
                  disabled={idx === activeTemplates.length - 1}
                  onClick={() => void moveTemplate(idx, 1)}
                >
                  ↓
                </button>
                {editingTemplateId !== tpl.id && (
                  <button
                    type="button"
                    className="text-button"
                    aria-label={`Premenovať šablónu ${tpl.name}`}
                    onClick={() => {
                      setEditingTemplateId(tpl.id);
                      setEditingTemplateName(tpl.name);
                    }}
                  >
                    Premenovať
                  </button>
                )}
                {activeTemplates.length > 1 &&
                  (confirmDeleteTemplateId === tpl.id ? (
                    <>
                      <button
                        type="button"
                        className="text-button danger"
                        aria-label={`Potvrdiť zmazanie šablóny ${tpl.name}`}
                        onClick={async () => {
                          await data.deleteWorkoutTemplate(uid, tpl.id);
                          setConfirmDeleteTemplateId(null);
                          showToast(`Šablóna „${tpl.name}“ bola zmazaná`);
                        }}
                      >
                        Potvrdiť zmazanie
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => setConfirmDeleteTemplateId(null)}
                      >
                        Zrušiť
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="text-button danger"
                      aria-label={`Zmazať šablónu ${tpl.name}`}
                      onClick={() => setConfirmDeleteTemplateId(tpl.id)}
                    >
                      Zmazať
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>

        <details>
          <summary>
            Spravovať katalóg cvikov (<span className="mono">{activeExercises.length}</span>)
          </summary>
          <div style={{ display: "grid", gap: 10, paddingTop: 10 }}>
            <div className="grid-2">
              <input
                placeholder="Názov nového cviku"
                value={newExName}
                onChange={(e) => setNewExName(e.target.value)}
              />
              <input
                placeholder="Partia (napr. Chrbát)"
                value={newExGroup}
                onChange={(e) => setNewExGroup(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="secondary"
              disabled={!newExName.trim()}
              onClick={() => void addExercise()}
            >
              + Pridať cvik do katalógu
            </button>
            <div style={{ display: "grid", gap: 6, maxHeight: 240, overflowY: "auto" }}>
              {activeExercises.map((ex) => (
                <div key={ex.id} className="science-band-item" style={{ padding: "10px 12px" }}>
                  <div>
                    <strong style={{ fontSize: "0.84rem", color: "var(--text-primary)" }}>{ex.name}</strong>
                    <small style={{ display: "block" }}>
                      {ex.muscleGroup} ·{" "}
                      <span className="mono">
                        {ex.repMin}–{ex.repMax}
                      </span>{" "}
                      op.
                    </small>
                  </div>
                  <button
                    type="button"
                    className="text-button danger"
                    onClick={() =>
                      void data.saveExercise(uid, {
                        ...ex,
                        archivedAtMs: currentTimestampMs()
                      })
                    }
                  >
                    Archivovať
                  </button>
                </div>
              ))}
            </div>
          </div>
        </details>
      </section>

      {/* 5. Theme & Account */}
      <section className="surface-card panel profile-card">
        <div className="section-title">
          <h2>Vzhľad a účet</h2>
          <div className="segmented-group" role="group" aria-label="Téma vzhľadu">
            {(
              [
                ["light", "Svetlý"],
                ["dark", "Tmavý"]
              ] as Array<["light" | "dark", string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={effectiveTheme === val ? "active" : ""}
                aria-pressed={effectiveTheme === val}
                onClick={() => onThemeChange(val)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {hasLocalDemoBackup && (
          <button
            type="button"
            className="secondary"
            onClick={() => void mergeLocalDemoToCloud()}
          >
            Zlúčiť lokálne Offline dáta do Google účtu
          </button>
        )}

        {mode === "demo" && (
          <button
            type="button"
            className="secondary danger"
            onClick={() => {
              if (window.confirm("Naozaj vymazať všetky lokálne dáta?")) {
                data.reset?.();
                showToast("Lokálne dáta boli zresetované");
              }
            }}
          >
            Resetovať lokálne dáta
          </button>
        )}

        <button type="button" className="text-button danger" onClick={onSignOut}>
          {mode === "cloud" ? "Odhlásiť sa z Google účtu" : "Späť na výber účtu"}
        </button>
      </section>
    </div>
  );
}
