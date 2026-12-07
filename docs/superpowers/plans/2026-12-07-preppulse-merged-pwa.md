# PrepPulse Merged PWA Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Merge `lean-bulk-tracker` and `PrepPilot (2).html` into a unified `schemaVersion: 3` React/TypeScript/Firebase PWA (`PrepPulse`) with evidence-based Cut / Lean Bulk / Maintenance calorie coaching, 5-field evening nutrition logging, RP-style template workout logging with phase-aware strength evaluation, PrepPilot HTML/CSV data import, and the approved obsidian-glass visual system.

**Architecture:** We retain the existing Vite + React 19 + TypeScript + Firebase Auth/Firestore + offline `localStorage` infrastructure and upgrade the domain, storage adapters, and UI to `schemaVersion: 3`. A single regression-based coaching engine (14d linear regression + 7v7 + 21d + rolling adaptive TDEE) drives Cut, Lean Bulk, and Maintenance presets; workout logging moves from weekday-bound 2-set forms to 1-tap `WorkoutTemplate` rotation with `1..12` checkable sets, best-completed-set `e1RM`, dual-anchor (`previous` + `phaseBaseline`) strength semantics, and pure-CSS obsidian-glass + light-mode parity styling.

**Tech Stack:** Vite 8, React 19, TypeScript 6, Firebase 12 (Auth + Firestore), `date-fns` 4, `lucide-react`, `pnpm`, Vitest 4 + Testing Library, `@firebase/rules-unit-testing`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-06-preppulse-merged-pwa-design.md`

## Global Constraints

- Use `pnpm` for all scripts (`pnpm test`, `pnpm lint`, `pnpm build`, `pnpm test:rules`, `pnpm test:e2e`, `pnpm verify`).
- Do **not** add a UI framework, Tailwind runtime, or unnecessary npm dependencies; implement the visual system from `c:\Users\jozef\Downloads\prototyp_pr_miov_tr_ningov_a_nutri_n_pwa.html` in `src/app/styles.css` using CSS custom properties.
- Mobile-first layout; every interactive element (buttons, inputs, set `✓` toggles, pills, bottom nav tabs) must have a touch target at least `44px` tall (`min-height: 44px`).
- Preserve light and dark mode parity (`dark` obsidian-glass `#090B10`/`#11151E`/`#181E2B` default + full-contrast `light` theme `#F4F6FA`/`#FFFFFF`/`#EEF2F7`, switchable `dark | light | system`).
- Never classify trends by raw `+/-` sign in UI components; always go through semantic helpers in `src/domain/trends.ts` and pair color with text badges/icons.
- Never penalize maintained strength during `cut` or `maintenance` as red/negative when within the phase tolerance band or when relative strength (`e1RM / bodyWeightKg`) is preserved.
- Daily logging has no food database and no training/rest calorie split: one fixed `dailyTargets: MacroTargets` per day and 5 daily fields (`weightKg`, `calories`, `proteinGrams`, `carbsGrams`, `fatGrams`).
- Never silently overwrite user calorie targets on profile save or coach evaluation; target updates require explicit user confirmation.
- Keep all Firestore data under `users/{userId}/{document=**}` (`firestore.rules`), never pass `undefined` or `NaN` to Firestore writes, batch cloud imports in chunks of `<= 400` writes, and smoothly migrate `schemaVersion: 2` data on read.
- All user-facing copy must be concise, natural Slovak.

## Review Focus

1. **PrepPilot `.html` / `.csv` import with escaped `\u003c`, Slovak decimal commas (`84,5`), missing weights (`weight: null`), or future dates:** must parse decimal commas, skip empty/future rows, keep partial rows (weight-only or kcal/macro-only), and never emit `NaN` or `undefined` keys to Firestore (covered in Task 4).
2. **Macro squeeze when cutting calories near the personal floor:** subtracting `100–150 kcal` while keeping protein and fat fixed can push calculated carbs below `50 g` or negative; `recalculateTargetMacros` must clamp carbs `>= 50 g` by lowering fat toward `0.5 g/kg` minimum and clamping total calories at `Math.max(calorieFloorKcal, minSafeKcal)` (covered in Task 2).
3. **Unchecked pre-filled sets and lighter back-off sets in `1..12` set workouts:** `workoutE1Rm` must evaluate only `completed !== false` sets and take the **maximum** `estimated1RmKg` (never the mean across sets), and unchecking all sets of an exercise must delete/omit that day's `TopSet` rather than saving zero completed sets (covered in Tasks 3 & 7).
4. **Overeating target during a plateau vs. losing weight too fast while off-target:** when 14d actual intake deviates `> 10 %` from `dailyTargets.calories` and weight is flat/slow, the coach must hold (`LOW_ADHERENCE`) rather than cutting an unfollowed target—except in `cut` when weight loss exceeds the fast-loss threshold, where muscle-safety wins and recommends `+100..+200 kcal` immediately (covered in Task 2).
5. **Existing `schemaVersion: 2` cloud/localStorage snapshots loading into `v3`:** legacy profiles (`trainingCalories`/`restCalories`, `nutrition.phase: "lean_bulk"`), `trainingDays` (`weekday: 1..7`), 2-set `topSets` without `completed`, and `dailyEntries` with `waistCm`/`sleepScore` must normalize cleanly on load into `dailyTargets`, `WorkoutTemplate[]`, and `completed: true` sets without data loss or crash (covered in Task 4).

---

### Task 1: Schema v3 Types, Scientific Phase Presets, and Validation

**Files:**
- Create: `src/domain/phasePresets.ts`
- Modify: `src/domain/types.ts`
- Modify: `src/domain/validation.ts`
- Modify: `src/domain/defaults.ts`
- Test: `tests/domainV3Validation.test.ts`

