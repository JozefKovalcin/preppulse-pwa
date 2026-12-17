# DESIGN_SYSTEM.md

Jednotný anti-glare dizajnový systém aplikácie **PrepPulse** (`Dnes`, `Tréning`, `Progres`, `Profil`, modaly, grafy, toasty, mobilné aj desktopové zobrazenie).

## 1. Základné princípy

- **Zákaz čistej bielej a čiernej:** Kdekoľvek v CSS, JSX, SVG alebo HTML je zakázané používať `#FFFFFF` (`white`, `rgb(255, 255, 255)`) a `#000000` (`black`, `rgb(0, 0, 0)`).
- **Žiadny neón, gradienty ani žiara:** Nepoužívaj `linear-gradient`, `radial-gradient`, rozmazané pozadia (`.ambient-glow`) ani farebné `box-shadow` žiary. Hĺbku tvorí výhradne kontrast povrchov (`--bg-canvas` → `--bg-surface` → `--bg-subtle`) a `1px` okraje (`--border-subtle`).
- **Predvolený svetlý režim („Kindle papier“):** Aplikácia štartuje v teplom matnom svetlom režime (`data-theme="light"`), s voliteľným teplým matným tmavým režimom (`data-theme="dark"`) uloženým v `localStorage` (`preppulse-theme`).
- **Dotykové ciele a prístupnosť:** Všetky interaktívne prvky (tlačidlá, inputy, segmentované prepínače, spodná navigácia, `✓` v tréningu) musia mať výšku aspoň **44 px**. Význam trendu nikdy neurčuj iba farbou — vždy pridaj slovenský status alebo kontextový popis.

---

## 2. Globálne CSS premenné (`src/app/styles.css`)

| Premenná | Svetlý režim (`:root`, `[data-theme="light"]`) | Tmavý režim (`[data-theme="dark"]`) | Účel |
|---|---|---|---|
| `--bg-canvas` | `#E8E3D9` | `#141413` | Pozadie stránky (teplý kameň / matný uhlík) |
| `--bg-surface` | `#F5F2EB` | `#1C1B19` | Karty sekcií, ľavý sidebar, spodná navigácia, modaly |
| `--bg-subtle` | `#ECE7DD` | `#252421` | Zapustené inputy, tabuľky, vnútorné boxy, hover stavy |
| `--border-subtle` | `#D8D2C5` | `#302E2A` | Jemné `1px` okraje kariet, deliacich čiar a mriežok grafov |
| `--text-primary` | `#21201D` | `#EAE6DD` | Hlavné nadpisy, primárne hodnoty a aktívny text |
| `--text-secondary` | `#5F5C54` | `#A39E93` | Popisy polí, sekundárny text, neaktívne položky |
| `--text-muted` | `#8A867C` | `#757168` | Pomocné popisy, osi grafov, jednotky, placeholdery |
| `--btn-primary-bg` | `#262522` | `#EAE6DD` | Pozadie primárneho tlačidla |
| `--btn-primary-text` | `#F5F2EB` | `#141413` | Text primárneho tlačidla |
| `--accent-forest` | `#216648` | `#4E9A74` | Kalórie, optimálne pásmo tempa, splnený cieľ / úspech |
| `--accent-signal` | `#B8401C` | `#D96B43` | Proteín, prekročenie limitu, rizikový trend, mazanie |
| `--accent-cobalt` | `#26568C` | `#5E8EC4` | Sacharidy, sekundárne metriky, graf sily (`e1RM`), textové akcie |
| `--accent-ochre` | `#966414` | `#C79A46` | Tuky, mierne upozornenie, lokálny/offline stav |

---

## 3. Typografia

