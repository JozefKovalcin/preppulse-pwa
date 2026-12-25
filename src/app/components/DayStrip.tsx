import { addDays, differenceInCalendarDays, format } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState, type ChangeEvent } from "react";
import {
  formatDisplayDate,
  fromLocalDate,
  isLocalDate,
  toLocalDate,
  weekdayIso
} from "../../domain/date";
import type { LocalDate } from "../../domain/types";

const WEEKDAY_SHORT_SK = ["", "Po", "Ut", "St", "Št", "Pi", "So", "Ne"] as const;
const WEEKDAY_LONG_SK = [
  "",
  "pondelok",
  "utorok",
  "streda",
  "štvrtok",
  "piatok",
  "sobota",
  "nedeľa"
] as const;

interface DayStripProps {
  today: LocalDate;
  selectedDate: LocalDate;
  onSelectDate(date: LocalDate): void;
  loggedDates: ReadonlySet<LocalDate>;
  inputId: string;
  inputLabel: string;
  loggedAriaSuffix: string;
  emptyAriaSuffix: string;
  onInvalidDate?(): void;
}

function clampWindowEnd(target: LocalDate, today: LocalDate): LocalDate {
  const todayObj = fromLocalDate(today);
  const targetObj = fromLocalDate(target);
  if (differenceInCalendarDays(todayObj, targetObj) <= 6) {
    return today;
  }
  const shifted = addDays(targetObj, 3);
  return toLocalDate(shifted > todayObj ? todayObj : shifted);
}

export function DayStrip({
  today,
  selectedDate,
  onSelectDate,
  loggedDates,
  inputId,
  inputLabel,
  loggedAriaSuffix,
  emptyAriaSuffix,
  onInvalidDate
}: DayStripProps) {
  const [windowState, setWindowState] = useState<{
    selectedDate: LocalDate;
    windowEnd: LocalDate;
  }>(() => ({
    selectedDate,
    windowEnd: clampWindowEnd(selectedDate, today)
  }));

  let effectiveWindowEnd =
    windowState.windowEnd > today ? today : windowState.windowEnd;
  if (windowState.selectedDate !== selectedDate) {
    const startObj = addDays(fromLocalDate(effectiveWindowEnd), -6);
    const endObj = fromLocalDate(effectiveWindowEnd);
    const selObj = fromLocalDate(selectedDate);
    if (selObj < startObj || selObj > endObj) {
      effectiveWindowEnd = clampWindowEnd(selectedDate, today);
    }
  }

  const endObj = fromLocalDate(effectiveWindowEnd);
  const days: LocalDate[] = Array.from({ length: 7 }, (_, idx) =>
    toLocalDate(addDays(endObj, idx - 6))
  );
  const canGoNext = effectiveWindowEnd < today;

  const shiftWindow = (deltaDays: number) => {
    const nextEndObj = addDays(endObj, deltaDays);
    const todayObj = fromLocalDate(today);
    const clamped = nextEndObj > todayObj ? todayObj : nextEndObj;
    setWindowState({
      selectedDate,
      windowEnd: toLocalDate(clamped)
    });
  };

  const handlePickDay = (day: LocalDate) => {
    if (day > today) return;
    setWindowState({ selectedDate: day, windowEnd: effectiveWindowEnd });
    onSelectDate(day);
  };

  const handleDateInput = (event: ChangeEvent<HTMLInputElement>) => {
    const val = event.target.value;
    if (!isLocalDate(val) || val > today) {
      onInvalidDate?.();
      return;
    }
    setWindowState({
      selectedDate: val,
      windowEnd: clampWindowEnd(val, today)
    });
    onSelectDate(val);
  };

  const handleBackToToday = () => {
    setWindowState({ selectedDate: today, windowEnd: today });
    onSelectDate(today);
  };

  return (
    <div className="day-strip" role="region" aria-label="Výber dňa">
      <div className="day-strip-bar">
        <button
          type="button"
          className="day-strip-nav-btn"
          aria-label="Predchádzajúcich 7 dní"
          onClick={() => shiftWindow(-7)}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>

        <div className="day-strip-center">
          <input
            id={inputId}
            aria-label={inputLabel}
            type="date"
            className="day-strip-date-input mono"
            value={selectedDate}
            max={today}
            onChange={handleDateInput}
          />
          {selectedDate !== today && (
            <button
              type="button"
              className="day-strip-today-btn"
              aria-label="Späť na dnešok"
              onClick={handleBackToToday}
            >
              Dnes
            </button>
          )}
        </div>

        <button
          type="button"
          className="day-strip-nav-btn"
          aria-label="Nasledujúcich 7 dní"
          disabled={!canGoNext}
          onClick={() => shiftWindow(7)}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="day-strip-grid" role="group" aria-label="Posledných 7 dní">
        {days.map((day) => {
          const dayObj = fromLocalDate(day);
          const isoWd = weekdayIso(day);
          const isSelected = day === selectedDate;
          const isToday = day === today;
          const isFuture = day > today;
          const isLogged = loggedDates.has(day);
          const ariaLabel = `${WEEKDAY_LONG_SK[isoWd]} ${formatDisplayDate(day)}, ${
            isLogged ? loggedAriaSuffix : emptyAriaSuffix
          }`;

          return (
            <button
              key={day}
              type="button"
              className={`day-strip-pill${isSelected ? " is-selected" : ""}${
                isToday ? " is-today" : ""
              }`}
              aria-pressed={isSelected}
              aria-label={ariaLabel}
              disabled={isFuture}
              onClick={() => handlePickDay(day)}
            >
              <span className="day-strip-wd">{WEEKDAY_SHORT_SK[isoWd]}</span>
              <span className="day-strip-num mono">{format(dayObj, "d")}</span>
              <span
                className="day-strip-dot"
                data-logged={isLogged ? "true" : "false"}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
