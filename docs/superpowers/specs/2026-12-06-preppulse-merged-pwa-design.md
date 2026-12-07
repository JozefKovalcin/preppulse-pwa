# PrepPulse – Dizajnová špecifikácia zlúčenia Lean Bulk Tracker PWA a PrepPilot

**Dátum:** 2026-12-06  
**Stav:** Návrh na schválenie (po brainstormingu)  
**Zdrojové projekty:**
- Existujúca PWA: `c:\Users\jozef\Documents\Tracker` (`lean-bulk-tracker`, React 19 + TypeScript + Vite + Firebase/Demo)
- Priložený nutričný cut tracker: `c:\Users\jozef\Downloads\PrepPilot (2).html`
- Vizuálna referencia schválená používateľom: `c:\Users\jozef\Downloads\prototyp_pr_miov_tr_ningov_a_nutri_n_pwa.html`

---

## 1. Zámer a kontext (Prečo to staviame)

Používateľ má dnes dva oddelené nástroje:
1. **Lean Bulk Tracker PWA** – má dobrý technický základ (offline PWA, lokálny demo režim aj Firebase Auth + Firestore synchronizáciu), ale zastaraný a neprehľadný dizajn, krkolomné zapisovanie tréningov (dlhý zoznam kariet, natvrdo 2 série na cvik, zložité prepínanie cvikov), podporu iba pre `lean_bulk`, zbytočne veľa denných polí (`pás`, `spánok`, `pripravenosť`, `kvalita tréningu`, delené `tréningové vs. voľné` kalórie) a porovnávanie sily výlučne voči historickému maximu (čo v diéte neférovo penalizuje udržanie sily).
2. **PrepPilot (`PrepPilot (2).html`)** – výborne premyslený offline nástroj pre chudnutie (14-dňová regresia + 7v7 + 21-dňové kontrolné okno, vedecké pásma poklesu váhy, FFM prepočet bielkovín, stop-hranica kalórií, ochrana pred RED-S a kolísaním vody, týždenný 1-klik regenerácie), no bez sledovania tréningov a bez cloudovej synchronizácie.

**Cieľom je zlúčiť oba projekty do jednej modernej, rýchlej a prehľadnej PWA (PrepPulse)** pre celoročné riadenie postavy a tréningu (**Cut + Lean Bulk + Maintenance**):
- **Jedlá sa v aplikácii nezapisujú** – používateľ si jedálniček ráta v aplikácii *Kalorické Tabuľky*; v PWA vidí cez deň svoj jasný denný cieľ (rovnaký každý deň) a večer za 10 sekúnd zapíše len výsledné súčty (`váha`, `kcal`, `P`, `S`, `T`).
- **Tréning v gyme nezdržuje (inšpirované RP Hypertrophy)** – výber šablóny 1 ťukom, prepínanie cvikov cez horizontálne pilulky, kompaktné riadky sérií s okamžitým odškrtávaním `✓`, mini časovač prestávky a výmena/vyhľadanie cviku cez výsuvný bottom-sheet.
- **Kontextové hodnotenie sily podľa fázy** – pri chudnutí (Cut) je udržanie sily (alebo rast relatívnej sily voči klesajúcej váhe) úspech a zelený signál, nie „pokles“.

---

## 2. Ciele, Mimo rozsahu (Non-goals) a Anti-ciele

### Ciele (Goals)
1. **Jednotný vedecký kalorický kouč** pre **Cut**, **Lean Bulk** a **Maintenance** postavený na regresnom jadre z PrepPilotu a odporúčaniach zo štúdií (ochrana svalov v diéte, minimalizácia tuku v objeme).
2. **10-sekundový denný zápis** iba 5 hodnôt (`váha`, `kalórie`, `proteín`, `sacharidy`, `tuky`) s jednotným denným kalorickým cieľom pre každý deň.
3. **Rýchly tréningový režim (štýl RP Hypertrophy)** so šablónami na 1 ťuk, ľubovoľným počtom sérií, automatickým predvyplnením z minulého tréningu, mini časovačom prestávky a okamžitou výmenou/pridaním cviku.
4. **Fázovo-sémantické vyhodnocovanie sily**, ktoré v diéte porovnáva výkon s východiskom fázy a oceňuje udržanie sily na zeleno.
5. **Prémiový moderný vizuál** podľa schválenej referencie (`prototyp_pr_miov_tr_ningov_a_nutri_n_pwa.html`) pri zachovaní plnej podpory tmavého aj svetlého režimu.
6. **Plynulý prenos dát** – priamy import doterajších záznamov z `PrepPilot (2).html` (HTML aj CSV) a spätná kompatibilita s existujúcimi dátami v `Tracker` (Firestore / JSON export).

