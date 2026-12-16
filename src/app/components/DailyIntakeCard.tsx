import type { CoachAdaptiveTdee } from "../../domain/coachingEngine";
import type { MacroTargets } from "../../domain/types";

interface DailyIntakeCardProps {
  targets: MacroTargets;
  liveCalories?: number;
  liveProtein?: number;
  liveCarbs?: number;
  liveFat?: number;
  adaptiveTdee: CoachAdaptiveTdee | null;
  proteinNote: string;
  fatNote: string;
}

function formatAmount(value: number | undefined, maximumFractionDigits = 0) {
  return value !== undefined && Number.isFinite(value)
    ? value.toLocaleString("sk-SK", { maximumFractionDigits })
    : "—";
}

function SegmentedBar({ value, target, segments, markOverage = false }: {
  value?: number;
  target: number;
  segments: number;
  markOverage?: boolean;
}) {
  const fraction = target > 0 && value !== undefined && Number.isFinite(value) ? value / target : 0;
  const filled = Math.round(Math.min(1, Math.max(0, fraction)) * segments);
  return (
    <div className="intake-segments" aria-hidden="true">
      {Array.from({ length: segments }, (_, index) => (
        <span key={index} data-fill={markOverage && fraction > 1 && index >= segments - 3
          ? "over"
          : index < filled ? "filled" : undefined} />
      ))}
    </div>
  );
}

export function DailyIntakeCard({
  targets, liveCalories, liveProtein, liveCarbs, liveFat, adaptiveTdee, proteinNote, fatNote
}: DailyIntakeCardProps) {
  const percentage = liveCalories !== undefined && targets.calories > 0
    ? Math.max(0, Math.round(liveCalories / targets.calories * 100))
    : undefined;
  const remaining = liveCalories === undefined
    ? undefined
    : Math.round(targets.calories) - Math.round(liveCalories);
  const over = remaining !== undefined && remaining < 0;
  const macros = [
    ["p", "Proteín", liveProtein, targets.proteinGrams, proteinNote],
    ["c", "Sacharidy", liveCarbs, targets.carbsGrams, "Výkon v tréningu"],
    ["f", "Tuky", liveFat, targets.fatGrams, fatNote]
  ] as const;

  return (
    <section className="intake-card" aria-label="Denný kalorický a makro cieľ">
      <div className="intake-top">
        <div className="intake-energy">
          <div className="intake-heading">
            <h2 className="protocol-label">Denný príjem <span className="intake-mode">Fixný cieľ</span></h2>
            <strong className={over ? "intake-over" : ""} data-testid="daily-intake-percent">
              {percentage === undefined ? "—" : `${percentage}%`}
            </strong>
          </div>
          <div className="intake-total">
            <strong>{formatAmount(liveCalories)}</strong>
            <span>/ {formatAmount(targets.calories)} kcal</span>
          </div>
          <SegmentedBar value={liveCalories} target={targets.calories} segments={30} markOverage />
        </div>
        <dl className="intake-telemetry">
          <div>
            <dt className="protocol-label">Adaptívne TDEE</dt>
            <dd>{adaptiveTdee ? `≈ ${formatAmount(adaptiveTdee.kcal)} kcal` : "—"}</dd>
          </div>
          <div className={over ? "intake-over" : ""}>
            <dt className="protocol-label">{over ? "Prekročené o" : "Zostáva dnes"}</dt>
            <dd>{remaining === undefined ? "—" : `${formatAmount(Math.abs(remaining))} kcal`}</dd>
          </div>
        </dl>
      </div>
      <ul className="intake-ledger" aria-label="Makrá">
        {macros.map(([key, label, value, target, note]) => (
          <li key={key} className={`intake-macro intake-macro-${key}`}>
            <div><strong>{label}</strong><small>{note}</small></div>
            <SegmentedBar value={value} target={target} segments={20} />
            <span>{formatAmount(value, 1)} / {formatAmount(target)} g</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
