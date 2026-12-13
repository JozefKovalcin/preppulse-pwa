import { describe, expect, it } from "vitest";
import {
  exportDailyEntriesCsv,
  parsePrepPilotCsv,
  parsePrepPilotHtml
} from "../src/data/preppilotImport";

const SAMPLE_PREPPILOT_HTML = `<!doctype html><html lang="sk"><body><main><div id="preppilot-portable"></div></main><script>(function initPrepPortable(root,embedded){})(document.getElementById("preppilot-portable"),{"profile":{"sex":"male","age":"24","height":"173","experience":"7","bodyfat":"14,5","phase":"early","stage":"","floor":"1400","water":false,"red":false,"targetMin":null,"targetMax":null,"tolerance":0.15,"intakeChangeDate":"","recovery":"good","recoveryDate":"2026-11-23"},"entries":[{"date":"2026-10-26","weight":null,"kcal":2310,"p":174,"c":268,"f":60.5,"steps":null,"cardio":null},{"date":"2026-11-03","weight":null,"kcal":null,"p":null,"c":null,"f":null,"steps":null,"cardio":null},{"date":"2026-11-24","weight":84.5,"kcal":null,"p":210,"c":249,"f":25.2,"steps":null,"cardio":null},{"date":"2026-12-30","weight":80.0,"kcal":2000,"p":180,"c":200,"f":40}],"updatedAt":123});</script></body></html>`;

describe("parsePrepPilotHtml", () => {
  it("extracts embedded PrepPilot entries, auto-calculates missing kcal from macros, skips empty/future rows, and maps profile", () => {
    const res = parsePrepPilotHtml(SAMPLE_PREPPILOT_HTML, "2026-11-24");

    expect(res.entries).toHaveLength(2);
    expect(res.skippedRows).toBe(2); // 2026-11-03 empty + 2026-12-30 future
    expect(res.entries[0]).toMatchObject({
      date: "2026-10-26",
      calories: 2310,
      proteinGrams: 174,
      carbsGrams: 268,
      fatGrams: 60.5
    });
    expect(res.entries[0]).not.toHaveProperty("weightKg");
    expect(res.entries[1]).toMatchObject({
      date: "2026-11-24",
      weightKg: 84.5,
      calories: 2063,
      proteinGrams: 210,
      carbsGrams: 249,
      fatGrams: 25.2
    });
    expect(res.profilePatch).toMatchObject({
      phase: "cut",
      preset: "cut_early",
      sexForEquation: "male",
      ageYears: 24,
      heightCm: 173,
      experienceYears: 7,
      bodyFatPercent: 14.5,
      calorieFloorKcal: 1400,
      weeklyRecovery: "good",
      weeklyRecoveryDate: "2026-11-23"
    });
  });

  it("handles \\u003c escaped HTML snapshots", () => {
    const escaped = SAMPLE_PREPPILOT_HTML.replace('"early"', '"lean"').replace(
      '"stage":""',
      '"stage":"\\u003cscript\\u003e4 weeks out\\u003c/script\\u003e"'
    );
    expect(escaped).toContain("\\u003cscript\\u003e");
    const res = parsePrepPilotHtml(escaped, "2026-11-24");
    expect(res.profilePatch?.preset).toBe("cut_lean");
    expect(res.entries).toHaveLength(2);
  });
});

describe("parsePrepPilotCsv & exportDailyEntriesCsv", () => {
  it("parses semicolon CSV with BOM and Slovak decimal commas, then round-trips export", () => {
    const csv =
      "\uFEFFdate;weight;kcal;p;c;f;steps;cardio\r\n" +
      "2026-11-23;84,50;2025;176;233;50,6;;\r\n" +
      "2026-11-24;84,50;;210;249;25,2;;\r\n" +
      "2026-11-28;84,00;2000;180;220;40;;\r\n";

    const parsed = parsePrepPilotCsv(csv, "2026-11-24");
    expect(parsed.entries).toHaveLength(2);
    expect(parsed.skippedRows).toBe(1);
    expect(parsed.entries[0]).toMatchObject({
      date: "2026-11-23",
      weightKg: 84.5,
      calories: 2025,
      fatGrams: 50.6
    });
    expect(parsed.entries[1]).toMatchObject({
      date: "2026-11-24",
      weightKg: 84.5,
      calories: 2063,
      proteinGrams: 210
    });

    const exported = exportDailyEntriesCsv(parsed.entries);
    const reparsed = parsePrepPilotCsv(exported, "2026-11-24");
    expect(reparsed.entries).toHaveLength(2);
    expect(reparsed.entries[0]?.weightKg).toBe(84.5);
  });

  it("parses comma-delimited CSV with double-quoted decimal comma fields and camelCase headers", () => {
    const csv =
      "date,weightKg,calories,proteinGrams,carbsGrams,fatGrams\n" +
      '2026-11-23,"84,5",2025,176,233,"50,6"\n' +
      '2026-11-24,"84,2",,210,249,"25,2"\n';

    const parsed = parsePrepPilotCsv(csv, "2026-11-24");
    expect(parsed.entries).toHaveLength(2);
    expect(parsed.entries[0]).toMatchObject({
      date: "2026-11-23",
      weightKg: 84.5,
      calories: 2025,
      proteinGrams: 176,
      carbsGrams: 233,
      fatGrams: 50.6
    });
    expect(parsed.entries[1]).toMatchObject({
      date: "2026-11-24",
      weightKg: 84.2,
      calories: 2063,
      proteinGrams: 210,
      carbsGrams: 249,
      fatGrams: 25.2
    });
  });
});
