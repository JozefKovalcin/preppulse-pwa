import { differenceInCalendarDays } from "date-fns";
import { useId, useState } from "react";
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
  decimals = 1
}: LineChartProps) {
  const gradId = useId().replace(/:/g, "");
  const [selectedDate, setSelectedDate] = useState<ProgressPoint["date"] | null>(
    null
  );
  const latest = points.at(-1);

  if (points.length < 2) {
    return (
      <section className="card-glass panel chart-card">
        <div className="chart-heading">
          <div>
            <h2>{title}</h2>
            {subtitle && <small>{subtitle}</small>}
          </div>
          <span className="pill">
            {latest ? `${latest.value.toFixed(decimals)}${unit}` : "—"}
          </span>
        </div>
        {latest && (
          <p style={{ fontSize: "0.78rem", color: "var(--muted)", margin: 0 }}>
            Posledný záznam: <strong>{formatSlovakDate(latest.date)}</strong>
          </p>
        )}
        <p style={{ fontSize: "0.8rem", color: "var(--muted)", margin: "6px 0 0" }}>
          Potrebujeme aspoň 2 záznamy na vykreslenie trendu.
        </p>
      </section>
    );
  }

  const width = 360;
  const height = 165;
  const padL = 38;
  const padR = 12;
  const padT = 18;
  const padB = 22;

  const allValues = [...points, ...secondaryPoints].map((p) => p.value);
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const paddingVal = Math.max((rawMax - rawMin) * 0.12, 0.25);
  const min = rawMin - paddingVal;
  const max = rawMax + paddingVal;
  const spanY = max - min || 1;

  const firstDate = fromLocalDate(points[0].date);
  const spanDays = Math.max(
    differenceInCalendarDays(fromLocalDate(latest!.date), firstDate),
    1
  );

  const mapCoords = (src: ProgressPoint[]) =>
    src.map((point) => ({
      ...point,
      x:
        padL +
        (differenceInCalendarDays(fromLocalDate(point.date), firstDate) /
          spanDays) *
          (width - padL - padR),
      y:
        height -
        padB -
        ((point.value - min) / spanY) * (height - padT - padB)
    }));

  const rawCoords = mapCoords(points);
  const smoothCoords = mapCoords(secondaryPoints);
  const hasSmooth = smoothCoords.length >= 2;
  const mainCoords = hasSmooth ? smoothCoords : rawCoords;

  const buildPath = (coords: typeof rawCoords) =>
    coords.map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");

  const mainPath = buildPath(mainCoords);
  const rawPath = hasSmooth ? buildPath(rawCoords) : null;
  const areaPath = `${mainPath} L ${mainCoords.at(-1)!.x.toFixed(1)} ${height - padB} L ${mainCoords[0].x.toFixed(1)} ${height - padB} Z`;

  const selectedPoint =
    points.find((p) => p.date === selectedDate) ?? latest!;
  const selectedCoord =
    rawCoords.find((p) => p.date === selectedPoint.date) ?? rawCoords.at(-1)!;
  const delta = latest!.value - points[0].value;

  const gridValues = [max - paddingVal * 0.3, (min + max) / 2, min + paddingVal * 0.3];

  return (
    <section className="card-glass panel chart-card">
      <div className="chart-heading">
        <div>
          <h2>{title}</h2>
          {subtitle && <small>{subtitle}</small>}
        </div>
        <span className={`status-pill mono ${deltaClassName}`}>
          {points[0].value.toFixed(decimals)} → {latest!.value.toFixed(decimals)}
          {unit} ({delta >= 0 ? "+" : ""}
          {delta.toFixed(decimals)})
        </span>
      </div>

      <svg
        className="line-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={ariaLabel}
      >
        <defs>
          <linearGradient id={`fill-${gradId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.3" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {gridValues.map((val, idx) => {
          const y =
            height - padB - ((val - min) / spanY) * (height - padT - padB);
          return (
            <g key={idx}>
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
                {val.toFixed(decimals)}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill={`url(#fill-${gradId})`} />
        {rawPath && <path className="chart-line raw-line" d={rawPath} />}
        <path className="chart-line" d={mainPath} />

        <circle
          cx={selectedCoord.x}
          cy={selectedCoord.y}
          r="5"
          fill="var(--bg)"
          stroke="var(--accent)"
          strokeWidth="2.5"
        />
      </svg>

      {secondaryLabel && (
        <div style={{ display: "flex", gap: 16, fontSize: "0.72rem", color: "var(--muted)" }}>
          <span>— {secondaryLabel}</span>
          <span>— Denné záznamy</span>
        </div>
      )}

      <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--muted)" }}>
        Vybraný bod: <strong>{formatSlovakDate(selectedPoint.date)}</strong> ·{" "}
        <strong className="mono" style={{ color: "var(--text-strong)" }}>
          {selectedPoint.value.toFixed(decimals)}
          {unit}
        </strong>
      </p>

      <div
        className="chart-point-buttons no-scrollbar"
        role="group"
        aria-label={`${title} body grafu`}
      >
        {points.map((point) => (
          <button
            key={`${point.date}-${point.value}`}
            type="button"
            className={selectedPoint.date === point.date ? "active" : ""}
            aria-label={`${title} bod ${formatSlovakDate(point.date)}`}
            onClick={() => setSelectedDate(point.date)}
          >
            {formatSlovakDate(point.date)}
          </button>
        ))}
      </div>

      <div className="chart-dates">
        <span>{formatSlovakDate(points[0].date)}</span>
        <span>{formatSlovakDate(latest!.date)}</span>
      </div>
    </section>
  );
}