**Interfaces:**
- Consumes: `isLocalDate` from `src/domain/date.ts`
- Produces:
  - `src/domain/types.ts`:
    - `NutritionPhase = "cut" | "lean_bulk" | "maintenance"`
    - `PhasePresetId = "cut_early" | "cut_lean" | "cut_stage" | "bulk_advanced" | "bulk_intermediate" | "bulk_novice" | "maintenance"`
    - `WeeklyRecoveryState = "good" | "worse"`
    - `ThemePreference = "dark" | "light" | "system"`
    - `MacroTargets = { calories: number; proteinGrams: number; carbsGrams: number; fatGrams: number }`
    - `DailyEntry = { date: LocalDate; weightKg?: number; calories?: number; proteinGrams?: number; carbsGrams?: number; fatGrams?: number; updatedAtMs: number }`
    - `WorkoutTemplateSlot = { exerciseId: string; targetSets: number }`
    - `WorkoutTemplate = { id: string; name: string; order: number; exercises: WorkoutTemplateSlot[]; archivedAtMs?: number; updatedAtMs: number }`
    - `WorkingSet = { weightKg: number; reps: number; rir: number; estimated1RmKg: number; completed?: boolean }`
    - `TopSet` (retains `id, date, exerciseId, weightKg, reps, rir, estimated1RmKg, note?, updatedAtMs` + `templateId?: string; sets?: WorkingSet[]`)
    - `TrackerProfile` (`schemaVersion: 3`, `startDate`, `startingWeightKg`, `phase: NutritionPhase`, `preset: PhasePresetId`, `phaseStartedAtDate: LocalDate`, `dailyTargets: MacroTargets`, `customTargetMinPct?: number`, `customTargetMaxPct?: number`, `tolerancePctPoints: number`, `calorieFloorKcal: number`, `waterFluctuation?: boolean`, `redWarningSigns?: boolean`, `weeklyRecovery?: WeeklyRecoveryState`, `weeklyRecoveryDate?: LocalDate`, optional biometrics `sexForEquation?: "male" | "female"`, `ageYears?: number`, `heightCm?: number`, `experienceYears?: number`, `bodyFatPercent?: number`, `measuredRmrKcal?: number`, `activityFactor?: number`; keep deprecated v2 fields optional on type only if needed by `v3Migration.ts`)
    - `TargetPeriod` (`id, effectiveDate, daily: MacroTargets, phase?: NutritionPhase, reason, createdAtMs, engineVersion?, configVersion?, adaptiveTdeeKcal?, source?: "initial" | "manual" | "recommendation" | "phase_switch"` + optional legacy `training?: MacroTargets; rest?: MacroTargets`)
  - `src/domain/phasePresets.ts`:
    - `PHASE_PRESETS: Record<PhasePresetId, PhasePresetSpec>` with exact signed weekly `%` ranges (`cut_early: [-0.90, -0.50]`, `cut_lean: [-0.70, -0.40]`, `cut_stage: [-0.50, -0.25]`, `bulk_advanced: [0.10, 0.20]`, `bulk_intermediate: [0.15, 0.30]`, `bulk_novice: [0.25, 0.45]`, `maintenance: [-0.15, 0.15]`), macro guidance, Slovak labels, and citation string
    - `resolveTargetRateRange(profile: Pick<TrackerProfile, "preset" | "customTargetMinPct" | "customTargetMaxPct">): [number, number]`
    - `recommendedMacroRanges(profile: Pick<TrackerProfile, "phase" | "preset" | "bodyFatPercent">, weightKg: number, calories: number): { proteinMinG: number; proteinMaxG: number; fatMinG: number; fatMaxG: number; proteinBasisLabel: string }`
    - `resolveDailyEntryCalories(entry: Pick<DailyEntry, "calories" | "proteinGrams" | "carbsGrams" | "fatGrams">): number | undefined` (returns `entry.calories` when finite, else `Math.round(P*4 + C*4 + F*9)` when all 3 macros are finite)
  - `src/domain/validation.ts`:
    - `validateDailyEntry(entry: DailyEntry): string[]` (accepts 5 fields: `weightKg` `25..400`, `calories` `400..10000`, `proteinGrams` `0..1000`, `carbsGrams` `0..1500`, `fatGrams` `0..500`; requires at least one finite value)
    - `validateTopSet(topSet: TopSet): string[]` (accepts `1..12` sets, at least 1 `completed !== false` set)
    - `validateWorkoutTemplate(template: WorkoutTemplate): string[]`
    - `validateTrackerProfile(profile: TrackerProfile): string[]`
  - `src/domain/defaults.ts`:
    - `DEFAULT_WORKOUT_TEMPLATES: WorkoutTemplate[]` (clean starter templates e.g. `Push A`, `Pull A`, `Legs A`, `Upper B` mapped to `DEFAULT_EXERCISES`) and `CALIBRATION_PROFILE` upgraded to `schemaVersion: 3`.

- [ ] **Step 1: Write failing unit tests in `tests/domainV3Validation.test.ts`**

