import { Dumbbell, Home, TrendingUp, User } from "lucide-react";
import { useEffect, useLayoutEffect, useState } from "react";
import { toLocalDate } from "../domain/date";
import { createDemoTrackerData } from "../data/demoData";
import { signInWithGoogle } from "../data/firebaseAuth";
import type {
  TrackerDataSource,
  TrackerSnapshot
} from "../data/trackerData";
import type { ThemePreference } from "../domain/types";
import type { Mode, Screen } from "./appTypes";
import { EMPTY_SNAPSHOT, MODE_KEY, nav } from "./helpers";
import { ProfileScreen } from "./screens/ProfileScreen";
import { ProgressScreen } from "./screens/ProgressScreen";
import { TodayScreen } from "./screens/TodayScreen";
import { TrainingScreen } from "./screens/TrainingScreen";
import {
  applyThemeAndPhase,
  readStoredTheme,
  resolveEffectiveTheme,
  saveStoredTheme
} from "./theme";
import { AuthGate } from "./ui/AuthGate";
import {
  ShellChromeContext,
  useIsDesktopViewport
} from "./ui/shellChromeContext";
import { SyncBadge } from "./ui/SyncBadge";
import { ThemeToggle } from "./ui/ThemeToggle";
import { ToastProvider } from "./ui/Toast";

interface AppProps {
  initialMode?: Mode;
  now?: Date;
}

const navIcons: Record<Screen, typeof Home> = {
  today: Home,
  training: Dumbbell,
  progress: TrendingUp,
  profile: User
};