### Mimo rozsahu (Non-goals)
- Databáza potravín, čiarové kódy, jedálničky a rátanie kalórií z jednotlivých jedál (riešia Kalorické Tabuľky).
- Denné zapisovanie obvodu pásu, krokov, minút kardia a subjektívnych škál 1–10 pre spánok, pripravenosť či kvalitu tréningu.
- Rozdielne kalorické/makro ciele pre tréningový vs. voľný deň (používateľ chce rovnaký cieľ každý deň).
- Automatizované viacmesačné mezocyklové dotazníky svalovej horúčky/pumpy (RP dotazníky po každej partii).

### Anti-ciele (Čo by znamenalo zlyhanie aj keby kód fungoval)
- Označiť nezvýšenie sily v diéte červenou farbou alebo hláškou „Výkon dole / pokles“, keď si používateľ drží váhy pri klesajúcej telesnej hmotnosti.
- Zobraziť všetky cviky dňa ako dlhú stenu rozbalených formulárov, v ktorej treba neustále scrollovať.
- Zablokovať zápis tréningu hláškou „Dnes je podľa rozvrhu voľno“.
- Tiché prepísanie kalorického cieľa bez vedomého potvrdenia používateľom.

---

## 3. Obmedzenia a pravidlá projektu (Constraints)

Podľa `AGENTS.md`, `DESIGN.md` a `CODEX_CHECKLIST.md`:
- **Stack:** Vite + React 19 + TypeScript + Firebase Auth + Firestore + `pnpm` + Vitest + Playwright.
- **Žiadny UI framework ani zbytočné závislosti:** nepridávať Tailwind runtime ani komponentové knižnice; celá vizuálna sústava z referenčného prototypu sa naimplementuje cez čisté CSS premenné a triedy v `src/app/styles.css` (plus existujúci `lucide-react` a `date-fns`).
- **Prístupnosť a mobilné ovládanie:** mobile-first rozloženie; všetky interaktívne prvky (tlačidlá, prepínače, odškrtávacie polia sérií, spodná navigácia) musia mať výšku/dotykovú plochu minimálne `44px` (`AGENTS.md`); sémantika sa nikdy nespolieha iba na farbu (vždy spárovaná s textovým odznakom/ikonou).
- **Svetlý aj tmavý režim (`AGENTS.md`):** primárny estetický smer vychádza z tmavého „obsidian glass“ vzhľadu referencie, pričom každá CSS premenná má definovaný aj čistý vysoko-kontrastný svetlý náprotivok (`prefers-color-scheme` + voliteľný prepínač témy v nastaveniach – *rozhodnutie návrhára*).
- **Firestore bezpečnosť a cesty:** zachovať pravidlá `users/{userId}/{document=**}` v `firestore.rules`; nemazať existujúce kolekcie používateľa a zabezpečiť plynulú migráciu/normalizáciu dokumentov `schemaVersion: 2 -> 3` pri čítaní.
- **Jazyk UI:** prirodzená, stručná slovenčina.

---

## 4. Zvažované architektonické prístupy (Approaches)

1. **Prístup A (Zvolený používateľom): Zjednotený model `v3` v existujúcej React/TS/Firebase PWA**
   - Existujúca infraštruktúra (`AuthGate`, `syncStore`, Firestore offline perzistencia, PWA manifest, Vitest/Playwright) ostáva základom, ale doména a UI sa vyčistia na schému `schemaVersion: 3`: jeden denný cieľ, 5-poľový denný zápis, spoločný regresný fázový kouč (Cut / Lean Bulk / Maintenance), šablónový tréning s variabilnými sériami a fázovým hodnotením sily, plus importér pre PrepPilot HTML/CSV aj migračný adaptér pre v2 dáta.
   - *Kompromis:* vyžaduje aktualizáciu existujúcich unit a e2e testov písaných pre v2 model (`waistCm`, `training/rest`, fixné 2 série).

2. **Prístup B (Zamietnutý): Dvojmotorový adaptér (ponechanie v2 Lean Bulk enginu vedľa pridaného PrepPilot Cut enginu)**
   - *Prečo zamietnutý:* pri prepnutí fázy by sa menila matematika výpočtu tempa aj vyžadované polia; v kóde by ostala duplicita a mŕtve polia (`pás`, `spánok`, delené kalórie).

3. **Prístup C (Zamietnutý): Nová PWA od nuly mimo existujúceho repozitára**
   - *Prečo zamietnutý:* zbytočné opätovné budovanie a testovanie už odladenej Firebase synchronizácie, offline režimu a CI pipeline.

---

## 5. Detailný návrh riešenia

