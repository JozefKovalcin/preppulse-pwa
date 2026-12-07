import type { CoachAdaptiveTdee } from "../../domain/coachingEngine";
import { recommendedMacroRanges } from "../../domain/phasePresets";
import type { MacroTargets, TrackerProfile } from "../../domain/types";

interface HeroTargetRingCardProps {
  profile: TrackerProfile;
  targets: MacroTargets;
  currentWeightKg: number;
  liveCalories: number;
  liveProtein: number;
  liveCarbs: number;
  liveFat: number;
  adaptiveTdee: CoachAdaptiveTdee | null;
}

function fmtInt(value: number): string {
  return Math.round(value).toLocaleString("sk-SK");
}

export function HeroTargetRingCard({
  profile,
  targets,
  currentWeightKg,
  liveCalories,
  liveProtein,
  liveCarbs,
  liveFat,
  adaptiveTdee
}: HeroTargetRingCardProps) {
  const rawPct =
    targets.calories > 0 ? Math.round((liveCalories / targets.calories) * 100) : 0;
  const clampedPct = Math.max(0, Math.min(100, rawPct));
  const circumference = 207.3;
  const dashOffset = circumference - (circumference * clampedPct) / 100;

  const ranges = recommendedMacroRanges(profile, currentWeightKg, targets.calories);
  const pPct =
    targets.proteinGrams > 0
      ? Math.max(0, Math.min(100, (liveProtein / targets.proteinGrams) * 100))
      : 0;
  const cPct =
    targets.carbsGrams > 0
      ? Math.max(0, Math.min(100, (liveCarbs / targets.carbsGrams) * 100))
      : 0;
  const fPct =
    targets.fatGrams > 0
      ? Math.max(0, Math.min(100, (liveFat / targets.fatGrams) * 100))
      : 0;

  return (
    <section className="card-glass hero-target-card" aria-label="Denný kalorický a makro cieľ">
      <div className="hero-corner-tint" aria-hidden="true" />
      <div className="hero-top-row">
        <div>
          <span className="eyebrow" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            Denný cieľ
            <span className="pill" style={{ minHeight: 20, padding: "1px 7px", fontSize: "0.64rem", textTransform: "none", letterSpacing: 0 }}>
              Fixný
            </span>
          </span>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 4 }}>
            <span className="hero-kcal-number">{fmtInt(targets.calories)}</span>
            <span style={{ fontSize: "0.8rem", fontWeight: 650, color: "var(--muted)" }}>kcal</span>
          </div>
          <div className="hero-tdee-row">
            <span>Adaptívne TDEE:</span>
            <span className="hero-tdee-pill">
              {adaptiveTdee ? `~${fmtInt(adaptiveTdee.kcal)} kcal` : "zbieram 14d dáta"}
            </span>
          </div>
        </div>

        <div className="kcal-ring-wrap">
          <svg className="kcal-ring-svg" viewBox="0 0 80 80" role="img" aria-label={`Plnenie kalorického cieľa ${rawPct}%`}>
            <circle
              cx="40"
              cy="40"
              r="33"
              fill="none"
              strokeWidth="7"
              className="kcal-ring-track"
            />
            <circle
              cx="40"
              cy="40"
              r="33"
              fill="none"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="kcal-ring-progress"
            />
          </svg>
          <div className="kcal-ring-center">
            <span className="kcal-ring-pct" data-testid="kcal-ring-pct">
              {rawPct}%
            </span>
            <span className="kcal-ring-sub">Splnené</span>
          </div>
        </div>
      </div>

      <div className="macro-bars-grid">
        <div className="macro-col">
          <div className="macro-col-head">
            <span style={{ color: "var(--muted)", fontWeight: 600 }}>Proteín</span>
            <span className="macro-val-p">{Math.round(targets.proteinGrams)}g</span>
          </div>
          <div className="macro-track">
            <div className="macro-fill macro-fill-p" style={{ width: `${pPct}%` }} />
          </div>
          <span className="macro-hint" title={ranges.proteinBasisLabel}>
            {ranges.proteinBasisLabel}
          </span>
        </div>

        <div className="macro-col">
          <div className="macro-col-head">
            <span style={{ color: "var(--muted)", fontWeight: 600 }}>Sacharidy</span>
            <span className="macro-val-c">{Math.round(targets.carbsGrams)}g</span>
          </div>
          <div className="macro-track">
            <div className="macro-fill macro-fill-c" style={{ width: `${cPct}%` }} />
          </div>
          <span className="macro-hint">Výkon v tréningu</span>
        </div>

        <div className="macro-col">
          <div className="macro-col-head">
            <span style={{ color: "var(--muted)", fontWeight: 600 }}>Tuky</span>
            <span className="macro-val-f">{Math.round(targets.fatGrams)}g</span>
          </div>
          <div className="macro-track">
            <div className="macro-fill macro-fill-f" style={{ width: `${fPct}%` }} />
          </div>
          <span className="macro-hint" title={ranges.fatBasisLabel}>
            {ranges.fatBasisLabel}
          </span>
        </div>
      </div>
    </section>
  );
}