export function App({ initialMode, now = new Date() }: AppProps) {
  const today = toLocalDate(now);
  const isDesktop = useIsDesktopViewport();
  const [mode, setMode] = useState<Mode | null>(
    () => initialMode ?? (localStorage.getItem(MODE_KEY) as Mode | null)
  );
  const [uid, setUid] = useState<string | null>(mode === "demo" ? "demo" : null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [data, setData] = useState<TrackerDataSource | null>(() =>
    mode === "demo" ? createDemoTrackerData(localStorage) : null
  );
  const [snapshotState, setSnapshotState] = useState<{
    ownerUid: string | null;
    snapshot: TrackerSnapshot;
  }>({ ownerUid: null, snapshot: EMPTY_SNAPSHOT });
  const [screen, setScreen] = useState<Screen>("today");
  const [todayDate, setTodayDate] = useState(today);
  const [trainingDate, setTrainingDate] = useState(today);
  const [authError, setAuthError] = useState("");
  const [authenticating, setAuthenticating] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>(() => readStoredTheme());

  const snapshot =
    snapshotState.ownerUid === uid ? snapshotState.snapshot : EMPTY_SNAPSHOT;
  const activePhase = snapshot.profile?.phase ?? "cut";
  const effectiveTheme = resolveEffectiveTheme(theme);

  useLayoutEffect(() => {
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
  }, [screen]);

  useEffect(() => {
    applyThemeAndPhase(theme, activePhase);
  }, [theme, activePhase]);

  const updateTheme = (next: ThemePreference) => {
    saveStoredTheme(next);
    setTheme(next);
  };

  const toggleTheme = () => {
    updateTheme(effectiveTheme === "dark" ? "light" : "dark");
  };

  useEffect(() => {
    if (mode !== "cloud") return;
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void import("../data/trackerData").then((cloud) => {
      if (cancelled) return;
      setData(cloud.cloudTrackerData);
      const nextUnsubscribe = cloud.subscribeUser((user) => {
        if (!cancelled) {
          const nextUid = user?.uid ?? null;
          setUid(nextUid);
          setUserEmail(user?.email ?? null);
          setSnapshotState((current) =>
            current.ownerUid === nextUid
              ? current
              : { ownerUid: nextUid, snapshot: EMPTY_SNAPSHOT }
          );
        }
      });
      if (cancelled) nextUnsubscribe();
      else unsubscribe = nextUnsubscribe;
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [mode]);

  useEffect(() => {
    if (!data || !uid) return;
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void data
      .seedIfNeeded(uid)
      .then(() => {
        if (cancelled) return;
        const nextUnsubscribe = data.subscribeTracker(uid, (value) => {
          if (!cancelled) setSnapshotState({ ownerUid: uid, snapshot: value });
        });
        if (cancelled) nextUnsubscribe();
        else unsubscribe = nextUnsubscribe;
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setAuthError(
            error instanceof Error
              ? error.message
              : "Dáta sa nepodarilo načítať."
          );
        }
      });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [data, uid]);

  const enterDemo = () => {
    localStorage.setItem(MODE_KEY, "demo");
    setMode("demo");
    setUid("demo");
    setUserEmail(null);
    setSnapshotState({ ownerUid: "demo", snapshot: EMPTY_SNAPSHOT });
    setData(createDemoTrackerData(localStorage));
  };

  const enterCloud = async () => {
    if (authenticating) return;
    setAuthenticating(true);
    setAuthError("");
    try {
      await signInWithGoogle();
      const cloud = await import("../data/trackerData");
      localStorage.setItem(MODE_KEY, "cloud");
      setMode("cloud");
      setData(cloud.cloudTrackerData);
    } catch (error) {
      setAuthError(
        error instanceof Error ? error.message : "Prihlásenie zlyhalo."
      );
    } finally {
      setAuthenticating(false);
    }
  };

  const signOut = async () => {
    if (mode === "cloud") {
      const cloud = await import("../data/trackerData");
      await cloud.signOutCurrentUser();
    }
    localStorage.removeItem(MODE_KEY);
    setMode(null);
    setUid(null);
    setUserEmail(null);
    setData(null);
    setSnapshotState({ ownerUid: null, snapshot: EMPTY_SNAPSHOT });
  };

  const switchDayToTraining = async (date: typeof today) => {
    if (!data || !uid) return;
    const current = snapshot.dailyEntries.find((item) => item.date === date);
    await data.saveDailyEntry(uid, {
      ...current,
      date,
      updatedAtMs: new Date().valueOf()
    });
    setScreen("training");
  };

  const openTraining = (date: typeof today) => {
    setTrainingDate(date);
    setScreen("training");
  };

  if (!mode || !uid || !data) {
    return (
      <ToastProvider>
        <AuthGate
          onDemo={enterDemo}
          onGoogle={() => void enterCloud()}
          error={authError}
          authenticating={authenticating}
        />
      </ToastProvider>
    );
  }

  if (!snapshot.profile) {
    return (
      <ToastProvider>
        <main className="loading">
          <div className="brand-mark">PP</div>
          <p>Pripravujem PrepPulse…</p>
        </main>
      </ToastProvider>
    );
  }

  const content = {
    today: (
      <TodayScreen
        snapshot={snapshot}
        data={data}
        uid={uid}
        now={now}
        selectedDate={todayDate}
        onDateChange={setTodayDate}
        onTraining={openTraining}
        onSettings={() => setScreen("profile")}
      />
    ),
    training: (
      <TrainingScreen
        snapshot={snapshot}
        data={data}
        uid={uid}
        today={today}
        selectedDate={trainingDate}
        onDateChange={setTrainingDate}
        onSwitchDayToTraining={(date) => void switchDayToTraining(date)}
        onManageTemplates={() => setScreen("profile")}
      />
    ),
    progress: <ProgressScreen snapshot={snapshot} today={today} />,
    profile: (
      <ProfileScreen
        snapshot={snapshot}
        data={data}
        uid={uid}
        userEmail={userEmail}
        mode={mode}
        today={today}
        theme={theme}
        onThemeChange={updateTheme}
        onEditDay={(date) => {
          setTodayDate(date);
          setScreen("today");
        }}
        onSignOut={() => void signOut()}
      />
    )
  }[screen];

  return (
    <ToastProvider>
      <ShellChromeContext.Provider
        value={{
          hasAppShell: true,
          isDesktop,
          effectiveTheme,
          toggleTheme
        }}
      >
        <div className="app-shell">
          <aside className="sidebar">
            <div className="brand">
              <div className="brand-mark">PP</div>
              <div>
                <strong>PrepPulse</strong>
                <small>Cut &amp; Lean Bulk PWA</small>
              </div>
            </div>
            <nav aria-label="Hlavná navigácia">
              {nav.map(([id, label]) => {
                const Icon = navIcons[id];
                return (
                  <button
                    key={id}
                    type="button"
                    className={screen === id ? "active" : ""}
                    onClick={() => setScreen(id)}
                  >
                    <Icon size={17} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="sidebar-footer">
              <ThemeToggle
                effectiveTheme={effectiveTheme}
                onToggle={toggleTheme}
              />
              {isDesktop && <SyncBadge />}
            </div>
          </aside>
          <main className="content">{content}</main>
          <nav className="bottom-nav" aria-label="Spodná navigácia">
            {nav.map(([id, label]) => {
              const Icon = navIcons[id];
              return (
                <button
                  key={id}
                  type="button"
                  className={screen === id ? "active" : ""}
                  onClick={() => setScreen(id)}
                >
                  <Icon size={17} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </ShellChromeContext.Provider>
    </ToastProvider>
  );
}
