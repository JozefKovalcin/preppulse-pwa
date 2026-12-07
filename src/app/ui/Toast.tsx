import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode
} from "react";

export type ToastTone = "success" | "warning" | "error";

interface ToastContextValue {
  showToast(message: string, tone?: ToastTone): void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {}
});

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{
    message: string;
    tone: ToastTone;
    visible: boolean;
  } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string, tone: ToastTone = "success") => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setToast({ message, tone, visible: true });
    timerRef.current = setTimeout(() => {
      setToast((current) => (current ? { ...current, visible: false } : null));
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast && toast.visible && (
        <div
          role="status"
          aria-live="polite"
          className={`toast-banner toast-${toast.tone}`}
        >
          {toast.message}
        </div>
      )}
    </ToastContext.Provider>
  );
}