### 5.1 Vizuálny systém a navigácia (podľa schválenej referencie)

- **Farebná a povrchová sústava (CSS Custom Properties):**
  - *Tmavá téma (predvolený vzhľad z referencie):* pozadie `--bg: #090B10` (`obsidian`), karty `--surface: #11151E` a `--elevated: #181E2B`, polopriehľadný sklenený prechod `.card-glass` s jemným horným odleskom `inset 0 1px 0 rgba(255,255,255,0.06)` a okrajom `rgba(255,255,255,0.08)`.
  - *Svetlá téma (automatická/prepínateľná parita – rozhodnutie návrhára):* `--bg: #F4F6FA`, `--surface: #FFFFFF`, `--elevated: #EEF2F7`, jemné okraje `rgba(15,23,42,0.09)` a plný kontrast WCAG AA pre texty aj odznaky.
  - *Dynamický fázový akcent a ambientná žiara:*
    - **Cut (Diéta):** Emerald / Teal (`#10B981` → `#2DD4BF`)
    - **Lean Bulk (Objem):** Indigo / Violet (`#6366F1` → `#A78BFA`)
    - **Maintenance (Udržiavanie):** Sky / Cyan (`#0EA5E9` → `#38BDF8`) *(rozhodnutie návrhára)*
  - *Farby makier:* Proteín = Rose (`#F43F5E`), Sacharidy = Sky (`#0EA5E9`), Tuky = Amber (`#F59E0B`).
  - *Typografia:* systémový/webový `Inter` pre rozhranie + `JetBrains Mono` (`font-variant-numeric: tabular-nums`) pre všetky číselné hodnoty, váhy, kalórie, tempá a časovač.
- **Rozloženie a navigácia:**
  - Plávajúca sklenená spodná lišta (`backdrop-filter: blur(20px)`) so **4 sekciami** *(rozhodnutie návrhára: v referencii boli 3 taby, 4. tab `Profil` sprístupní správu fáz, šablón, histórie denníka, importu PrepPilotu a účtu bez zahltenia prvých troch obrazoviek)*:
    1. **Dnes** (denný cieľ, kruhový progres, fázový kouč, rýchly 5-poľový zápis)
    2. **Tréning** (1-klik šablóny, pilulky cvikov, mini časovač, tabuľka sérií, bottom-sheet výmena cviku)
    3. **Progres** (14d/7v7/relatívna sila KPI karty, vyhladený SVG graf váhy a sily, prehľad vedeckých pásiem)
    4. **Profil** (prepínanie fázy a vedeckých pásiem, šablóny a cviky, denník záznamov s editáciou/mazaním, import CSV/HTML z PrepPilotu, JSON export/import, Firebase/Demo účet)
  - Namiesto blokujúcich `alert()` a skákajúcich chybových boxov sa použije neblokujúci animovaný horný **Toast** (a pri deštruktívnych akciách potvrdzovací modál).

---

### 5.2 Dátový model `schemaVersion: 3` a migrácia

Cesty vo Firestore pod `users/{uid}` ostávajú plne kompatibilné s `firestore.rules`:
- `profile/main` (`TrackerProfile`)
- `dailyEntries/{date}` (`DailyEntry`)
- `exercises/{exerciseId}` (`Exercise`)
- `workoutTemplates/{templateId}` (`WorkoutTemplate` – nová kolekcia; pri prvom načítaní účtu bez `workoutTemplates` sa existujúce zapnuté `trainingDays` automaticky skonvertujú na šablóny, napr. `Pondelok – Push` -> šablóna, aby používateľ neprišiel o rozložené cviky – *rozhodnutie návrhára*)
- `topSets/{date}__{exerciseId}` (`TopSet` – rozšírené o variabilné pole `sets` dĺžky `1..12` a `templateId?`)
- `targetHistory/{id}` (`TargetPeriod`)
- `recommendations/{id}` (`StoredRecommendation`)

#### Hlavné dátové štruktúry (`v3`):

1. **`DailyEntry` (iba 5 používateľských polí + dátum):**
   - `date: LocalDate`
   - `weightKg?: number` (`25–400 kg`)
   - `calories?: number` (`400–10 000 kcal`)
   - `proteinGrams?: number` (`0–1 000 g`)
   - `carbsGrams?: number` (`0–1 500 g`)
   - `fatGrams?: number` (`0–500 g`)
   - `updatedAtMs: number`
   - *Pravidlo automatického prepočtu (z PrepPilotu):* ak používateľ zadá `P`, `S`, `T` a pole `calories` nechá prázdne (alebo upravuje makrá v režime auto-prepočtu), `calories = Math.round(P * 4 + C * 4 + F * 9)`. Ak zadá iba `calories` bez makier, záznam je takisto platný. Aspoň jedno z polí (`weightKg`, `calories`, `P/S/T`) musí byť vyplnené. Staré polia (`waistCm`, `sleepScore` atď.) sa pri čítaní zo starých dokumentov bezpečne ignorujú.

