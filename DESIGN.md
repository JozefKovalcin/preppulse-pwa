# DESIGN.md

Visual system reference for **PrepPulse** (`schemaVersion: 3`). This document describes *how things should look*; `UX_FLOWS.md` describes *how screens should behave*.

## Aesthetic direction & surfaces

PrepPulse uses a dual-theme **Obsidian Glass + Clean Light** token system implemented strictly in `src/app/styles.css` (no Tailwind or external UI framework):

* **Dark theme (default):** `--bg: #090B10`, `--surface: #11151E`, `--elevated: #181E2B`, subtle top specular highlight on `.card-glass`, and radial phase-reactive ambient glow.
* **Light theme (`[data-theme="light"]` or system preference):** `--bg: #F4F6FA`, `--surface: #FFFFFF`, `--elevated: #EEF2F7`, crisp slate borders, and WCAG AA contrast across all text, badges, and macro bars.
* **Phase-reactive accent tokens (`data-phase`):**
  * `cut`: Emerald / Teal (`#10B981` → `#2DD4BF`)
  * `lean_bulk`: Indigo / Violet (`#6366F1` → `#A78BFA`)
  * `maintenance`: Sky / Cyan (`#0EA5E9` → `#38BDF8`)
* **Macro tokens:** Protein = Rose (`--macro-p`), Carbs = Sky (`--macro-c`), Fat = Amber (`--macro-f`).

## Typography scale

* **UI Sans:** `Inter` (with system fallback) for headings, labels, navigation, and explanatory copy.
* **Numeric Mono:** `JetBrains Mono` (`font-variant-numeric: tabular-nums`) via `.mono` on all primary metrics, weights, calories, macros, weekly rates, set inputs, and rest timers so numbers never jitter when values change.

| Role | Usage |
|---|---|
| Hero / Ring primary metric | Daily calorie target & remaining/logged kcal inside `HeroTargetRingCard` |
| Bento / Stat value (`.bento-val`) | Primary KPI numbers (`14d regresia`, `7v7 priemer`, `Relat. sila`, `e1RM`) |
| Eyebrow / Label (`.eyebrow`, `.bento-label`) | Compact uppercase context labels above metrics and cards |
| Supporting detail (`small`, `.bento-sub`) | Sample counts, date ranges, scientific citations — always readable contrast |

## Trend & status semantics

Colors are semantic in phase context, never hardcoded from `+` / `-` signs. Always route through helpers in `src/domain/trends.ts` (`classifyPhaseWeightTrend`, `classifyPhaseStrengthTrend`) and `src/domain/performance.ts` (`evaluateExerciseInPhase`):

* `status-good` / `trend-positive` — goal met in context (e.g. **maintaining strength during a Cut**, progressing in Lean Bulk, or weekly weight rate inside the target preset band).
* `status-warning` — caution / single-session dip / hold guard (`ZMENENÝ PRÍJEM`, `NEDODRŽANÝ CIEĽ`, `Mierny výkyv`).
* `status-danger` / `trend-negative` — risky trend (e.g. losing weight too fast in Cut, gaining too fast in Lean Bulk, repeated 2-session strength drop, or RED-S safety pause).
* `status-info` / `trend-neutral` — neutral or insufficient data (`ZBIERAME DÁTA`, `VYHODNOCUJEME ZMENU`).

Rules:

* Never rely on color alone — always pair color with a descriptive Slovak status badge or icon (`Sila udržaná`, `TEMPO V CIELI`, `BEZPEČNOSTNÁ PAUZA`).
* Every interactive control (buttons, segmented toggles, bottom nav tabs, set `✓` check buttons, inputs) must maintain at least **44px** touch height.

## Charts (`LineChart`)

* Smooth SVG trend path with phase-accent gradient fill and optional 7-day moving average overlay.
* Interactive data-point buttons (`>= 44px` hit target or accessible point buttons) that display exact date and value when selected.
* Readable axis/date labels at `360–390px` mobile width without horizontal overflow.
* Clear empty/insufficient-data explanation when fewer than 2 points exist in the selected range.
