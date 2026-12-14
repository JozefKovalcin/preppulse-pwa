# PrepPulse — Cut & Lean Bulk PWA

[![CI](https://github.com/JozefKovalcin/workout-progress-tracking-pwa/actions/workflows/ci.yml/badge.svg)](https://github.com/JozefKovalcin/workout-progress-tracking-pwa/actions/workflows/ci.yml)
![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)

**PrepPulse** (`schemaVersion: 3`) je mobilná React/TypeScript/Firebase PWA zlučujúca pôvodný **Lean Bulk Tracker** s nutričným regresným koučom z **PrepPilotu** do jednej aplikácie pre celoročné riadenie postavy a tréningu (**Cut**, **Lean Bulk** a **Maintenance**).

## Hlavné funkcie

- **10-sekundový večerný zápis (`Dnes`):** Jedlá si rátaš v *Kalorických Tabuľkách*; v PrepPulse cez deň vidíš jasný denný cieľ (rovnaký pre každý deň) a večer zapíšeš len 5 čísel (`váha`, `kalórie`, `proteín`, `sacharidy`, `tuky`) s automatickým prepočtom `4/4/9 kcal` alebo 1-klikom `↺ Včerajšok`.
- **Vedecký fázový kalorický kouč (`Cut` / `Lean Bulk` / `Maintenance`):**
  - 14-dňová OLS lineárna regresia (`hlavné tempo`), 7v7 krátkodobý priemer a 21-dňové kontrolné okno.
  - Vedecké pásma zo štúdií (*Garthe 2011*, *Helms 2014/2023*, *Iraki 2019*, *IOC REDs 2023*) vrátane FFM prepočtu bielkovín v diéte a minimalizácie tuku v objeme.
  - Adaptívne TDEE, osobná stop-hranica kalórií (`calorieFloorKcal`), ochrana pred RED-S, kolísaním vody, 10 % kontrola dodržiavania cieľa a týždenný 1-klik kontroly regenerácie.
  - Žiadne tiché prepisovanie cieľov — každú úpravu kalórií potvrdzuješ ručne.
- **Tréning v štýle RP Hypertrophy (`Tréning`):**
  - Šablóny na 1 ťuk (`Push A`, `Pull A`, `Legs A`…) s automatickým odznakom **`Na rade`** bez blokovania rozvrhom voľných dní.
  - Horizontálne pilulky cvikov, automatický mini časovač prestávky (`1:30 / 2:00 / 3:00`), ľubovoľný počet sérií (`1..12`) s okamžitým odškrtávaním `✓` a slide-up vyhľadávanie/výmena cvikov (`Iba dnes` vs. `Uložiť aj do šablóny`).
- **Fázovo-inteligentné hodnotenie sily (`Progres` & `Tréning`):**
  - Porovnáva **najlepšiu odškrtnutú sériu dňa** (ľahšie back-off série nikdy falošne neznížia e1RM).
  - V diéte (`Cut`) je udržanie sily (alebo rast relatívnej sily `e1RM / kg`) vyhodnotené **na zeleno (`Sila udržaná`)**, nie ako pokles.
- **Priamy import z PrepPilotu a dvojaký režim úložiska (`Profil`):**
  - Plnohodnotný **Lokálny Offline režim** (`localStorage`) aj **Firebase Cloud režim** (Google Auth + Firestore offline perzistencia).
  - Import priamo zo súborov **`PrepPilot.html`**, **`PrepPilot-data.csv`** (vrátane bodkočiarky a desatinných čiarok) aj **JSON záloh (`v2` aj `v3`)**, plus CSV/JSON export a história denníka.
- **Obsidian-Glass dizajn + Svetlá téma:** Čisté CSS premenné bez UI frameworku, dynamický fázový akcent (Emerald / Indigo / Sky), `Inter` + `JetBrains Mono` (`tabular-nums`) a dotykové plochy `>= 44 px`.

## Stack

- **Frontend & PWA:** Vite, React 19, TypeScript, `vite-plugin-pwa`, `lucide-react`, `date-fns`
- **Úložisko:** Lokálny Offline režim (`localStorage`) alebo Firebase Auth + Cloud Firestore
- **Testy & Kvalita:** Vitest, Testing Library, Playwright, `@firebase/rules-unit-testing`, ESLint, `pnpm`

## Lokálne spustenie

```bash
pnpm install
cp .env.example .env
pnpm dev
```

Na úvodnej obrazovke môžeš kliknúť na **„Pokračovať lokálne (Offline)“** bez akéhokoľvek nastavovania Firebase projektu alebo emulátorov.

## Overovacie príkazy

```bash
pnpm verify      # spustí lint + unit testy + produkčný build
pnpm test:e2e    # Playwright end-to-end testy
pnpm test:rules  # testy Firestore bezpečnostných pravidiel (vyžaduje Firebase emulátor / Javu)
```

## Cloud / Firebase nasadenie

1. Vytvor Firebase projekt so zapnutým Google Authentication a Cloud Firestore.
2. Vyplň verejné webové kľúče do `.env` a nastav `VITE_USE_FIREBASE_EMULATORS=false`.
3. Nasaď pravidlá a hosting:

```bash
npx -y firebase-tools@latest deploy --only firestore:rules --project tracker-26f7b
pnpm build
npx -y firebase-tools@latest deploy --only hosting --project tracker-26f7b
```

Produkčná URL: `https://preppulse-pwa.web.app` (pôvodná adresa `https://tracker-26f7b.web.app` sa automaticky presmeruje na novú URL).

Všetky používateľské dokumenty sú izolované pod `users/{uid}` (`profile`, `dailyEntries`, `exercises`, `workoutTemplates`, `topSets`, `targetHistory`, `recommendations`).

## Bezpečnosť a licencia

PrepPulse je osobný tréningový a nutričný nástroj, nie zdravotnícka pomôcka ani náhrada lekárskeho odporúčania. Nikdy necommituj súkromné kľúče, produkčné `.env` súbory ani osobné exporty dát. Viac v [SECURITY.md](SECURITY.md).

Vydané pod licenciou [MIT](LICENSE).