2. **`NutritionPhase` a `PhasePreset` v `TrackerProfile`:**
   - `phase: "cut" | "lean_bulk" | "maintenance"`
   - `preset: "cut_early" | "cut_lean" | "cut_stage" | "bulk_novice" | "bulk_intermediate" | "bulk_advanced" | "maintenance"`
   - `phaseStartedAtDate: LocalDate` (aktualizuje sa pri prepnutí fázy; slúži ako referenčný bod pre udržanie sily v diéte!)
   - `customTargetMinPct?: number` & `customTargetMaxPct?: number` (voliteľné vlastné hranice tempa; ak prázdne, platí vedecký preset)
   - `tolerancePctPoints: number` (predvolene `0.15` p. b., rozsah `0–0.30`)
   - `calorieFloorKcal: number` (osobná stop-hranica v cute, predvolene `1400` kcal)
   - `dailyTargets: MacroTargets` (`{ calories, proteinGrams, carbsGrams, fatGrams }` – jednotný denný cieľ pre každý deň)
   - Voliteľné telesné údaje pre výpočet makier a počiatočného TDEE: `sex?: "male" | "female"`, `ageYears?: number`, `heightCm?: number`, `experienceYears?: number`, `bodyFatPercent?: number`, `measuredRmrKcal?: number`, `activityFactor?: number`.
   - Bezpečnostné a regeneračné stavy (z PrepPilotu):
     - `waterFluctuation: boolean` (dočasne pozastaví úpravu kalórií)
     - `redWarningSigns: boolean` (okamžitá bezpečnostná pauza znižovania kcal)
     - `weeklyRecovery?: "good" | "worse"` a `weeklyRecoveryDate?: LocalDate` (platnosť 7 dní)

3. **`WorkoutTemplate` (1-klikové šablóny tréningu):**
   - `id: string`
   - `name: string` (napr. `"Push A"`, `"Pull A"`, `"Legs A"`)
   - `order: number`
   - `exercises: Array<{ exerciseId: string; targetSets: number }>` (predvolene `targetSets = 3` – *rozhodnutie návrhára*)
   - `archivedAtMs?: number`

4. **`TopSet` / Záznam odcvičeného cviku v daný deň:**
   - `id: "${date}__${exerciseId}"`
   - `date: LocalDate`
   - `exerciseId: string`
   - `templateId?: string` (používa sa na automatické určenie ďalšej šablóny „Na rade“)
   - `sets: Array<{ weightKg: number; reps: number; rir: number; estimated1RmKg: number; completed: boolean }>` (`1..12` sérií)
   - Top-level polia `weightKg`, `reps`, `rir`, `estimated1RmKg` sa ukladajú z **najlepšej odškrtnutej série** (`completed: true` s najvyšším `estimated1RmKg`; ak žiadna séria nie je odškrtnutá, záznam sa pri opustení neukladá resp. zmaže). **Porovnávanie výkonu (`workoutE1Rm`) berie vždy túto najlepšiu odškrtnutú sériu cviku, nie priemer všetkých sérií** *(rozhodnutie návrhára – pridané ľahšie „back-off“ série tak nikdy falošne neznížia priemerné e1RM cviku)*.
   - `note?: string`, `updatedAtMs: number`.

---

### 5.3 Zjednotený vedecký kalorický kouč (`Cut` + `Lean Bulk` + `Maintenance`)

#### Vedecky prednastavené pásma (signed zmena hmotnosti za týždeň, kde `−` = pokles, `+` = rast)