Cover:
- `PHASE_PRESETS` exact signed bounds for all 7 presets and `recommendedMacroRanges` FFM calculation (`84.5 kg` at `15 %` BF in `cut_lean` → `FFM = 71.825 kg`, protein `165–223 g`, fat `15–30 %` of `2100 kcal` with `0.5 g/kg` minimum floor).
- `resolveDailyEntryCalories({ proteinGrams: 210, carbsGrams: 249, fatGrams: 25.2 }) === 2063` and explicit `calories: 2090` preserved.
- `validateDailyEntry` rejecting empty entries (0 fields), accepting weight-only or macro-only entries, and validating `25..400 kg` / `400..10000 kcal`.
- `validateTopSet` accepting `1`, `3`, and `6` sets (unlike old `!== 2` error), rejecting `0` or `> 12` sets, and rejecting when zero sets have `completed !== false`.

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm vitest run tests/domainV3Validation.test.ts`
Expected: FAIL (`Cannot find module '../src/domain/phasePresets'`).

- [ ] **Step 3: Implement `src/domain/types.ts`, `src/domain/phasePresets.ts`, `src/domain/validation.ts`, and `src/domain/defaults.ts`**

Keep legacy `TrainingDayPlan` exported in `types.ts` (marked `@deprecated`) until Tasks 4–8 finish migrating callers so intermediate TypeScript checks stay clear.

- [ ] **Step 4: Run test to verify pass**

Run: `pnpm vitest run tests/domainV3Validation.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/domain/types.ts src/domain/phasePresets.ts src/domain/validation.ts src/domain/defaults.ts tests/domainV3Validation.test.ts
git commit -m "feat(domain): add v3 schema types, scientific phase presets, and variable-set validation"
```

---

### Task 2: Unified Regression & Adaptive-TDEE Coaching Engine

**Files:**
- Create: `src/domain/coachingEngine.ts`
- Modify: `src/domain/nutrition.ts`
- Test: `tests/coachingEngine.test.ts`

**Interfaces:**
- Consumes: `DailyEntry`, `TrackerProfile`, `TargetPeriod`, `MacroTargets`, `LocalDate` from `src/domain/types.ts`; `PHASE_PRESETS`, `resolveTargetRateRange`, `resolveDailyEntryCalories` from `src/domain/phasePresets.ts`
- Produces:
  - `src/domain/coachingEngine.ts`:
    - `COACHING_ENGINE_VERSION = "3.0.0"`
    - `CoachTone = "green" | "amber" | "red" | "blue"`
    - `CoachAction = "increase" | "decrease" | "hold" | "insufficient"`
    - `CoachEvaluationInput = { profile: TrackerProfile; entries: DailyEntry[]; targets: TargetPeriod[]; rejectedDecisionDates?: LocalDate[]; repeatedStrengthDecline?: boolean; today: LocalDate; previousAdaptiveTdeeKcal?: number }`
    - `CoachEvaluation = { id: string; statusLabel: string; title: string; reason: string; tone: CoachTone; action: CoachAction; calorieDelta: number; suggestedTargets?: MacroTargets; primaryRatePctPerWeek: number | null; shortRatePctPerWeek: number | null; longRatePctPerWeek: number | null; targetRangePct: [number, number]; tolerancePctPoints: number; avgWeight7Kg: number | null; avgKcal7: number | null; avgKcal14: number | null; weightDaysRecent: number; weightDaysPrevious: number; kcalDaysRecent: number; kcalDaysPrevious: number; recoveryActive: "good" | "worse" | null; adaptiveTdee: { kcal: number; lowKcal: number; highKcal: number } | null; paceMarkerPercent: number }`
    - `evaluatePhaseCoach(input: CoachEvaluationInput): CoachEvaluation`
    - `recalculateTargetMacros(current: MacroTargets, nextCalories: number, weightKg: number, calorieFloorKcal?: number): MacroTargets`
  - `src/domain/nutrition.ts`:
    - Update `estimateRmr` and `estimateInitialTdee` to read `v3` `TrackerProfile` fields and output phase-appropriate initial daily target calories (`cut`: `−18 %` from TDEE clamped `>= calorieFloorKcal`; `lean_bulk`: `+5 %` advanced / `+7.5 %` intermediate / `+10 %` novice; `maintenance`: `0 %`).

- [ ] **Step 1: Write failing unit tests in `tests/coachingEngine.test.ts`**

Include exact test cases for:
- **PrepPilot 30-day dataset parity (`cut_early`, `0.50..0.90 %` loss = `[-0.90, -0.50]`):** 14d linear regression rate `≈ -0.78 %/wk`, short rate `≈ -0.85 %/wk`, long 21d rate `≈ -0.65 %/wk` → `action: "hold"`, `tone: "green"`, `statusLabel: "TEMPO V CIELI"`.
- **Safety priority chain:** `redWarningSigns` → red `BEZPEČNOSTNÁ PAUZA`; `today - lastDate > 7` → `STARŠIE ÚDAJE`; `waterFluctuation` → `NARUŠENÝ TREND`; `< 4` weigh-ins or `< 5` kcal days in either 7d week → `NEDOSTATOK DÁT` with exact counts; `< 14` days since `target.effectiveDate` or `>= 100 kcal` week-to-week shift → hold; `< 7` days since `rejectedDecisionDates` → hold (`NEDÁVNO PONECHANÉ`).
- **Adherence Guard + Fast-Loss Override (Review Focus #4):** target `2100 kcal`, actual `2380 kcal/day` (`> 10 %` error), weight flat (`-0.05 %/wk`) in `cut` → `action: "hold"`, `statusLabel: "NEDODRŽANÝ CIEĽ"`. Same `2380 kcal/day` but weight dropping at `-1.25 %/wk` → safety override recommends `+150 kcal` (`suggestedTargets.calories` anchored from `Math.max(2100, 2380) + 150 = 2530`).
- **Cut adjustments:** slow cut (`-0.15 %/wk` in `cut_lean` `[-0.70, -0.40]`, tolerance `0.15`) requires `weeklyRecovery === "good"` and `!repeatedStrengthDecline` before proposing `-100` / `-150 kcal`, clamped at `calorieFloorKcal`; fast cut (`-1.10 %/wk` + `worse` recovery or `repeatedStrengthDecline`) proposes `+200 kcal`.
- **Lean Bulk adjustments:** `bulk_advanced` (`[+0.10, +0.20]`, tolerance `0.15`) gaining `+0.58 %/wk` → `-150 kcal`; losing `-0.18 %/wk` → `+150 kcal`.
- **Macro squeeze clamp (Review Focus #2):** `recalculateTargetMacros({ calories: 1650, proteinGrams: 190, carbsGrams: 110, fatGrams: 50 }, 1500, 80, 1400)` keeps `proteinGrams: 190`, lowers `fatGrams` toward `40 g` (`0.5 g/kg`) so `carbsGrams >= 50`, and clamps calories if needed.

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm vitest run tests/coachingEngine.test.ts`
Expected: FAIL (`Cannot find module '../src/domain/coachingEngine'`).

