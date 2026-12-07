import { Timer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useToast } from "../ui/Toast";

interface RestTimerPillProps {
  restartTrigger: number;
  defaultSeconds?: number;
}

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = String(totalSeconds % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export function RestTimerPill({
  restartTrigger,
  defaultSeconds = 120
}: RestTimerPillProps) {
  const { showToast } = useToast();
  const [presetSec, setPresetSec] = useState(defaultSeconds);
  const [secondsLeft, setSecondsLeft] = useState(defaultSeconds);
  const [running, setRunning] = useState(false);
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  useEffect(() => {
    if (restartTrigger === 0) return;
    setSecondsLeft(presetSec);
    setRunning(true);
  }, [restartTrigger, presetSec]);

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

  const cyclePreset = () => {
    const next = presetSec === 90 ? 120 : presetSec === 120 ? 180 : 90;
    setPresetSec(next);
    setSecondsLeft(next);
    setRunning(false);
  };

  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
      <button
        type="button"
        className={`rest-timer-btn ${running ? "running" : ""}`}
        aria-label={running ? "Zastaviť časovač prestávky" : "Spustiť časovač prestávky"}
        onClick={handleClick}
        onDoubleClick={cyclePreset}
        title="Ťukni pre štart/reset prestávky"
      >
        <Timer size={15} aria-hidden="true" />
        <span>{formatClock(secondsLeft)}</span>
      </button>
    </div>
  );
}