| Fáza & Preset | Cieľové tempo (%/týž.) | Odporúčané bielkoviny | Odporúčané tuky | Zdrojové štúdie |
|---|---|---|---|---|
| **Cut · Začiatok (`cut_early`)** | `−0,90 %` až `−0,50 %` | `2,3–3,1 g/kg FFM` *(bez BF%: `1,8–2,4 g/kg`)* | `15–30 % kcal` *(min. `0,5 g/kg`)* | Garthe et al. (2011), Helms et al. (2014), ISSN |
| **Cut · Nízky tuk (`cut_lean`)** | `−0,70 %` až `−0,40 %` | `2,3–3,1 g/kg FFM` *(bez BF%: `2,0–2,5 g/kg`)* | `15–30 % kcal` *(min. `0,5 g/kg`)* | Helms et al. (2014), Hector & Phillips (2018) |
| **Cut · Záver / Stage (`cut_stage`)** | `−0,50 %` až `−0,25 %` | `2,4–3,1 g/kg FFM` | `15–25 % kcal` *(min. `0,5 g/kg`)* | Helms et al. (2014), IOC REDs (2023) |
| **Lean Bulk · Pokročilý (`bulk_advanced`, >4 r.)** | `+0,10 %` až `+0,20 %` | `1,6–2,2 g/kg` váhy | `20–30 % kcal` | Helms et al. (2023), Iraki et al. (2019) |
| **Lean Bulk · Stredne pokročilý (`bulk_intermediate`, 2–4 r.)** | `+0,15 %` až `+0,30 %` | `1,6–2,2 g/kg` váhy | `20–30 % kcal` | Iraki et al. (2019), Morton et al. (2018) |
| **Lean Bulk · Mierne pokročilý (`bulk_novice`, <2 r.)** | `+0,25 %` až `+0,45 %` | `1,6–2,2 g/kg` váhy | `20–35 % kcal` | Iraki et al. (2019), Slater et al. (2019) |
| **Maintenance · Prechod (`maintenance`)** | `−0,15 %` až `+0,15 %` | `1,6–2,2 g/kg` váhy | `20–30 % kcal` | Stabilizácia glykogénu a TDEE |

#### Matematika výpočtu tempa a TDEE (zjednotená z PrepPilotu + Trackera)
Okno sa ukotví na posledný platný záznam (`lastDate <= today`):
- **Hlavné tempo (`primaryRatePctPerWeek`):** 14-dňová lineárna regresia zo skutočných dátumov vážení v okne `[last - 13 .. last]`. Sklon `slope` (kg/deň) sa prepočíta na percentuálnu týždennú zmenu voči odhadovanej váhe na začiatku 14-dňového okna: `+700 * slope / startWeight` (`−` pri poklese, `+` pri náraste).
- **Krátkodobé tempo (`shortRatePctPerWeek`):** porovnanie dvoch susedných 7-dňových priemerov (`recent` `[0..6]` vs. `previous` `[7..13]`): `((recentWeight - previousWeight) / previousWeight) * 100`.
- **Kontrolné 21-dňové tempo (`longRatePctPerWeek`):** prvý a posledný týždeň z 21 dní (`older` `[14..20]` vs. `recent` `[0..6]`): `((recentWeight - olderWeight) / olderWeight) * 50`.
- **Adaptívne TDEE:** z 14-dňového priemeru kalórií a týždennej zmeny hmotnosti v kg (`avgKcal14 - (weeklyWeightChangeKg * 7700) / 7`), vyhladené faktorom `0.3` voči predošlému odhadu, ohraničené `1200–6000 kcal`.

#### Ochranné brzdy a pravidlá kalorických korekcií
V poradí priority:
1. **`redWarningSigns === true`:** červený stav `BEZPEČNOSTNÁ PAUZA` – žiadne znižovanie kalórií, odporúčanie skontrolovať energetickú dostupnosť a regeneráciu.
2. **Staré dáta (`today - lastDate > 7` dní):** `STARŠIE ÚDAJE` – výzva doplniť záznamy.
3. **`waterFluctuation === true`:** `NARUŠENÝ TREND` – ponechať príjem, kým sa voda (napr. po kreatíne alebo refeede) neustáli.
4. **Nedostatok dát:** každý z posledných dvoch týždňov (`recent` aj `previous`) potrebuje **aspoň 4 váženia** a **aspoň 5 záznamov kalórií** (presne ako v PrepPilote). Ak chýbajú, zobrazí sa presný počet chýbajúcich dní.
5. **Príliš čerstvá zmena cieľa, nedodržanie cieľa alebo nestabilný príjem *(rozhodnutie návrhára)*:**
   - Ak od poslednej zmeny kalorického cieľa/fázy ubehlo `< 14` kalendárnych dní, kouč zobrazí `VYHODNOCUJEME ZMENU` (okrem prípadu príliš rýchleho chudnutia v cute, kde bezpečnosť vyhráva a navrhne pridať kalórie okamžite).
   - Ak sa 7-dňový priemer zjedených kalórií medzi týždňami líši o `>= 100 kcal/deň`, zobrazí `ZMENENÝ PRÍJEM`.
   - **Kontrola dodržiavania cieľa (Adherence Guard):** ak sa 14-dňový priemer reálne zjedených kalórií odchyľuje od nastaveného `dailyTargets.calories` o `> 10 %`, kouč neupravuje nesledovaný cieľ naslepo, ale zobrazí `NEDODRŽANÝ CIEĽ` (*„Najprv stabilizuj príjem blízko cieľa X kcal, reálny priemer bol Y kcal“*) – s výnimkou príliš rýchleho chudnutia v cute, kde navrhne bezpečné zvýšenie vychádzajúce z `Math.max(dailyTargets.calories, Math.round(kcal7)) + krok`.
