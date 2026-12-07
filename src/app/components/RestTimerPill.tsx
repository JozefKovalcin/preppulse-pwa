import { Timer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useToast } from "../ui/toastContext";

interface RestTimerPillProps {
  restartTrigger: number;
  defaultSeconds?: number;
}

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = String(totalSeconds % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function RestTimerInner({
  presetSec,
  initiallyRunning,
  onCyclePreset
}: {
  presetSec: number;
  initiallyRunning: boolean;
  onCyclePreset(): void;
}) {
  const { showToast } = useToast();
  const [secondsLeft, setSecondsLeft] = useState(presetSec);
  const [running, setRunning] = useState(initiallyRunning);
  const showToastRef = useRef(showToast);

  useEffect(() => {
    showToastRef.current = showToast;
  }, [showToast]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          showToastRef.current("Prestávka skončila · Ďalšia séria!");
          return presetSec;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, presetSec]);

  const handleClick = () => {
    if (running) {
      setRunning(false);
      setSecondsLeft(presetSec);
    } else {
      setSecondsLeft(presetSec);
      setRunning(true);
    }
  };

  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
      <button
        type="button"
        className={`rest-timer-btn ${running ? "running" : ""}`}
        aria-label={running ? "Zastaviť časovač prestávky" : "Spustiť časovač prestávky"}
        onClick={handleClick}
        onDoubleClick={onCyclePreset}
        title="Ťukni pre štart/reset prestávky"
      >
        <Timer size={15} aria-hidden="true" />
        <span>{formatClock(secondsLeft)}</span>
      </button>
    </div>
  );
}

export function RestTimerPill({
  restartTrigger,
  defaultSeconds = 120
}: RestTimerPillProps) {
  const [presetSec, setPresetSec] = useState(defaultSeconds);
  const [presetCycleKey, setPresetCycleKey] = useState(0);

  const cyclePreset = () => {
    const next = presetSec === 90 ? 120 : presetSec === 120 ? 180 : 90;
    setPresetSec(next);
    setPresetCycleKey((k) => k + 1);
  };

  return (
    <RestTimerInner
      key={`${restartTrigger}-${presetCycleKey}`}
      presetSec={presetSec}
      initiallyRunning={restartTrigger > 0 && presetCycleKey === 0}
      onCyclePreset={cyclePreset}
    />
  );
}