- **UI Sans (`--font-sans`):** `"Space Grotesk", "Inter", system-ui, sans-serif` — všetky nadpisy (`h1`–`h3`), názvy kariet, popisy polí (`label`), tlačidlá, navigácia a vysvetlivky v prirodzenej veľkosti písmen (sentence case).
- **Číselný Monospace (`--font-mono`, trieda `.mono`):** `"JetBrains Mono", ui-monospace, monospace` s `font-variant-numeric: tabular-nums` — **výhradne** na čísla, váhy, kalórie, makrá, série/opakovania/RIR, časovač prestávky a dátumy.
- **Zákaz „bločkových“ labelov:** Nepoužívaj `10px` uppercase monospace nadpisy ani roztiahnutý `letter-spacing` s `text-transform: uppercase`. Sekčné podnadpisy (`.section-kicker`) používajú `--font-sans` (`0.8125rem`, `font-weight: 500`, `--text-muted`).

---

## 4. Pravidlá komponentov

### Karty a rozloženie (`.surface-card`)
- Každá logická sekcia má `background: var(--bg-surface)`, `border: 1px solid var(--border-subtle)`, `border-radius: 6px` (`rounded-md`), `padding: 24px` (`p-6`), `box-shadow: none`.
- Rozostupy medzi sekciami na obrazovke (`.screen`, `.today-layout`, `.today-instrument`) sú `gap: 24px` (`gap-6`).
- Vnútorné informačné boxy (`.sub-box`, `.science-band-item`, `.coach-schedule-meta`, `.coach-proposal-box`) používajú `background: var(--bg-subtle)`, `border: 1px solid var(--border-subtle)` a `border-radius: 6px`.

### Inputy a tabuľky
- Všetky textové/číselné polia a `select` sú zapustené: `background: var(--bg-subtle)`, `border: 1px solid var(--border-subtle)`, `border-radius: 6px`, `min-height: 44px`.
- Pri `:focus` prechádzajú na `background: var(--bg-surface)` a `border-color: var(--text-primary)` bez farebnej žiary.
- Číselné a dátumové polia aj číselné bunky tabuliek (`.log-table`, `.set-row input`) vždy používajú `--font-mono` a `tabular-nums`.

### Tlačidlá
- **Primárne (`.primary`):** `background: var(--btn-primary-bg)`, `color: var(--btn-primary-text)`, `border-radius: 6px`, `min-height: 44px`, bez tieňov a gradientov.
- **Sekundárne (`.secondary`):** `background: var(--bg-subtle)`, `border: 1px solid var(--border-subtle)`, `color: var(--text-primary)`, `border-radius: 6px`, `min-height: 44px`.
- **Textové (`.text-button`):** priehľadné pozadie, `color: var(--accent-cobalt)` (alebo `--accent-signal` s triedou `.danger`), hover `background: var(--bg-subtle)`.

### Segmentované prepínače (`.segmented-group`)
- Jednotný kontajner pre všetky filtre období (`7D | 14D | Cut | Vlastné`, `14 dní | 30 dní | 90 dní | Všetko`), sekcie (`Hmotnosť a výživa | Výkon`), fázy a tému:
  - Kontajner: `background: var(--bg-subtle)`, `border: 1px solid var(--border-subtle)`, `border-radius: 6px`, `padding: 3px`.
  - Aktívny segment (`.active`, `[aria-pressed="true"]`): `background: var(--bg-surface)`, `border-color: var(--border-subtle)`, `color: var(--text-primary)`, `font-weight: 600`.

### Grafy (`LineChart`)
- Žiadna gradientová výplň pod čiarou.
- Mriežka (`.chart-grid-line`): prerušovaná čiara v `var(--border-subtle)`.
- Popisy osí X/Y (`.chart-axis-label`, `.chart-dates`): `var(--text-muted)` vo fonte `JetBrains Mono` (`tabular-nums`).
- Čiary grafov (`.chart-line`): tlmené sémantické akcenty (`--accent-forest` pre hmotnosť a kalórie, `--accent-cobalt` pre silu `e1RM`) a prerušovaná `var(--text-muted)` pre denné váženia.

### Navigácia, Sync a prepínač témy
- **Indikátor Sync (`SyncBadge`) sa nesmie duplikovať:** na desktope (`>= 960px`) je umiestnený výhradne v pätičke ľavého sidebaru spolu s prepínačom témy; na mobile (`< 960px`) je umiestnený výhradne v pravej časti hornej hlavičky obrazovky spolu s kompaktným prepínačom témy (a v sekcii *Vzhľad a účet* v Profile).