6. **Smerové korekcie podľa fázy (s toleranciou `±tolerancePctPoints`, predvolene `0,15 p. b.`):**
   - **Vo fáze `cut` (cieľové pásmo záporné, napr. `[−0,70 %, −0,40 %]`):**
     - *Príliš rýchly pokles* (hlavné tempo pod `targetMin - tolerance` a krátkodobé pod `targetMin`; prípadne je regenerácia `worse` / opakovaný pokles sily v gyme a obe tempá sú pod `targetMin`): navrhne **zvýšiť o `+100 kcal`** (`+50 kcal` navyše ak je odchýlka `>= 0,20 p. b.` za prahom, `+50 kcal` navyše pri zhoršenej regenerácii / páde sily).
     - *Príliš pomalý pokles* (obe tempá nad `targetMax + tolerance`, napr. pomalšie než `−0,25 %/týž.`): ak ešte nie je potvrdená týždenná regenerácia `good` (alebo v gyme opakovane padá sila), vypýta kontrolu regenerácie; ak je `good`, navrhne **znížiť o `−100 kcal`** (`−150 kcal` pri odchýlke `>= 0,20 p. b.`), nikdy však pod `calorieFloorKcal`.
   - **Vo fáze `lean_bulk` (cieľové pásmo kladné, napr. `[+0,10 %, +0,20 %]`):**
     - *Príliš rýchle priberanie* (hlavné tempo nad `targetMax + tolerance` a krátkodobé nad `targetMax`): navrhne **znížiť o `−100 kcal`** (`−150 kcal` ak `>= 0,20 p. b.` nad prahom), aby sa neukladal zbytočný tuk.
     - *Pomalé priberanie / chudnutie v bulku* (obe tempá pod `targetMin - tolerance`): navrhne **zvýšiť o `+100 kcal`** (`+150 kcal` ak váha reálne klesá `< −0,10 %/týž.`).
   - **Vo fáze `maintenance` (`[−0,15 %, +0,15 %]`):**
     - Ak obe tempá prekročia `+0,15 % + tolerancia` → `−100 kcal`; ak klesnú pod `−0,15 % − tolerancia` → `+100 kcal`.
7. **Potvrdenie zmeny a prepočet makier *(rozhodnutie návrhára)*:**
   - Nový navrhovaný cieľ sa počíta od aktuálneho **`dailyTargets.calories ± krok`** (zaokrúhlené na `10 kcal`).
   - Pri úprave kalórií ostávajú gramy bielkovín a tukov zachované a rozdiel absorbujú sacharidy; ak by sacharidy klesli pod `50 g`, tuky sa znížia smerom k bezpečnostnému minimu `0,5 g/kg` a zvyšok dorovná varovanie/stop-hranica.
   - Tlačidlo **„Upraviť cieľ na X kcal“** uloží nový `TargetPeriod` a zapíše rozhodnutie `accepted`. Tlačidlo **„Ponechať aktuálny“** uloží rozhodnutie `rejected` a posunie štart pozorovacieho okna o **7 dní** (aby rovnaký návrh nevyskakoval po každom dni, kým sa nenazbierajú nové dáta).

---

### 5.4 Fázovo-inteligentné hodnotenie sily (koniec penalizácie v diéte)

V `src/domain/performance.ts` a `src/domain/trends.ts` sa hodnotenie sily riadi aktívnou fázou:

1. **Referenčný výkon (Baseline) a výpočet `e1RM` *(rozhodnutie návrhára)*:**
   - Pre každý cvik v daný deň sa za reprezentatívne `workoutE1Rm` berie **najlepšia odškrtnutá séria** (najvyššie `estimated1RmKg` spomedzi `completed: true`), takže pridanie ľahších dorážacích (back-off) sérií neznižuje hodnotený výkon.
   - Výkon cviku v **Cute** a **Maintenance** sa vyhodnocuje voči dvom kotvám, aby nezlyhal ani pri postupnom plazivom úbytku sily, ani pri jednorazovom odvodnení glykogénu na začiatku diéty:
     - **`previous`** – posledný odcvičený tréning daného cviku (krátkodobá zmena `Δ_prev`),
     - **`phaseBaseline`** – najlepší výkon cviku v prvých 14 dňoch aktuálnej fázy, resp. posledný tréning pred `phaseStartedAtDate` (kumulatívna zmena vrámci fázy `Δ_base`).
   - Zároveň sa počíta **Relatívna sila** = `workoutE1Rm / priemerná 7d hmotnosť` (na obrazovke `Progres` sa zobrazuje ako priemerná percentuálna zmena relatívnej sily naprieč porovnateľnými cvikmi od `phaseStartedAtDate`).

