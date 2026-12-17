import type { CoachAdaptiveTdee } from "../../domain/coachingEngine";
import type { MacroTargets } from "../../domain/types";

interface DailyIntakeCardProps {
  targets: MacroTargets;
  liveCalories?: number;
  liveProtein?: number;
  liveCarbs?: number;
  liveFat?: number;
  adaptiveTdee: CoachAdaptiveTdee | null;
}

function formatAmount(value: number | undefined, maximumFractionDigits = 0) {
  return value !== undefined && Number.isFinite(value)
    ? value.toLocaleString("sk-SK", { maximumFractionDigits })
    : "—";
}

function ProgressBar({
  value,
  target,
  markOverage = false
}: {
  value?: number;
  target: number;
  markOverage?: boolean;
}) {
  const fraction =
    target > 0 && value !== undefined && Number.isFinite(value)
      ? value / target
      : 0;
  const widthPct = Math.min(100, Math.max(0, fraction * 100));
  const isOver = markOverage && fraction > 1;

  return (
    <div className="intake-bar-track" aria-hidden="true">
      <span
        className={`intake-bar-fill${isOver ? " is-over" : ""}`}
        style={{ width: `${widthPct}%` }}
      />
    </div>
  );
}

export function DailyIntakeCard({
  targets,
  liveCalories,
  liveProtein,
  liveCarbs,
  liveFat,
  adaptiveTdee
}: DailyIntakeCardProps) {
  const percentage =
    liveCalories !== undefined && targets.calories > 0
      ? Math.max(0, Math.round((liveCalories / targets.calories) * 100))
      : undefined;
  const remaining =
    liveCalories === undefined
      ? undefined
      : Math.round(targets.calories) - Math.round(liveCalories);
  const over = remaining !== undefined && remaining < 0;
  const macros = [
    ["p", "Proteín", liveProtein, targets.proteinGrams],
    ["c", "Sacharidy", liveCarbs, targets.carbsGrams],
    ["f", "Tuky", liveFat, targets.fatGrams]
  ] as const;

  return (
    <section
      className="surface-card today-block intake-card"
      aria-label="Denný kalorický a makro cieľ"
    >
      <div className="intake-heading">
        <div className="intake-title-row">
          <h2>Denný cieľ</h2>
          <span className="intake-mode">Fixný cieľ</span>
        </div>
        <strong
          className={`intake-percent mono${over ? " intake-over" : ""}`}
          data-testid="daily-intake-percent"
        >
          {percentage === undefined ? "—" : `${percentage}%`}
        </strong>
      </div>

      <div className="intake-energy">
        <div className="intake-total">
          <strong className="mono">{formatAmount(liveCalories)}</strong>
          <span className="intake-target">
            <span className="mono">/ {formatAmount(targets.calories)}</span> kcal
          </span>
        </div>
        <ProgressBar
          value={liveCalories}
          target={targets.calories}
          markOverage
        />
      </div>

      <dl className="intake-telemetry">
        <div>
          <dt>Adaptívne TDEE</dt>
          <dd className="mono">
            {adaptiveTdee ? `≈ ${formatAmount(adaptiveTdee.kcal)} kcal` : "—"}
          </dd>
        </div>
        <div className={over ? "intake-over" : ""}>
          <dt>{over ? "Prekročené o" : "Zostáva dnes"}</dt>
          <dd className="mono">
            {remaining === undefined
              ? "—"
              : `${formatAmount(Math.abs(remaining))} kcal`}
          </dd>
        </div>
      </dl>

      <ul className="intake-ledger" aria-label="Makrá">
        {macros.map(([key, label, value, target]) => (
          <li key={key} className={`intake-macro intake-macro-${key}`}>
            <span className="intake-macro-label">{label}</span>
            <ProgressBar value={value} target={target} />
            <span className="intake-macro-value mono">
              {formatAmount(value, 1)} / {formatAmount(target)} g
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
