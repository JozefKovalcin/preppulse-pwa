<div align="center">

<img src="docs/assets/banner.png" alt="PrepPulse — Evidence-Based Cut & Lean Bulk PWA" width="100%" />

# PrepPulse

**Evidence-based Cut, Lean Bulk & Maintenance Progressive Web App with 14-day OLS weight regression, adaptive TDEE, and fast hypertrophy logging.**

[![Live Demo](https://img.shields.io/badge/Live_Demo-preppulse--pwa.web.app-216648?style=flat-square&logo=firebase&logoColor=white)](https://preppulse-pwa.web.app)
[![CI](https://github.com/JozefKovalcin/workout-progress-tracking-pwa/actions/workflows/ci.yml/badge.svg?style=flat-square)](https://github.com/JozefKovalcin/workout-progress-tracking-pwa/actions/workflows/ci.yml)
[![React 19](https://img.shields.io/badge/React-19-26568C?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-6-26568C?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-8-966414?style=flat-square&logo=vite&logoColor=white)](https://vite.dev)
[![License: MIT](https://img.shields.io/badge/License-MIT-5F5C54?style=flat-square)](LICENSE)

[Live App](https://preppulse-pwa.web.app) · [Features](#core-features) · [Screenshots](#screenshots) · [Quick Start](#quick-start) · [Architecture](#project-structure)

</div>

---

## Overview

**PrepPulse** (`schemaVersion: 3`) combines a fast daily body-weight & macro log with an evidence-based calorie coaching engine and a friction-free hypertrophy training logger — all wrapped in an anti-glare, offline-first PWA.

It works immediately in **Local Offline Mode** (`localStorage`) with zero setup, or optionally syncs across devices with **Google Authentication + Cloud Firestore** offline persistence.

> **Language note:** The codebase, domain engine, test suite, and documentation are in English. The current live UI is localized in Slovak (the author's primary language).

---

## Screenshots

### Warm Light ("Kindle Paper") vs. Warm Matte Dark
Calm, glare-free surfaces with semantic status colors, `Space Grotesk` UI typography, and tabular `JetBrains Mono` metrics.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/today-light.png" alt="PrepPulse Today dashboard — Light Mode" />
      <br />
      <sub><b>Today Dashboard — Warm Light Mode</b><br />Daily target, Adaptive TDEE, 14-day regression coach &amp; quick log</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/today-dark.png" alt="PrepPulse Today dashboard — Dark Mode" />
      <br />
      <sub><b>Today Dashboard — Warm Matte Dark Mode</b><br />Evening logging comfort with automatic theme-color syncing</sub>
    </td>
  </tr>
</table>

### Hypertrophy Training &amp; Phase-Aware Progress

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/training-desktop.png" alt="PrepPulse Training screen" />
      <br />
      <sub><b>Training Screen</b><br />1-tap rotation templates (<i>Next up</i>), instant set check-ins &amp; phase-aware strength feedback</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/progress-desktop.png" alt="PrepPulse Progress analytics screen" />
      <br />
      <sub><b>Progress &amp; Phases</b><br />7-day rolling weight average, 14-day OLS slope, 7v7 comparison &amp; calorie trend</sub>
    </td>
  </tr>
</table>

### Mobile-First PWA Experience

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/mobile-today.png" alt="PrepPulse Mobile Today view" width="280" />
      <br />
      <sub><b>Mobile Today (Light)</b><br />Sticky bottom action opens the 5-field evening log drawer</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/mobile-training.png" alt="PrepPulse Mobile Training view" width="280" />
      <br />
      <sub><b>Mobile Training (Dark)</b><br />44px+ touch targets, exercise pills, rest timer &amp; instant check-ins</sub>
    </td>
  </tr>
</table>

---

## Core Features

### 1. 10-Second Evening Log (`Today`)
- Designed to complement any food-tracking app: record just **5 numbers** at the end of the day (`weight`, `calories`, `protein`, `carbs`, `fat`).
- Live automatic `4 / 4 / 9 kcal` macro calculation with manual override and 1-tap **Copy Yesterday**.
- Interactive weight trend chart with range switching (`7D`, `14D`, active phase, custom date range) and rolling 7-weigh-in average.

### 2. Evidence-Based Phase Calorie Coach
- Supports **Cut**, **Lean Bulk**, and **Maintenance** with presets grounded in published sports-nutrition literature (*Garthe 2011*, *Helms 2014/2023*, *Iraki 2019*, *IOC REDs 2023*).
- Computes a **14-day OLS linear regression** (primary rate), **7v7 short-term delta**, **21-day check rate**, and rolling **Adaptive TDEE**.
- Enforces safety guards in priority order: RED-S warning pause, stale data check, water fluctuation hold, minimum data thresholds, 7-day rejected-decision cooldown, 14-day stabilization window, intake shift detection, and 10% adherence guard.
- **No silent target edits:** every recommended calorie adjustment requires explicit confirmation (`Apply` vs. `Keep current`) and respects your configured `calorieFloorKcal`.

### 3. Fast Hypertrophy Training Logger (`Training`)
- 1-tap workout templates (`Push A`, `Pull A`, `Legs A`, `Upper B`, …) with an automatic **Next up** rotation badge — no rigid weekday lockouts.
- Horizontal exercise selector pills, built-in rest timer (`1:30 / 2:00 / 3:00`), previous-session pre-fill, dynamic sets (`1–12`), and instant check-off persistence.
- Fast slide-up exercise search & swap sheet (**Today only** or **Save to template**).

### 4. Phase-Aware Strength Evaluation (`Progress` &amp; `Training`)
- Evaluates the **best completed set of the day** so lighter back-off sets never artificially depress estimated 1RM (`e1RM`).
- Context-aware semantics: during a **Cut**, maintaining strength (or increasing relative strength `e1RM / bodyweight`) is marked **positive (green)** rather than flagged as stagnation.
- Never relies on color alone — every trend pairs color with a clear status label and accessible icon.

### 5. Dual-Mode Storage &amp; Data Portability (`Profile`)
- **Offline-first:** Runs completely locally in `localStorage` without an account or backend.
- **Cloud sync:** Optional Google Sign-In with Cloud Firestore and strict per-user document isolation under `users/{uid}`.
- **Import / Export:** Supports JSON backups (`v2` &amp; `v3`), CSV export/import, and direct migration from legacy **PrepPilot** HTML/CSV exports (including semicolon delimiters and European decimal commas).

### 6. Anti-Glare Design System
- Zero external UI framework — pure semantic CSS custom properties with warm matte light and dark palettes.
- Adaptive inline SVG brand mark (`BrandMark`) synced automatically with light/dark CSS tokens.
- Mobile-first layout with **≥ 44 px** touch targets, accessible labels, and keyboard navigation.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **UI &amp; Build** | React 19, TypeScript 6, Vite 8, `vite-plugin-pwa`, `lucide-react`, `date-fns` |
| **Styling** | Custom CSS token system (`Space Grotesk` + `JetBrains Mono` with `tabular-nums`) |
| **Storage &amp; Auth** | `localStorage` offline mode · Optional Firebase Auth + Cloud Firestore |
| **Testing &amp; Quality** | Vitest, Testing Library, Playwright, `@firebase/rules-unit-testing`, ESLint |
| **Hosting &amp; CI** | Firebase Hosting (`preppulse-pwa`) · GitHub Actions CI |

---

## Project Structure

```text
├── docs/
│   ├── DESIGN_SYSTEM.md       # Color tokens, typography, and component rules
│   ├── UX_FLOWS.md            # Screen behavior and user interaction flows
│   ├── assets/banner.png      # Repository hero banner
│   └── screenshots/           # High-DPI desktop and mobile screenshots
├── e2e/                       # Playwright end-to-end tests
├── public/                    # Favicon SVG, PWA icons (192/512), OG banner
├── src/
│   ├── app/                   # Shell, screens, components, theme, styles
│   ├── data/                  # Offline store, Firebase Auth/Firestore, imports
│   └── domain/                # Pure nutrition, OLS coaching, trends & validation
├── tests/                     # Integration, coaching engine & Firestore rules tests
├── firebase.json              # Multi-site Firebase Hosting & headers config
├── firestore.rules            # Per-user Firestore security rules
└── vite.config.ts             # Vite, Vitest & VitePWA manifest configuration
```

---

## Quick Start

### Run Locally (Offline Mode)

```bash
git clone https://github.com/JozefKovalcin/workout-progress-tracking-pwa.git
cd workout-progress-tracking-pwa
pnpm install
cp .env.example .env
pnpm dev
```

On the welcome screen, click **"Pokračovať lokálne (Offline)"** to start immediately without configuring Firebase or emulators.

### Verification Commands

```bash
pnpm lint         # Run ESLint across the repository
pnpm test         # Run unit & integration tests (Vitest)
pnpm build        # Type-check with tsc and build production bundle
pnpm test:e2e     # Run Playwright end-to-end tests
pnpm test:rules   # Test Firestore security rules (requires Java / emulator)
pnpm verify       # Run lint + test + build + rules + e2e
```

### Optional: Deploy to Firebase

1. Create a Firebase project with **Google Authentication** and **Cloud Firestore** enabled.
2. Fill in your public Firebase web config inside `.env` and set `VITE_USE_FIREBASE_EMULATORS=false`.
3. Deploy rules and hosting:

```bash
npx -y firebase-tools@latest deploy --only firestore:rules --project <YOUR_PROJECT_ID>
pnpm build
npx -y firebase-tools@latest deploy --only hosting --project <YOUR_PROJECT_ID>
```

All user data is strictly isolated under `users/{uid}` (`profile`, `dailyEntries`, `exercises`, `workoutTemplates`, `topSets`, `targetHistory`, `recommendations`).

---

## Security &amp; Disclaimer

PrepPulse is a personal fitness and nutrition tracking tool — **not** a medical device or a substitute for qualified medical or dietetic advice. Never commit production `.env` files, service-account keys, database exports, or personal health logs. See [SECURITY.md](SECURITY.md) for details.

## License

Released under the [MIT License](LICENSE).