2. **Sémantika stavov a farieb podľa fázy *(rozhodnutie návrhára)*:**
   - **Vo fáze `cut` a `maintenance`:**
     - `Δ_prev >= +1,0 %` (a `Δ_base >= 0 %`) → **Zelená (`Progres v diéte` / `Nový PR`)**
     - `Δ_prev >= −2,5 %` **A ZÁROVEŇ** (`Δ_base >= −3,5 %` ALEBO relatívna sila `e1RM/kg` neklesla o viac než `1,0 %`) → **Zelená (`Sila udržaná · cieľ splnený`)**!
     - Jednorazový pokles `Δ_prev < −2,5 %` alebo kumulatívny pokles `Δ_base < −3,5 %` bez potvrdenia v ďalšom tréningu → **Oranžová (`Mierny výkyv · sleduj ďalší tréning`)**
     - Opakovaný pokles: v 2 po sebe idúcich tréningoch je výkon o `<= −3,0 %` nižší než pred nimi **alebo** oba tréningy ležia `<= −4,5 %` pod `phaseBaseline` (aj po zohľadnení relatívnej sily) → **Červená (`Pokles sily · skontroluj regeneráciu/deficit`)** (tento signál sa automaticky prenesie aj do karty kalorického kouča).
   - **Vo fáze `lean_bulk`:**
     - `Δ_prev >= +0,5 %` (alebo pridané opakovanie/váha pri rovnakom RIR) → **Zelená (`Progres` / `PR`)**
     - `Δ_prev` medzi `−2,0 %` a `+0,5 %` → **Neutrálna (`Stabilné · skús +1 opak. alebo +2,5 kg`)**
     - Opakovaný pokles `<= −2,5 %` v 2 tréningoch → **Oranžová/Červená (`Pokles výkonu · skontroluj objem a príjem`)**.

---

### 5.5 Tréningový tok v štýle RP Hypertrophy (`TrainingScreen`)

1. **Pás šablón na 1 ťuk:**
   - Horizontálny pás šablón (`Push A`, `Pull A`, `Legs A`…) + tlačidlo `+ Šablóny`.
   - Aplikácia pozrie posledný uložený tréning (`topSets` zoradené podľa dátumu/času s `templateId`) a nasledujúcu šablónu v poradí označí štítkom **`Na rade`** a predvyberie ju, pokiaľ dnes ešte nebol začatý iný tréning.
   - Zmena dátumu tréningu ostáva dostupná jedným ťukom v záhlaví (pre spätné dopísanie včerajšieho tréningu).
2. **Prepínacie pilulky cvikov + Mini časovač prestávky:**
   - Pod šablónou sú horizontálne pilulky cvikov dnešného tréningu (`1. Bench Press ✓`, `2. Šikmé tlaky`, `3. Upažovanie`, `+ Cvik`). Zelená fajka `✓` sa na pilulke rozsvieti, keď sú všetky série cviku odškrtnuté.
   - Vpravo vedľa piluliek je kompaktný **Mini časovač prestávky** (predvolene `2:00`, tapnutím na časovač možnosť prepnúť `1:30 / 2:00 / 3:00` alebo zastaviť – *rozhodnutie návrhára*). Odškrtnutie série `✓` časovač automaticky spustí odznova; po uplynutí ukáže toast `Prestávka skončila · Ďalšia séria!`.
3. **Karta aktívneho cviku:**
   - Zobrazuje partiu, odporúčané opakovania (`6–10 opak.`), názov cviku, tlačidlo `⇄ Vymeniť` a fázový banner sily (napr. v cute zelený banner `Sila udržaná · Minule: 100 kg × 8 @ RIR 2 · Začiatok cutu: 100 kg × 8`).
   - Tabuľka sérií na 1 riadok: `# | Predtým | Váha (kg) | Opak. | RIR | ✓`.
   - Pre neodškrtnuté série sa predvyplnia hodnoty z posledného odcvičenia daného cviku (aby stačilo upraviť jedno číslo a ťuknúť `✓`).
   - Tapnutie na `✓` (dotyková plocha min. `44×44 px`) okamžite validuje a uloží stav cviku do úložiska (netreba stláčať zvlášť „Uložiť formulár“). Ak používateľ upraví číslo už odškrtnutej série, zmena sa priebežne uloží.
   - Tlačidlá `+ Pridať sériu` a `− Odobrať sériu` (`1..12` sérií) + rozbaľovacia poznámka k cviku.
