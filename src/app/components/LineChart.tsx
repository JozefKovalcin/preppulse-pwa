import { differenceInCalendarDays } from "date-fns";
import { useState, type ReactNode } from "react";
import { formatSlovakDate, fromLocalDate } from "../../domain/date";
import type { ProgressPoint } from "../../domain/progress";

interface LineChartProps {
  title: string;
  subtitle?: string;
  ariaLabel: string;
  points: ProgressPoint[];
  unit: string;
  secondaryPoints?: ProgressPoint[];
  secondaryLabel?: string;
  deltaClassName?: string;
  decimals?: number;
  compact?: boolean;
  accent?: "forest" | "cobalt" | "ochre" | "signal";
  headerControls?: ReactNode;
  footerSlot?: ReactNode;
}

function formatChartNumber(value: number, decimals: number): string {
  return value.toFixed(decimals).replace(".", ",");
}

export function LineChart({
  title,
  subtitle,
  ariaLabel,
  points,
  unit,
  secondaryPoints = [],
  secondaryLabel,
  deltaClassName = "trend-neutral",
  decimals = 1,
  compact = false,
  accent = "forest",
  headerControls,
  footerSlot
}: LineChartProps) {
  const [selectedDate, setSelectedDate] = useState<ProgressPoint["date"]>();
  const latest = points.at(-1);
  const cardClass = `surface-card panel chart-card${compact ? " chart-card-compact" : ""}`;

  if (!latest || points.length < 2) {
    return (
      <section className={cardClass} data-accent={accent}>
        <div className="chart-heading">
          <div>
            <h2>{title}</h2>
            {subtitle && <small>{subtitle}</small>}
          </div>
          <strong className={compact ? "chart-latest mono" : "pill mono"}>
            {latest ? `${formatChartNumber(latest.value, decimals)}${unit}` : "—"}
          </strong>
        </div>
        {headerControls}
        {latest && (
          <p>
            Posledný záznam:{" "}
            <strong className="mono">{formatSlovakDate(latest.date)}</strong>
          </p>
        )}
        <p>Potrebujeme aspoň 2 záznamy na vykreslenie trendu.</p>
        {footerSlot}
      </section>
    );
  }

  const width = 360;
  const height = compact ? 110 : 148;
  const padL = 49;
  const padR = 8;
  const padT = 12;
  const plotBottom = height - 12;

  let rawMin = latest.value;
  let rawMax = latest.value;
  for (const series of [points, secondaryPoints]) {
    for (const { value } of series) {
      rawMin = Math.min(rawMin, value);
      rawMax = Math.max(rawMax, value);
    }
  }
  const paddingVal = Math.max((rawMax - rawMin) * 0.12, 10 ** -decimals);
  const min = rawMin - paddingVal;
  const max = rawMax + paddingVal;
  const spanY = max - min;
  const yFor = (value: number) =>
    plotBottom - ((value - min) / spanY) * (plotBottom - padT);

  const firstDate = fromLocalDate(points[0].date);
  const spanDays = Math.max(
    differenceInCalendarDays(fromLocalDate(latest.date), firstDate),
    1
  );
  const mapCoords = (series: ProgressPoint[]) =>
    series.map((point) => ({
      ...point,
      x:
        padL +
        (differenceInCalendarDays(fromLocalDate(point.date), firstDate) /
          spanDays) *
          (width - padL - padR),
      y: yFor(point.value)
    }));

  const rawCoords = mapCoords(points);
  const averageCoords = mapCoords(secondaryPoints);
  const hasAverage = averageCoords.length >= 2;
  const mainCoords = hasAverage ? averageCoords : rawCoords;

  const buildPath = (coords: typeof rawCoords) =>
    coords
      .map(
        (point, index) =>
          `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`
      )
      .join(" ");
  const mainPath = buildPath(mainCoords);

  const matchIndex = points.findIndex((point) => point.date === selectedDate);
  const selectedIndex = matchIndex < 0 ? points.length - 1 : matchIndex;
  const selectedCoord = rawCoords[selectedIndex];
  const average = hasAverage
    ? averageCoords.find((point) => point.date === selectedCoord.date)
    : undefined;
  const mainMarker = average ?? selectedCoord;
  const delta = Number((latest.value - points[0].value).toFixed(decimals));
  const deltaLabel = `${delta >= 0 ? "+" : "−"}${formatChartNumber(Math.abs(delta), decimals)}`;
  const gridValues = [max, (min + max) / 2, min];

  const selectAdjacent = (offset: number) => {
    const point = points[selectedIndex + offset];
    if (point) setSelectedDate(point.date);
  };

  return (
    <section className={cardClass} data-accent={accent}>
      <div className="chart-heading">
        <div>
          <h2>{title}</h2>
          {subtitle && <small>{subtitle}</small>}
        </div>
        {compact ? (
          <div className="chart-summary">
            <strong className="chart-latest mono">
              {formatChartNumber(latest.value, decimals)}
              {unit}
            </strong>
            <small className="mono">{formatSlovakDate(latest.date)}</small>
            <small className={`${deltaClassName} mono`}>
              {deltaLabel}
              {unit} za obdobie
            </small>
          </div>
        ) : (
          <span className={`status-pill mono ${deltaClassName}`}>
            {formatChartNumber(points[0].value, decimals)} →{" "}
            {formatChartNumber(latest.value, decimals)}
            {unit} ({deltaLabel})
          </span>
        )}
      </div>

      {headerControls}

      <svg
        className="line-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={ariaLabel}
        onClick={
          compact
            ? undefined
            : (event) => {
                const bounds = event.currentTarget.getBoundingClientRect();
                if (!bounds.width) return;
                const x =
                  ((event.clientX - bounds.left) * width) / bounds.width;
                const nearest = rawCoords.reduce((best, point) =>
                  Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best
                );
                setSelectedDate(nearest.date);
              }
        }
      >
        {gridValues.map((value) => {
          const y = yFor(value);
          return (
            <g key={value}>
              <line
                className="chart-grid-line"
                x1={padL}
                x2={width - padR}
                y1={y}
                y2={y}
              />
              <text
                className="chart-axis-label"
                x={padL - 6}
                y={y + 4}
                textAnchor="end"
              >
                {formatChartNumber(value, decimals)}
              </text>
            </g>
          );
        })}

        {hasAverage && (
          <path className="chart-line raw-line" d={buildPath(rawCoords)} />
        )}
        <path className="chart-line" d={mainPath} />
        {average && !compact && (
          <circle
            className="chart-marker raw-marker"
            cx={selectedCoord.x}
            cy={selectedCoord.y}
            r="3"
          />
        )}
        <circle
          className="chart-marker"
          cx={mainMarker.x}
          cy={mainMarker.y}
          r="3"
        />
      </svg>

      <div className="chart-dates">
        <span>{formatSlovakDate(points[0].date)}</span>
        <span>{formatSlovakDate(latest.date)}</span>
      </div>
      {hasAverage && secondaryLabel && (
        <div className="chart-legend">
          <span>{secondaryLabel}</span>
          <span>Denné záznamy</span>
        </div>
      )}
      {!compact && (
        <div className="chart-selection">
          <p aria-live="polite" className="mono">
            {formatSlovakDate(selectedCoord.date)} ·{" "}
            <strong>
              {formatChartNumber(selectedCoord.value, decimals)}
              {unit}
            </strong>
            {average && (
              <>
                {" "}
                · Priemer {formatChartNumber(average.value, decimals)}
                {unit}
              </>
            )}
          </p>
          <div
            className="chart-point-buttons"
            role="group"
            aria-label={`${title} body grafu`}
          >
            <button
              type="button"
              aria-label="Predchádzajúci bod"
              aria-disabled={selectedIndex === 0}
              onClick={() => selectAdjacent(-1)}
            >
              ‹
            </button>
            <button
              type="button"
              aria-label="Ďalší bod"
              aria-disabled={selectedIndex === points.length - 1}
              onClick={() => selectAdjacent(1)}
            >
              ›
            </button>
          </div>
        </div>
      )}
      {footerSlot}
    </section>
  );
}
