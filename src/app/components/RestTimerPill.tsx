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
  const remainingRef = useRef(presetSec);
  const showToastRef = useRef(showToast);

  useEffect(() => {
    showToastRef.current = showToast;
  }, [showToast]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const next = remainingRef.current - 1;
      if (next <= 0) {
        clearInterval(id);
        remainingRef.current = presetSec;
        setRunning(false);
        setSecondsLeft(presetSec);
        showToastRef.current("Prestávka skončila · Ďalšia séria!");
      } else {
        remainingRef.current = next;
        setSecondsLeft(next);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [running, presetSec]);

  const handleToggle = () => {
    remainingRef.current = presetSec;
    setSecondsLeft(presetSec);
    setRunning((prev) => !prev);
  };

  return (
    <div className={`rest-timer-group ${running ? "running" : ""}`}>
      <button
        type="button"
        className={`rest-timer-btn ${running ? "running" : ""}`}
        aria-label={
          running ? "Zastaviť časovač prestávky" : "Spustiť časovač prestávky"
        }
        onClick={handleToggle}
        title="Ťukni pre štart/reset prestávky"
      >
        <Timer size={15} aria-hidden="true" />
        <span>{formatClock(secondsLeft)}</span>
      </button>
      <button
        type="button"
        className={`rest-timer-preset-btn ${running ? "running" : ""}`}
        aria-label="Zmeniť dĺžku prestávky"
        title={`Dĺžka prestávky ${formatClock(presetSec)} (1:30 / 2:00 / 3:00)`}
        onClick={onCyclePreset}
      >
        ↻
      </button>
    </div>
  );
}

export function RestTimerPill({
  restartTrigger,
  defaultSeconds = 120
}: RestTimerPillProps) {
  const [presetState, setPresetState] = useState(() => ({
    presetSec: defaultSeconds,
    cycleCount: 0,
    cycledAtTrigger: -1
  }));

  const cyclePreset = () => {
    setPresetState((prev) => ({
      presetSec: prev.presetSec === 90 ? 120 : prev.presetSec === 120 ? 180 : 90,
      cycleCount: prev.cycleCount + 1,
      cycledAtTrigger: restartTrigger
    }));
  };

  return (
    <RestTimerInner
      key={`${restartTrigger}-${presetState.cycleCount}`}
      presetSec={presetState.presetSec}
      initiallyRunning={
        restartTrigger > 0 && presetState.cycledAtTrigger !== restartTrigger
      }
      onCyclePreset={cyclePreset}
    />
  );
}