4. **Slide-up modál „Vymeniť / Pridať cvik“:**
   - Okamžité fulltextové vyhľadávanie (bez diakritiky), horizontálne filtre svalových partií (`Všetko`, `Hrudník`, `Chrbát`, `Nohy`, `Ramená`, `Ruky`, `Brucho`), možnosť jedným ťukom vytvoriť nový cvik ak v zozname ešte nie je, a prepínač rozsahu výmeny: **„Iba dnes“** (predvolené) vs. **„Uložiť aj do šablóny“** *(rozhodnutie návrhára)*.

---

### 5.6 Obrazovka `Profil` (Fázy, Denník, Import z PrepPilotu a Účet)

Aby prvé tri obrazovky ostali vzdušné a rýchle ako v referenčnom prototype, správa sa sústredí do 4. záložky **Profil**:
1. **Nastavenie fázy a cieľov:** výber `Cut / Lean Bulk / Maintenance`, výber vedeckého presetu (s automatickým zobrazením odporúčaného pásma a makier), voliteľná kalkulačka počiatočného príjmu (Mifflin–St Jeor / Cunningham / merané RMR) s výslovným tlačidlom „Použiť vypočítané ciele“, osobná stop-hranica kcal a prepínače `Kolísanie vody` / `Výstražné príznaky`.
2. **Správa šablón a katalógu cvikov:** vytváranie, premenovanie, zmena poradia šablón a cvikov, archivácia nepoužívaných cvikov.
3. **Denník záznamov (z PrepPilotu):** prehľadná tabuľka/zoznam všetkých denných záznamov (`Dátum, kg, kcal, P, S, T`) s možnosťou upraviť alebo zmazať ľubovoľný historický deň.
4. **Import, zálohovanie a režimy úložiska *(rozhodnutie návrhára)*:**
   - **Dostupnosť Offline / Lokálneho režimu aj v produkcii:** Na úvodnej obrazovke (`AuthGate`) bude dostupné prihlásenie cez **Google (Firebase Cloud)** aj tlačidlo **„Pokračovať lokálne v prehliadači (Offline)“** (bez obmedzenia len na emulátor), aby aplikácia fungovala plnohodnotne aj bez cloudu rovnako ako pôvodný PrepPilot. Ak používateľ neskôr v `Profile` pripojí Google účet, aplikácia mu ponúkne jednosmerné zlúčenie (upsert) lokálnych záznamov do cloudu.
   - **Import z PrepPilotu (`.html` alebo `.csv`) funguje v Lokálnom aj Cloud režime:**
     - Pri nahraní súboru `PrepPilot (2).html` parser vytiahne vložený JSON objekt (`profile` + `entries`), skonvertuje záznamy (`date, weight, kcal, p, c, f`) do `dailyEntries` a bezpečne ich zlúči (upsert po dávkach max. 400 zápisov na Firestore `writeBatch`, bez mazania tréningov či iných kolekcií) s potvrdením pri prepise zhodných dátumov; voliteľne prenesie aj profilové údaje (`sex, age, height, experience, floor`).
     - Pri nahraní `PrepPilot-data.csv` spracuje bodkočiarkový aj čiarkový formát vrátane slovenských desatinných čiarok (`84,5`).
   - **Export CSV denníka** a **kompletný JSON Export / Import (`v3`, spätne kompatibilný s `v2`)** – v Cloud režime funguje JSON import ako bezpečný **merge/upsert** po dávkach (nemaže existujúce cloud dokumenty mimo importu, v súlade s bezpečnostným pravidlom v `UX_FLOWS.md`), v Lokálnom režime umožní výber *Zlúčiť* alebo *Nahradiť*.
   - **Účet a synchronizácia:** stav synchronizácie, prepínač témy (`Tmavá [predvolená] / Svetlá / Systém`) a odhlásenie.

---

## 6. Čo je ponechané na implementátora (Left to the Builder)

- Rozdelenie UI do menších React komponentov v `src/app/components/` a `src/app/screens/`.
- Konkrétne názvy interných CSS premenných a animácií v `src/app/styles.css`, pokiaľ verne reprodukujú vzhľad schválenej referencie v tmavom režime, plnú čitateľnosť v svetlom režime a minimálnu výšku ovládacích prvkov `44px`.
- Presné znenie pomocných textov a prázdnych stavov v slovenčine pri dodržaní vecného, stručného tónu.
- Štruktúra unit testov (`tests/`), Firestore rules testov (`tests/rules/`) a Playwright e2e testov (`e2e/`) tak, aby `pnpm verify` prechádzal na zeleno.