- [ ] **Step 3: Implement `src/domain/coachingEngine.ts` and update `src/domain/nutrition.ts`**

Use exact ordinary-least-squares date regression from `PrepPilot (2).html` (`+700 * slope / startWeight`, signed so negative = loss, positive = gain) and map `paceMarkerPercent` (`0..100`) so `[25%, 75%]` corresponds to `[targetMin, targetMax]` on the UI pace bar.

- [ ] **Step 4: Run test to verify pass**

Run: `pnpm vitest run tests/coachingEngine.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/domain/coachingEngine.ts src/domain/nutrition.ts tests/coachingEngine.test.ts
git commit -m "feat(domain): add unified regression coaching engine for cut, lean bulk, and maintenance"
```

---

### Task 3: Phase-Aware Strength & Trend Semantics

**Files:**
- Modify: `src/domain/performance.ts`
- Modify: `src/domain/trends.ts`
- Modify: `src/domain/progress.ts`
- Test: `tests/phaseStrength.test.ts`

**Interfaces:**
- Consumes: `TopSet`, `WorkingSet`, `DailyEntry`, `NutritionPhase`, `LocalDate` from `src/domain/types.ts`
- Produces:
  - `src/domain/performance.ts`:
    - `completedWorkingSets(set: TopSet): WorkingSet[]` (if `set.sets?.length`, filters `item.completed !== false`; otherwise wraps top-level `weightKg/reps/rir/estimated1RmKg`)
    - `workoutE1Rm(set: TopSet): number` (**max** `estimated1RmKg` across `completedWorkingSets(set)`)
    - `bestCompletedSet(sets: WorkingSet[]): WorkingSet | null`
    - `ExercisePhaseEvaluation = { exerciseId: string; current?: TopSet; previous?: TopSet; phaseBaseline?: TopSet; deltaPrevPct: number | null; deltaBaselinePct: number | null; relativeStrengthDeltaPct: number | null; status: "progressed" | "maintained" | "minor_dip" | "declining" | "no_data"; tone: "positive" | "neutral" | "warning" | "negative"; badgeLabel: string; detailText: string; suggestionText: string }`
    - `evaluateExerciseInPhase(params: { exerciseId: string; sets: TopSet[]; dailyEntries: DailyEntry[]; phase: NutritionPhase; phaseStartedAtDate: LocalDate; asOfDate: LocalDate }): ExercisePhaseEvaluation`
    - `summarizePhasePerformance(params: { sets: TopSet[]; dailyEntries: DailyEntry[]; phase: NutritionPhase; phaseStartedAtDate: LocalDate; endDate: LocalDate }): { overallPercent: number | null; relativeStrengthPercent: number | null; comparableExercises: number; items: ExercisePhaseEvaluation[]; repeatedDeclineExerciseIds: string[] }`
  - `src/domain/trends.ts`:
    - `classifyPhaseStrengthTrend(evaluation: Pick<ExercisePhaseEvaluation, "status" | "tone" | "badgeLabel">): TrendClassification`
    - `classifyPhaseWeightTrend(params: { weeklyChangePct: number | null; targetRangePct: [number, number]; tolerancePctPoints: number }): TrendClassification`

- [ ] **Step 1: Write failing unit tests in `tests/phaseStrength.test.ts`**

