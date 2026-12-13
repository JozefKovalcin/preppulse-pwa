import { isLocalDate } from "../domain/date";
import { resolveDailyEntryCalories } from "../domain/phasePresets";
import type {
  DailyEntry,
  LocalDate,
  PhasePresetId,
  TrackerProfile
} from "../domain/types";
import { validateDailyEntry } from "../domain/validation";

export interface PrepPilotImportResult {
  entries: DailyEntry[];
  profilePatch?: Partial<TrackerProfile>;
  skippedRows: number;
}

function parseFlexibleNumber(raw: unknown): number | undefined {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : undefined;
  }
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : undefined;
}

function extractEmbeddedPrepPilotJson(input: string): Record<string, unknown> {
  const trimmed = input.trim();
  if (trimmed.startsWith("{")) {
    return JSON.parse(trimmed) as Record<string, unknown>;
  }

  const markerIndex = input.lastIndexOf("preppilot-portable");
  if (markerIndex < 0) {
    throw new Error("Súbor neobsahuje vložené dáta PrepPilotu.");
  }
  const afterMarker = input.indexOf("{", markerIndex);
  if (afterMarker < 0) {
    throw new Error("V HTML súbore sa nenašiel dátový objekt PrepPilotu.");
  }

  let depth = 0;
  let inString = false;
  let escaped = false;
  let endIndex = -1;

  for (let i = afterMarker; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        endIndex = i;
        break;
      }
    }
  }

  if (endIndex < 0) {
    throw new Error("Dátový blok v HTML súbore je neúplný.");
  }

  const jsonSlice = input.slice(afterMarker, endIndex + 1);
  return JSON.parse(jsonSlice) as Record<string, unknown>;
}

function mapPrepPilotRow(
  raw: Record<string, unknown>,
  maxDate: LocalDate,
  stampMs: number
): DailyEntry | null {
  const date = typeof raw.date === "string" ? raw.date.trim() : "";
  if (!isLocalDate(date) || date > maxDate) return null;

  const weightKg = parseFlexibleNumber(raw.weight ?? raw.weightKg ?? raw.weightkg);
  const explicitKcal = parseFlexibleNumber(raw.kcal ?? raw.calories);
  const proteinGrams = parseFlexibleNumber(
    raw.p ?? raw.protein ?? raw.proteinGrams ?? raw.proteingrams
  );
  const carbsGrams = parseFlexibleNumber(
    raw.c ?? raw.carbs ?? raw.carbsGrams ?? raw.carbsgrams
  );
  const fatGrams = parseFlexibleNumber(
    raw.f ?? raw.fat ?? raw.fatGrams ?? raw.fatgrams
  );

  const calories = resolveDailyEntryCalories({
    calories: explicitKcal !== undefined ? Math.round(explicitKcal) : undefined,
    proteinGrams,
    carbsGrams,
    fatGrams
  });

  const entry: DailyEntry = {
    date,
    ...(weightKg !== undefined ? { weightKg } : {}),
    ...(calories !== undefined ? { calories } : {}),
    ...(proteinGrams !== undefined ? { proteinGrams } : {}),
    ...(carbsGrams !== undefined ? { carbsGrams } : {}),
    ...(fatGrams !== undefined ? { fatGrams } : {}),
    updatedAtMs: stampMs
  };

  return validateDailyEntry(entry).length === 0 ? entry : null;
}

function mapPrepPilotProfile(
  raw: unknown,
  maxDate: LocalDate
): Partial<TrackerProfile> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const p = raw as Record<string, unknown>;
  const patch: Partial<TrackerProfile> = {
    phase: "cut"
  };

  const phaseMap: Record<string, PhasePresetId> = {
    early: "cut_early",
    lean: "cut_lean",
    stage: "cut_stage"
  };
  if (typeof p.phase === "string" && phaseMap[p.phase]) {
    patch.preset = phaseMap[p.phase];
  } else {
    patch.preset = "cut_lean";
  }

  if (p.sex === "male" || p.sex === "female") {
    patch.sexForEquation = p.sex;
  }
  const age = parseFlexibleNumber(p.age);
  if (age !== undefined && Number.isInteger(age) && age >= 14 && age <= 100) {
    patch.ageYears = age;
  }
  const height = parseFlexibleNumber(p.height);
  if (height !== undefined && height >= 100 && height <= 250) {
    patch.heightCm = height;
  }
  const exp = parseFlexibleNumber(p.experience);
  if (exp !== undefined && exp >= 0 && exp <= 60) {
    patch.experienceYears = exp;
  }
  const bf = parseFlexibleNumber(p.bodyfat);
  if (bf !== undefined && bf >= 3 && bf <= 60) {
    patch.bodyFatPercent = bf;
  }
  const floor = parseFlexibleNumber(p.floor);
  if (floor !== undefined && floor >= 1000 && floor <= 5000) {
    patch.calorieFloorKcal = Math.round(floor);
  }
  const tol = parseFlexibleNumber(p.tolerance);
  if (tol !== undefined && tol >= 0 && tol <= 0.3) {
    patch.tolerancePctPoints = tol;
  }
  const tMin = parseFlexibleNumber(p.targetMin);
  const tMax = parseFlexibleNumber(p.targetMax);
  if (
    tMin !== undefined &&
    tMax !== undefined &&
    tMin >= 0 &&
    tMax <= 1.5 &&
    tMin < tMax
  ) {
    // PrepPilot stores positive loss magnitudes [0.50, 0.90] -> signed v3 [-0.90, -0.50]
    patch.customTargetMinPct = -tMax;
    patch.customTargetMaxPct = -tMin;
  }
  if (typeof p.water === "boolean") {
    patch.waterFluctuation = p.water;
  }
  if (typeof p.red === "boolean") {
    patch.redWarningSigns = p.red;
  }
  if (
    (p.recovery === "good" || p.recovery === "worse") &&
    typeof p.recoveryDate === "string" &&
    isLocalDate(p.recoveryDate) &&
    p.recoveryDate <= maxDate
  ) {
    patch.weeklyRecovery = p.recovery;
    patch.weeklyRecoveryDate = p.recoveryDate;
  }

  return patch;
}

