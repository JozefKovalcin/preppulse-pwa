import { describe, expect, it } from "vitest";
import * as dates from "./date";
import { fromLocalDate, isLocalDate, weekdayIso } from "./date";
import type { LocalDate } from "./types";

describe("local date validation", () => {
  it("accepts valid calendar dates including leap days", () => {
    expect(isLocalDate("2024-02-29")).toBe(true);
    expect(fromLocalDate("2024-02-29")).toEqual(new Date(2024, 1, 29));
    expect(weekdayIso("2024-02-29")).toBe(4);
  });

  it.each([
    "2026-6-19",
    "2026-02-30",
    "2026-00-10",
    "2026-13-01",
    "not-a-date"
  ])("rejects malformed or impossible date %s", (value) => {
    expect(isLocalDate(value)).toBe(false);
    expect(() => fromLocalDate(value as LocalDate)).toThrow(
      `Invalid local date "${value}": expected a real calendar date in YYYY-MM-DD format`
    );
  });

  it("formats all local dates consistently as Slovak DD. MM. RRRR", () => {
    expect(dates.formatDisplayDate("2026-06-09")).toBe("09. 06. 2026");
    expect(dates.formatSlovakDate("2026-08-14")).toBe("14. 08. 2026");
  });
});