Cover:
- **Back-off set immunity (Review Focus #3):** session 1 has `[100×8 (done), 100×8 (done)]`; session 2 adds a 3rd back-off set `[100×8 (done), 100×8 (done), 85×10 (done)]` and an unchecked 4th row `[120×10 (completed: false)]` → `workoutE1Rm` equals `126.67 kg` in both sessions (`deltaPrevPct === 0`).
- **Cut strength maintenance = Green (`positive`):** in `cut`, `100×8` held steady (`0 %` change) or `-1.8 %` dip while bodyweight dropped `87.6 -> 84.5 kg` (`relativeStrengthDeltaPct > +1.5 %`) → `status: "maintained"`, `tone: "positive"`, `badgeLabel: "Sila udržaná"`.
- **Cut cumulative drift vs 1-day dip:** single session at `-3.2 %` → `status: "minor_dip"`, `tone: "warning"`; two consecutive sessions `<= -3.0 %` AND `<= -4.5 %` below `phaseBaseline` (with relative strength also down) → `status: "declining"`, `tone: "negative"`, included in `repeatedDeclineExerciseIds`.
- **Lean Bulk semantics:** `0 %` flat performance in `lean_bulk` → `tone: "neutral"`, `suggestionText` prompting `+1 opak. alebo +2,5 kg`; `>= +0.5 %` → `tone: "positive"`.

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm vitest run tests/phaseStrength.test.ts`
Expected: FAIL (`evaluateExerciseInPhase is not a function`).

- [ ] **Step 3: Implement updates in `src/domain/performance.ts`, `src/domain/trends.ts`, and `src/domain/progress.ts`**

Update `DailyMetric` in `src/domain/progress.ts` to `"weightKg" | "calories" | "proteinGrams" | "carbsGrams" | "fatGrams"`.

- [ ] **Step 4: Run test to verify pass**

Run: `pnpm vitest run tests/phaseStrength.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/domain/performance.ts src/domain/trends.ts src/domain/progress.ts tests/phaseStrength.test.ts
git commit -m "feat(domain): implement best-set e1RM and phase-aware strength evaluation"
```

---

### Task 4: v2-to-v3 Migration, PrepPilot HTML/CSV Importer, and Storage Layer

**Files:**
- Create: `src/data/preppilotImport.ts`
- Create: `src/data/v3Migration.ts`
- Modify: `src/data/importData.ts`
- Modify: `src/data/demoData.ts`
- Modify: `src/data/trackerData.ts`
- Test: `tests/preppilotImport.test.ts`
- Test: `tests/v3Migration.test.ts`

**Interfaces:**
- Consumes: Task 1–3 domain types, presets, and validators
- Produces:
  - `src/data/preppilotImport.ts`:
    - `PrepPilotImportResult = { entries: DailyEntry[]; profilePatch?: Partial<TrackerProfile>; skippedRows: number }`
    - `parsePrepPilotHtml(html: string, maxDate: LocalDate): PrepPilotImportResult` (extracts embedded JSON argument passed to `(document.getElementById("preppilot-portable"), {...})` or `localStorage`-shaped JSON, unescaping `\u003c`, mapping `weight -> weightKg`, `kcal -> calories`, `p -> proteinGrams`, `c -> carbsGrams`, `f -> fatGrams`, auto-calculating `calories` when only P/C/F exist, mapping `sex, age, height, experience, bodyfat, phase, floor`)
    - `parsePrepPilotCsv(csv: string, maxDate: LocalDate): PrepPilotImportResult` (supports BOM `\uFEFF`, `;` or `,` separator, Slovak decimal commas `84,5`, partial rows)
    - `exportDailyEntriesCsv(entries: DailyEntry[]): string` (`;` separated UTF-8 BOM CSV compatible with Excel & PrepPilot)
  - `src/data/v3Migration.ts`:
    - `migrateLegacyProfile(raw: Record<string, unknown>, fallbackStartDate?: LocalDate): TrackerProfile | null`
    - `migrateLegacyTarget(raw: Record<string, unknown>, id: string): TargetPeriod | null`
    - `migrateTrainingDaysToTemplates(days: Array<Record<string, unknown>>, exercises: Exercise[]): WorkoutTemplate[]`
    - `normalizeTopSetRecord(raw: Record<string, unknown>, id: string): TopSet | null`
  - `src/data/trackerData.ts` & `src/data/demoData.ts`:
    - `TrackerSnapshot` gains `workoutTemplates: WorkoutTemplate[]` (retaining `trainingDays?: TrainingDayPlan[]` only for one-time migration when `workoutTemplates` is empty).
    - `TrackerDataSource` methods:
      - `saveDailyEntry(uid: string, value: DailyEntry): Promise<void>`
      - `deleteDailyEntry(uid: string, date: LocalDate): Promise<void>`
      - `saveTopSet(uid: string, value: TopSet): Promise<void>`
      - `deleteTopSet(uid: string, id: string): Promise<void>`
      - `saveExercise(uid: string, value: Exercise): Promise<void>`
      - `saveWorkoutTemplate(uid: string, value: WorkoutTemplate): Promise<void>`
      - `deleteWorkoutTemplate(uid: string, id: string): Promise<void>`
      - `saveProfile(uid: string, value: TrackerProfile, nextTarget?: TargetPeriod): Promise<void>`
      - `decideRecommendation(uid: string, decision: StoredRecommendation, nextTarget?: TargetPeriod): Promise<void>`
      - `mergeDailyEntries(uid: string, entries: DailyEntry[], profilePatch?: Partial<TrackerProfile>): Promise<{ imported: number }>` (works in **both** Demo and Cloud modes using chunked batches `<= 400` ops!)
      - `importAll(uid: string, value: unknown, options?: { mode: "merge" | "replace" }): Promise<void>` (Cloud supports safe `"merge"` upsert across collections; Demo supports `"merge"` and `"replace"`)
      - `exportAll(uid: string): Promise<Record<string, unknown>>`

- [ ] **Step 1: Write failing unit tests in `tests/preppilotImport.test.ts` and `tests/v3Migration.test.ts`**

Cover:
- Parsing the exact embedded script tail format of `PrepPilot (2).html` (30 entries including `2026-10-26` weight-null + `2026-11-03` all-null skipped → 29 valid `DailyEntry` items, `profilePatch` with `sexForEquation: "male"`, `ageYears: 24`, `heightCm: 173`, `experienceYears: 7`, `calorieFloorKcal: 1400`, `preset: "cut_early"`).
- Parsing semicolon CSV with Slovak commas (`2026-11-24;84,50;2090;210;249;25,2;;`) and skipping future dates `> maxDate`.
- Migrating a `schemaVersion: 2` snapshot (`trainingCalories: 2900, restCalories: 2700`, 5 enabled `trainingDays`, 2-set `topSets` without `completed`, `dailyEntries` with `waistCm: 81.2`) into valid `schemaVersion: 3` without losing any weight/calorie/workout history and stripping `undefined`/`NaN`.
- `demoData.mergeDailyEntries` upserting by `date` and `deleteDailyEntry` / `deleteTopSet` removing records cleanly.

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm vitest run tests/preppilotImport.test.ts tests/v3Migration.test.ts`
Expected: FAIL (`Cannot find module '../src/data/preppilotImport'`).

- [ ] **Step 3: Implement `preppilotImport.ts`, `v3Migration.ts`, and update `importData.ts`, `demoData.ts`, and `trackerData.ts`**

Ensure `firestoreData` recursively strips `undefined` fields (including inside nested objects/arrays like `dailyTargets` and `sets`) and guards against `NaN` before any `setDoc` / `batch.set`.

- [ ] **Step 4: Run tests to verify pass**

Run: `pnpm vitest run tests/preppilotImport.test.ts tests/v3Migration.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/data/preppilotImport.ts src/data/v3Migration.ts src/data/importData.ts src/data/demoData.ts src/data/trackerData.ts tests/preppilotImport.test.ts tests/v3Migration.test.ts
git commit -m "feat(data): add PrepPilot HTML/CSV importer, v2-to-v3 migration, and workoutTemplates storage"
```

---

### Task 5: PrepPulse Design System, Theme Engine & App Shell

**Files:**
- Create: `src/app/theme.ts`
- Create: `src/app/ui/Toast.tsx`
- Modify: `src/app/styles.css`
- Modify: `src/app/appTypes.ts`
- Modify: `src/app/helpers.ts`
- Modify: `src/app/ui/AuthGate.tsx`
- Modify: `src/app/ui/SyncBadge.tsx`
- Modify: `src/app/App.tsx`
- Modify: `index.html`
- Modify: `vite.config.ts`
- Test: `tests/appShellTheme.test.tsx`

**Interfaces:**
- Consumes: `ThemePreference`, `NutritionPhase` from `src/domain/types.ts`; `TrackerDataSource`, `TrackerSnapshot` from `src/data/trackerData.ts`
- Produces:
  - `src/app/appTypes.ts`: `Mode = "demo" | "cloud"`, `Screen = "today" | "training" | "progress" | "profile"`
  - `src/app/theme.ts`: `THEME_STORAGE_KEY = "preppulse-theme"`, `applyThemeAndPhase(theme: ThemePreference, phase: NutritionPhase): void` (sets `data-theme="dark" | "light"` and `data-phase="cut" | "lean_bulk" | "maintenance"` on `document.documentElement`)
  - `src/app/ui/Toast.tsx`: `ToastProvider` + `useToast(): { showToast(message: string, tone?: "success" | "warning" | "error"): void }`
  - `src/app/ui/AuthGate.tsx`: always renders both `"Pokračovať cez Google"` and `"Pokračovať lokálne (Offline)"` (no longer hidden when `VITE_USE_FIREBASE_EMULATORS !== "true"`).
  - `src/app/styles.css`: complete token & component CSS system matching `prototyp_pr_miov_tr_ningov_a_nutri_n_pwa.html` (`--bg`, `--surface`, `--elevated`, `--phase-accent`, `--phase-glow`, `--macro-p: #F43F5E`, `--macro-c: #0EA5E9`, `--macro-f: #F59E0B`, `.card-glass`, `.ambient-glow`, `.floating-nav`, `.modal-overlay`, `.toast-banner`, `Inter` + `JetBrains Mono`, `min-height: 44px` controls, full `[data-theme="light"]` token overrides).

- [ ] **Step 1: Write failing component tests in `tests/appShellTheme.test.tsx`**

Cover:
- `AuthGate` rendering both Google Sign-In and Local Offline button unconditionally, entering local offline mode on click.
- `applyThemeAndPhase("dark", "cut")` vs `("light", "lean_bulk")` setting `data-theme` and `data-phase` attributes on `<html>`.
- Bottom navigation rendering 4 tabs (`Dnes`, `Tréning`, `Progres`, `Profil`) and `ToastProvider` showing/auto-hiding a toast message.

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm vitest run tests/appShellTheme.test.tsx`
Expected: FAIL (`Cannot find module '../src/app/theme'`).

- [ ] **Step 3: Implement `theme.ts`, `Toast.tsx`, `styles.css`, `AuthGate.tsx`, `App.tsx`, `index.html`, and `vite.config.ts`**

Load Google Fonts `Inter` & `JetBrains Mono` with system monospace/sans fallbacks in `index.html` (graceful offline fallback), update title/manifest to `PrepPulse`, and wire `App.tsx` to wrap screens in `ToastProvider` and temporarily route `"profile"` to `SettingsScreen` until Task 8 replaces it with `ProfileScreen`.

- [ ] **Step 4: Run test to verify pass**

Run: `pnpm vitest run tests/appShellTheme.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add index.html vite.config.ts src/app/theme.ts src/app/ui/Toast.tsx src/app/styles.css src/app/appTypes.ts src/app/helpers.ts src/app/ui/AuthGate.tsx src/app/ui/SyncBadge.tsx src/app/App.tsx tests/appShellTheme.test.tsx
git commit -m "feat(ui): introduce PrepPulse obsidian-glass & light theme system, toast notifications, and offline-ready AuthGate"
```

---

### Task 6: `Dnes` Screen — Hero Calorie Ring, Visual Pace Coach & 10s Evening Log

**Files:**
- Create: `src/app/components/HeroTargetRingCard.tsx`
- Create: `src/app/components/PhaseCoachCard.tsx`
- Modify: `src/app/screens/TodayScreen.tsx`
- Test: `tests/todayScreenV3.test.tsx`

**Interfaces:**
- Consumes: `evaluatePhaseCoach`, `recalculateTargetMacros` from `src/domain/coachingEngine.ts`; `summarizePhasePerformance` from `src/domain/performance.ts`; `recommendedMacroRanges`, `resolveDailyEntryCalories` from `src/domain/phasePresets.ts`; `useToast` from `src/app/ui/Toast.tsx`
- Produces:
  - `HeroTargetRingCard`: displays fixed daily `kcal` target, Adaptive TDEE pill (`~2 620 kcal` when available), live SVG circular progress ring (`0..100%+` based on current form input or saved entry), and 3 gradient macro bars (`Proteín` Rose, `Sacharidy` Sky, `Tuky` Amber) with scientific hints (`2,3–3,1 g/kg FFM` / `1,6–2,2 g/kg`).
  - `PhaseCoachCard`: displays `CoachEvaluation` status/title/rate pill, visual pace scale bar (`Pomaly` — `Optimálne pásmo` — `Agresívne` with `paceMarkerPercent` dot), reason copy, 1-click `Týždenná regenerácia` (`V poriadku ✓` / `Zhoršuje sa`) saving immediately to `profile`, and when `action === "increase" | "decrease"`, renders **`Upraviť cieľ na X kcal`** (calls `decideRecommendation` + updates `profile.dailyTargets` & `TargetPeriod`) and **`Ponechať aktuálny`** (records 7-day reject cooldown).
  - `TodayScreen`: date switcher (`Dnes` + quick yesterday/past-day selector), fast phase pill in header, `HeroTargetRingCard`, `PhaseCoachCard`, and the 5-field evening log (`Ranná váha`, `Kalórie spolu`, `Proteín`, `Sacharidy`, `Tuky`) with live macro→kcal auto-fill (when user edits P/C/F without manually locking kcal, or when kcal is blank), `↺ Včerajšok` button, validation, and toast feedback.

- [ ] **Step 1: Write failing component tests in `tests/todayScreenV3.test.tsx`**

Cover:
- Absence of legacy fields (`Pás`, `Spánok`, `Pripravenosť`, `Kvalita tréningu`, `Prepnúť na voľno`).
- Typing `P=200, S=250, T=50` auto-updating `Kalórie spolu` to `2250` and updating the SVG progress ring percentage live; clicking `Uložiť dnešný záznam` persisting all 5 fields to `data.saveDailyEntry`.
- `↺ Včerajšok` copying yesterday's `calories, proteinGrams, carbsGrams, fatGrams`.
- Clicking `V poriadku ✓` in `PhaseCoachCard` updating `weeklyRecovery: "good"` and `weeklyRecoveryDate: today`, unlocking a pending slow-cut adjustment, and clicking `Upraviť cieľ na X kcal` saving the new `TargetPeriod`.

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm vitest run tests/todayScreenV3.test.tsx`
Expected: FAIL (`Cannot find module '../src/app/components/HeroTargetRingCard'`).

- [ ] **Step 3: Implement `HeroTargetRingCard.tsx`, `PhaseCoachCard.tsx`, and `TodayScreen.tsx`**

Ensure every input and button (`↺ Včerajšok`, recovery toggles, `Uložiť dnešný záznam`) satisfies `min-height: 44px`.

- [ ] **Step 4: Run test to verify pass**

Run: `pnpm vitest run tests/todayScreenV3.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/components/HeroTargetRingCard.tsx src/app/components/PhaseCoachCard.tsx src/app/screens/TodayScreen.tsx tests/todayScreenV3.test.tsx
git commit -m "feat(today): build PrepPulse daily target ring, visual pace coach, and 5-field evening log"
```

---

### Task 7: `Tréning` Screen — 1-Tap Templates, Set Check-ins, Rest Timer & Swap Sheet

**Files:**
- Create: `src/app/components/RestTimerPill.tsx`
- Create: `src/app/components/ExerciseSetTable.tsx`
- Create: `src/app/components/ExerciseSwapSheet.tsx`
- Modify: `src/app/screens/TrainingScreen.tsx`
- Test: `tests/trainingScreenV3.test.tsx`

**Interfaces:**
- Consumes: `WorkoutTemplate`, `Exercise`, `TopSet`, `WorkingSet`, `NutritionPhase` from `src/domain/types.ts`; `evaluateExerciseInPhase`, `calculateE1Rm`, `bestCompletedSet` from `src/domain/performance.ts`; `exerciseMatchesSearch` from `src/app/exercises.ts`; `useToast` from `src/app/ui/Toast.tsx`
- Produces:
  - `resolveNextTemplateId(templates: WorkoutTemplate[], topSets: TopSet[]): string | null` (finds most recent `TopSet` with a `templateId` matching an active sorted template and returns the next template in cyclic `order`, or the first template if none logged yet).
  - `RestTimerPill`: compact header timer (`90s / 120s / 180s` cycle or start/reset on tap; exposes imperative/prop trigger `restartKey` bumped whenever any set transitions `completed: false -> true`, firing toast `"Prestávka skončila · Ďalšia séria!"` at `0:00`).
  - `ExerciseSetTable`: renders active exercise header (`muscleGroup` badge, `repMin–repMax` target, `⇄ Vymeniť` button), phase-aware strength context banner (`evaluateExerciseInPhase`), single-row set grid (`# | Predtým | Váha | Opak. | RIR | Stav ✓`), `+ Pridať sériu` / `− Odobrať sériu` (`1..12`), and collapsible note. Pre-fills unlogged sets from the latest previous session of that `exerciseId`. Toggling `✓` validates the row and persists immediately via `saveTopSet` (or calls `deleteTopSet` if the user unchecks the last remaining checked set).
  - `ExerciseSwapSheet`: slide-up modal with search input, muscle-group filter pills, `"Iba dnes"` vs `"Uložiť aj do šablóny"` mode toggle, `"Pridať ako ďalší cvik"` support, and quick inline new-exercise creation when search yields no exact match.
  - `TrainingScreen`: date picker pill in header (never blocks with `"Tento deň je voľno"`), 1-tap template bar with `"Na rade"` badge, horizontal exercise pills (`1. Bench Press ✓`), `RestTimerPill`, `ExerciseSetTable`, and `ExerciseSwapSheet`.

- [ ] **Step 1: Write failing component tests in `tests/trainingScreenV3.test.tsx`**

Cover:
- Automatic `"Na rade"` selection: when yesterday's `TopSet` had `templateId: "push-a"`, opening `TrainingScreen` today pre-selects `"pull-a"` and badges it `"Na rade"`, while 1-tapping `"Legs A"` switches immediately without any rest-day gate.
- Pre-filling previous session values, adding a 3rd and 4th set (`+ Pridať sériu`), checking `✓` on sets 1–3 saving `TopSet` with `templateId` and starting `RestTimerPill`, and unchecking all sets calling `deleteTopSet`.
- In `cut` phase, matching previous session `100 kg × 8 @ RIR 2` renders green `"Sila udržaná"` banner instead of negative/drop.
- Opening `⇄ Vymeniť`, filtering by `"Hrudník"` or search text, and swapping an exercise both `"Iba dnes"` (template unchanged) and `"Uložiť aj do šablóny"` (`saveWorkoutTemplate` called).

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm vitest run tests/trainingScreenV3.test.tsx`
Expected: FAIL (`Cannot find module '../src/app/components/ExerciseSetTable'`).

- [ ] **Step 3: Implement `RestTimerPill.tsx`, `ExerciseSetTable.tsx`, `ExerciseSwapSheet.tsx`, and `TrainingScreen.tsx`**

Ensure set row inputs and `✓` button meet the `44px` minimum touch target height while fitting cleanly on a `360px` mobile viewport.

- [ ] **Step 4: Run test to verify pass**

Run: `pnpm vitest run tests/trainingScreenV3.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/components/RestTimerPill.tsx src/app/components/ExerciseSetTable.tsx src/app/components/ExerciseSwapSheet.tsx src/app/screens/TrainingScreen.tsx tests/trainingScreenV3.test.tsx
git commit -m "feat(training): implement RP-style 1-tap templates, multi-set check-ins, rest timer, and swap modal"
```

---

### Task 8: `Progres` & `Profil` Screens, Rules/E2E Updates, and Full Verification

**Files:**
- Create: `src/app/screens/ProfileScreen.tsx`
- Modify: `src/app/screens/ProgressScreen.tsx`
- Modify: `src/app/components/LineChart.tsx`
- Modify: `src/app/App.tsx`
- Delete or Retire unused legacy v2 components (`src/app/screens/SettingsScreen.tsx`, `src/app/components/TopSetForm.tsx`, `src/app/components/RecommendationCard.tsx`, `src/app/components/NutritionProfileForm.tsx`) once all imports are removed
- Modify: `tests/` (update legacy v2 unit tests to v3 or replace superseded ones), `tests/rules/` (add `workoutTemplates` path check), and `e2e/` (update Playwright user journeys for `Dnes`, `Tréning`, `Progres`, `Profil` + PrepPilot import)
- Modify: `README.md`, `DESIGN.md`, `UX_FLOWS.md` (sync docs with `v3` PrepPulse design so docs don't drift)

**Interfaces:**
- Consumes: All Task 1–7 domain, data, and UI modules
- Produces:
  - `ProgressScreen`:
    - 3 Bento KPI cards (`14d regresia`, `7v7 priemer`, `Relat. sila` `e1RM / váha`),
    - Range selector (`14 dní`, `30 dní`, `90 dní`, `Všetko`) + exercise selector,
    - Enhanced `LineChart` with smooth gradient-filled 7d moving average + raw daily points, interactive point selection showing exact date & value (`DESIGN.md`), and clear empty-state copy,
    - Calories/macros adherence summary & Evidence-Based Phase Reference card (`Cut −0,4 až −0,9 %`, `Lean Bulk +0,1 až +0,25 %`, `Maintenance ±0,15 %`).
  - `ProfileScreen`:
    - **Fáza a ciele:** switch `Cut / Lean Bulk / Maintenance` + scientific preset selector (switching `phase` updates `phaseStartedAtDate: today` with confirmation), direct daily target editor (`kcal, P, S, T`) + optional RMR/TDEE calculator with explicit `"Použiť vypočítané ciele"` button, `calorieFloorKcal`, and `waterFluctuation` / `redWarningSigns` checkboxes.
    - **Šablóny a cviky:** add/rename/reorder/delete `WorkoutTemplate` items and manage/archive `Exercise` catalog.
    - **Denník záznamov:** PrepPilot-style chronological log table (`Dátum, kg, kcal, P, S, T`) with inline edit / delete confirmation.
    - **Import, export a účet:** single file-import zone accepting PrepPilot `.html` (`PrepPilot (2).html`), PrepPilot `.csv`, or PrepPulse/Tracker `.json` (with confirmation dialog showing record count before merge), `Export CSV`, `Export JSON`, Theme toggle (`Tmavá / Svetlá / Systém`), Demo-to-Google cloud sync merge button (when local data exists), and Sign out / Demo reset.

- [ ] **Step 1: Write failing tests in `tests/profileAndProgressV3.test.tsx` and update `tests/rules/` & `e2e/`**

Cover:
- `ProgressScreen` rendering 14d regression, 7v7 rate, relative strength `%`, interactive `LineChart` point readout, and scientific ranges card.
- `ProfileScreen` switching phase from `Cut` to `Lean Bulk` (`bulk_advanced`), updating `phaseStartedAtDate` and accent phase, editing/deleting a historical entry in `Denník`, and uploading a `PrepPilot.html` fixture to merge entries with toast confirmation.
- Firestore rules test confirming authenticated owner read/write and cross-user denial on `users/{uid}/workoutTemplates/{templateId}`.
- Playwright e2e flow covering: Local Offline entry → logging 5-field evening entry on `Dnes` → logging 3 sets + swapping an exercise on `Tréning` → checking `Progres` → importing PrepPilot CSV/HTML on `Profil`.

- [ ] **Step 2: Run unit test to verify failure**

Run: `pnpm vitest run tests/profileAndProgressV3.test.tsx`
Expected: FAIL (`Cannot find module '../src/app/screens/ProfileScreen'`).

- [ ] **Step 3: Implement `ProfileScreen.tsx`, `ProgressScreen.tsx`, `LineChart.tsx`, wire `App.tsx`, clean up dead v2 components/tests, and sync `README.md` / `DESIGN.md` / `UX_FLOWS.md`**

Remove unused legacy v2 files so `pnpm lint` and `tsc --noEmit` pass with zero unused exports or dead code.

- [ ] **Step 4: Run full verification suite**

Run:
- `pnpm lint`
- `pnpm test`
- `pnpm build`
- `pnpm test:rules` (when Java/Firestore emulator available)
- `pnpm test:e2e`

Expected: All executed suites PASS with exit code `0`.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(app): complete Progres and Profil screens, PrepPilot import UI, docs, and e2e tests"
```