export function parsePrepPilotHtml(
  html: string,
  maxDate: LocalDate
): PrepPilotImportResult {
  const payload = extractEmbeddedPrepPilotJson(html);
  const rawEntries = Array.isArray(payload.entries) ? payload.entries : [];
  const byDate = new Map<LocalDate, DailyEntry>();
  let skippedRows = 0;
  const nowMs = Date.now();

  for (const item of rawEntries) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      skippedRows++;
      continue;
    }
    const mapped = mapPrepPilotRow(item as Record<string, unknown>, maxDate, nowMs);
    if (!mapped) {
      skippedRows++;
      continue;
    }
    byDate.set(mapped.date, mapped);
  }

  if (byDate.size === 0) {
    throw new Error("V súbore PrepPilotu sa nenašli žiadne platné denné záznamy.");
  }

  const entries = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const profilePatch = mapPrepPilotProfile(payload.profile, maxDate);

  return {
    entries,
    ...(profilePatch ? { profilePatch } : {}),
    skippedRows
  };
}

function detectCsvSeparator(headerLine: string): string {
  let inQuotes = false;
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes && ch === ";") {
      return ";";
    }
  }
  return ",";
}

function splitCsvLine(line: string, separator: string): string[] {
  const cols: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === separator) {
      cols.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cols.push(current.trim());
  return cols;
}

export function parsePrepPilotCsv(
  csv: string,
  maxDate: LocalDate
): PrepPilotImportResult {
  const clean = csv.replace(/^\uFEFF/, "").trim();
  if (!clean) {
    throw new Error("CSV súbor je prázdny.");
  }
  const lines = clean.split(/\r?\n/);
  const headerLine = lines.shift()!;
  const separator = detectCsvSeparator(headerLine);
  const headers = splitCsvLine(headerLine, separator).map((h) =>
    h.trim().toLowerCase()
  );

  if (!headers.includes("date")) {
    throw new Error("CSV súboru chýba stĺpec date.");
  }

  const byDate = new Map<LocalDate, DailyEntry>();
  let skippedRows = 0;
  const nowMs = Date.now();

  for (const line of lines) {
    if (!line.trim()) continue;
    const cols = splitCsvLine(line, separator);
    const row: Record<string, unknown> = {};
    headers.forEach((header, idx) => {
      row[header] = cols[idx] ?? "";
    });
    const mapped = mapPrepPilotRow(row, maxDate, nowMs);
    if (!mapped) {
      skippedRows++;
      continue;
    }
    byDate.set(mapped.date, mapped);
  }

  if (byDate.size === 0) {
    throw new Error("V CSV súbore sa nenašli žiadne platné záznamy.");
  }

  return {
    entries: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)),
    skippedRows
  };
}

function fmtCsvNum(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return "";
  return String(value).replace(".", ",");
}

export function exportDailyEntriesCsv(entries: DailyEntry[]): string {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const header = "date;weight;kcal;p;c;f";
  const rows = sorted.map((entry) =>
    [
      entry.date,
      fmtCsvNum(entry.weightKg),
      fmtCsvNum(resolveDailyEntryCalories(entry)),
      fmtCsvNum(entry.proteinGrams),
      fmtCsvNum(entry.carbsGrams),
      fmtCsvNum(entry.fatGrams)
    ].join(";")
  );
  return `\uFEFF${[header, ...rows].join("\r\n")}`;
}
