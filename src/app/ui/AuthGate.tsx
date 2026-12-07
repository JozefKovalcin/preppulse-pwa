interface AuthGateProps {
  allowDemo?: boolean;
  onDemo(): void;
  onGoogle(): void;
  error: string;
  authenticating: boolean;
}

export function AuthGate({
  onDemo,
  onGoogle,
  error,
  authenticating
}: AuthGateProps) {
  return (
    <main className="auth-page">
      <div className="ambient-glow" aria-hidden="true" />
      <section className="auth-card card-glass">
        <div className="brand-mark">PP</div>
        <p className="eyebrow">Tréningová &amp; nutričná PWA</p>
        <h1>PrepPulse</h1>
        <p className="auth-lead">
          Vedecký kalorický kouč pre Cut a Lean Bulk, 10-sekundový denný zápis a
          rýchly tréningový denník so šablónami na jeden ťuk.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="auth-actions">
          <button
            type="button"
            className="primary"
            disabled={authenticating}
            onClick={onGoogle}
          >
            {authenticating ? "Prihlasujem…" : "Pokračovať cez Google"}
          </button>
          <button type="button" className="secondary" onClick={onDemo}>
            Pokračovať lokálne (Offline)
          </button>
        </div>
      </section>
    </main>
  );
}
