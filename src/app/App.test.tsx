/// <reference types="@testing-library/jest-dom" />

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CALIBRATION_PROFILE } from "../domain/defaults";
import { calculateE1Rm } from "../domain/performance";
import type {
  DailyEntry,
  Exercise,
  LocalDate,
  TargetPeriod,
  WorkoutTemplate
} from "../domain/types";
import type {
  TrackerDataSource,
  TrackerSnapshot
} from "../data/trackerData";
import { App } from "./App";

const demoMock = vi.hoisted(() => ({
  source: null as TrackerDataSource | null
}));
const cloudMock = vi.hoisted(() => ({
  source: null as TrackerDataSource | null,
  authCallback: null as ((user: { uid: string } | null) => void) | null,
  signIn: vi.fn().mockResolvedValue(undefined)
}));

vi.mock("../data/demoData", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data/demoData")>();
  return {
    ...actual,
    createDemoTrackerData: () => demoMock.source
  };
});
vi.mock("../data/firebaseAuth", () => ({
  signInWithGoogle: () => cloudMock.signIn()
}));
vi.mock("../data/trackerData", () => ({
  get cloudTrackerData() {
    return cloudMock.source;
  },
  subscribeUser: (callback: (user: { uid: string } | null) => void) => {
    cloudMock.authCallback = callback;
    return vi.fn();
  },
  signOutCurrentUser: vi.fn().mockResolvedValue(undefined)
}));

const startDate = "2026-11-01" as LocalDate;
const profile = {
  ...CALIBRATION_PROFILE,
  startDate,
  phaseStartedAtDate: startDate
};

const defaultExercise: Exercise = {
  id: "bench",
  name: "Bench press",
  muscleGroup: "Hrudník",
  repMin: 6,
  repMax: 10,
  isMain: true
};

const defaultTemplate: WorkoutTemplate = {
  id: "push-a",
  name: "Push A",
  order: 0,
  exercises: [{ exerciseId: "bench", targetSets: 3 }],
  updatedAtMs: 1
};

const initialTarget: TargetPeriod = {
  id: startDate,
  effectiveDate: startDate,
  daily: profile.dailyTargets,
  phase: profile.phase,
  training: profile.dailyTargets,
  rest: profile.dailyTargets,
  reason: "Initial",
  createdAtMs: 1
};

function makeSlowCutEntries(): DailyEntry[] {
  const base = new Date("2026-11-11T12:00:00Z");
  return Array.from({ length: 14 }, (_, idx) => {
    const iso = new Date(base.getTime() + idx * 86_400_000)
      .toISOString()
      .slice(0, 10) as LocalDate;
    return {
      date: iso,
      weightKg: 84.5,
      calories: 2150,
      proteinGrams: 190,
      carbsGrams: 246,
      fatGrams: 45,
      updatedAtMs: idx + 1
    };
  });
}

function makeSnapshot(overrides: Partial<TrackerSnapshot> = {}): TrackerSnapshot {
  return {
    profile,
    dailyEntries: [],
    exercises: [defaultExercise],
    trainingDays: [],
    workoutTemplates: [defaultTemplate],
    topSets: [],
    targets: [initialTarget],
    recommendations: [],
    ...overrides
  };
}

function makeDataSource(
  snapshot: TrackerSnapshot = makeSnapshot(),
  seedIfNeeded: TrackerDataSource["seedIfNeeded"] = vi.fn().mockResolvedValue(undefined)
): TrackerDataSource {
  return {
    seedIfNeeded,
    subscribeTracker: vi.fn((_uid, cb) => {
      cb(snapshot);
      return vi.fn();
    }),
    saveDailyEntry: vi.fn().mockResolvedValue(undefined),
    deleteDailyEntry: vi.fn().mockResolvedValue(undefined),
    mergeDailyEntries: vi.fn().mockResolvedValue({ imported: 0, updated: 0 }),
    saveTopSet: vi.fn().mockResolvedValue(undefined),
    deleteTopSet: vi.fn().mockResolvedValue(undefined),
    saveExercise: vi.fn().mockResolvedValue(undefined),
    saveTrainingDay: vi.fn().mockResolvedValue(undefined),
    saveWorkoutTemplate: vi.fn().mockResolvedValue(undefined),
    deleteWorkoutTemplate: vi.fn().mockResolvedValue(undefined),
    saveProfile: vi.fn().mockResolvedValue(undefined),
    decideRecommendation: vi.fn().mockResolvedValue(undefined),
    exportAll: vi.fn().mockResolvedValue({ schemaVersion: 3 })
  };
}

describe("App v3 demo mode", () => {
  beforeEach(() => {
    localStorage.clear();
    demoMock.source = makeDataSource();
  });

  it("renders v3 navigation (Dnes, Tréning, Progres, Profil) and 5-field evening form", async () => {
    render(<App initialMode="demo" now={new Date("2026-11-24T12:00:00")} />);

    expect(await screen.findByRole("heading", { name: /24\. novembra 2026/i })).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Dnes" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Tréning" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Progres" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Profil" })).toHaveLength(2);
    expect(screen.getByLabelText(/Ranná váha/i)).toBeVisible();
    expect(screen.queryByLabelText(/Pás/i)).not.toBeInTheDocument();
  });

  it("shows saving progress, auto-calculates kcal from macros, and surfaces save errors cleanly", async () => {
    let resolveSave = () => {};
    const data = makeDataSource();
    vi.mocked(data.saveDailyEntry).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveSave = resolve;
        })
    );
    demoMock.source = data;
    render(<App initialMode="demo" now={new Date("2026-11-24T12:00:00")} />);

    fireEvent.change(await screen.findByLabelText(/Ranná váha/i), {
      target: { value: "84.2" }
    });
    fireEvent.change(screen.getByLabelText(/^Proteín$/i), {
      target: { value: "190" }
    });
    fireEvent.change(screen.getByLabelText(/^Sacharidy$/i), {
      target: { value: "220" }
    });
    fireEvent.change(screen.getByLabelText(/^Tuky$/i), {
      target: { value: "50" }
    });

    // 190*4 + 220*4 + 50*9 = 760 + 880 + 450 = 2090
    expect(screen.getByLabelText(/Kalórie spolu/i)).toHaveValue(2090);

    fireEvent.click(screen.getByRole("button", { name: /Uložiť dnešný záznam/i }));
    expect(screen.getByRole("button", { name: "Ukladám…" })).toBeDisabled();

    await act(async () => {
      resolveSave();
      await Promise.resolve();
    });

    expect(data.saveDailyEntry).toHaveBeenCalledWith(
      "demo",
      expect.objectContaining({
        date: "2026-11-24",
        weightKg: 84.2,
        calories: 2090,
        proteinGrams: 190,
        carbsGrams: 220,
        fatGrams: 50
      })
    );

    vi.mocked(data.saveDailyEntry).mockRejectedValueOnce(
      new Error("Missing or insufficient permissions.")
    );
    fireEvent.click(screen.getByRole("button", { name: /Uložiť dnešný záznam/i }));
    expect(
      await screen.findByText(/Uloženie zlyhalo: Missing or insufficient permissions\./)
    ).toBeVisible();
  });

  it("navigates from Profil Denník Upraviť directly to Dnes on the selected historical date", async () => {
    demoMock.source = makeDataSource(
      makeSnapshot({
        dailyEntries: [
          {
            date: "2026-11-20",
            weightKg: 85.1,
            calories: 2100,
            proteinGrams: 190,
            carbsGrams: 230,
            fatGrams: 46,
            updatedAtMs: 1
          }
        ]
      })
    );
    render(<App initialMode="demo" now={new Date("2026-11-24T12:00:00")} />);

    fireEvent.click((await screen.findAllByRole("button", { name: "Profil" }))[0]);
    fireEvent.click(
      await screen.findByRole("button", { name: /Upraviť záznam 20\. 11\. 2026/i })
    );

    expect(await screen.findByRole("heading", { name: /Záznam · .*20\. novembra/i })).toBeVisible();
    expect(screen.getByLabelText(/Ranná váha/i)).toHaveValue(85.1);
  });

  it("navigates across Tréning (+ Šablóny -> Profil) and Progres charts", async () => {
    demoMock.source = makeDataSource(
      makeSnapshot({
        dailyEntries: [
          { date: "2026-11-20", weightKg: 85.0, calories: 2100, updatedAtMs: 1 },
          { date: "2026-11-24", weightKg: 84.5, calories: 2080, updatedAtMs: 2 }
        ],
        topSets: [
          {
            id: "2026-11-20__bench",
            date: "2026-11-20",
            exerciseId: "bench",
            weightKg: 100,
            reps: 8,
            rir: 2,
            estimated1RmKg: calculateE1Rm(100, 8),
            sets: [
              {
                weightKg: 100,
                reps: 8,
                rir: 2,
                estimated1RmKg: calculateE1Rm(100, 8),
                completed: true
              }
            ],
            updatedAtMs: 1
          },
          {
            id: "2026-11-24__bench",
            date: "2026-11-24",
            exerciseId: "bench",
            weightKg: 100,
            reps: 8,
            rir: 2,
            estimated1RmKg: calculateE1Rm(100, 8),
            sets: [
              {
                weightKg: 100,
                reps: 8,
                rir: 2,
                estimated1RmKg: calculateE1Rm(100, 8),
                completed: true
              }
            ],
            updatedAtMs: 2
          }
        ]
      })
    );
    render(<App initialMode="demo" now={new Date("2026-11-24T12:00:00")} />);

    fireEvent.click((await screen.findAllByRole("button", { name: "Progres" }))[0]);
    expect(await screen.findByRole("img", { name: "Graf hmotnosti" })).toBeVisible();
    expect(screen.queryByRole("combobox", { name: "Cvik pre graf sily" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Výkon" }));
    expect(screen.getByRole("img", { name: "Graf sily Bench press" })).toBeVisible();
    expect(screen.queryByRole("img", { name: "Graf hmotnosti" })).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Tréning" })[0]);
    expect(await screen.findByRole("heading", { name: /Tréning · Push A/i })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /\+ Šablóny/i }));
    expect(await screen.findByRole("heading", { name: /Profil & Dáta/i })).toBeVisible();
  });

  it("locks PhaseCoachCard recommendation decision buttons during an in-flight save", async () => {
    let resolveDecision = () => {};
    const snap = makeSnapshot({
      profile: {
        ...profile,
        weeklyRecovery: "good",
        weeklyRecoveryDate: "2026-11-24"
      },
      dailyEntries: makeSlowCutEntries()
    });
    const data = makeDataSource(snap);
    vi.mocked(data.decideRecommendation).mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveDecision = resolve;
        })
    );
    demoMock.source = data;
    render(<App initialMode="demo" now={new Date("2026-11-24T12:00:00")} />);

    const accept = await screen.findByRole("button", {
      name: /Upraviť cieľ na 1[\s\u00a0]?950 kcal/i
    });
    const reject = screen.getByRole("button", { name: /Ponechať aktuálny/i });
    fireEvent.click(accept);
    fireEvent.click(reject);

    expect(data.decideRecommendation).toHaveBeenCalledOnce();
    expect(reject).toBeDisabled();

    await act(async () => {
      resolveDecision();
      await Promise.resolve();
    });
  });

  it("does not subscribe when seed resolves after unmount", async () => {
    let resolveSeed = () => {};
    const seed = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSeed = resolve;
        })
    );
    const data = makeDataSource(makeSnapshot(), seed);
    demoMock.source = data;
    const view = render(<App initialMode="demo" now={new Date("2026-11-24T12:00:00")} />);

    view.unmount();
    await act(async () => {
      resolveSeed();
      await Promise.resolve();
    });

    expect(data.subscribeTracker).not.toHaveBeenCalled();
  });
});

describe("App v3 cloud mode", () => {
  beforeEach(() => {
    localStorage.clear();
    cloudMock.source = null;
    cloudMock.authCallback = null;
    cloudMock.signIn.mockReset();
    cloudMock.signIn.mockResolvedValue(undefined);
  });

  it("offers Google sign-in and Local Offline buttons immediately on AuthGate", () => {
    render(<App now={new Date("2026-11-24T12:00:00")} />);

    expect(
      screen.getByRole("button", { name: /Pokračovať cez Google/i })
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: /Pokračovať lokálne \(Offline\)/i })
    ).toBeEnabled();
  });

  it("locks the Google button while popup authentication is running", async () => {
    let resolveSignIn = () => {};
    cloudMock.signIn.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveSignIn = resolve;
        })
    );

    render(<App now={new Date("2026-11-24T12:00:00")} />);
    fireEvent.click(
      await screen.findByRole("button", { name: /Pokračovať cez Google/i })
    );

    expect(cloudMock.signIn).toHaveBeenCalledOnce();
    expect(await screen.findByRole("button", { name: /Prihlasujem…/i })).toBeDisabled();

    await act(async () => {
      resolveSignIn();
      await Promise.resolve();
    });
  });

  it("hides the previous user's snapshot while the next user is loading", async () => {
    let resolveUserBSeed = () => {};
    const userASnapshot = makeSnapshot({
      workoutTemplates: [
        {
          id: "user-a-tpl",
          name: "User A Secret Template",
          order: 0,
          exercises: [{ exerciseId: "bench", targetSets: 3 }],
          updatedAtMs: 1
        }
      ]
    });
    const data = makeDataSource(
      userASnapshot,
      vi.fn((uid: string) => {
        if (uid === "user-b") {
          return new Promise<void>((resolve) => {
            resolveUserBSeed = resolve;
          });
        }
        return Promise.resolve();
      })
    );
    cloudMock.source = data;

    render(<App initialMode="cloud" now={new Date("2026-11-24T12:00:00")} />);

    await waitFor(() => expect(cloudMock.authCallback).not.toBeNull());
    act(() => cloudMock.authCallback?.({ uid: "user-a" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Profil" }))[0]);
    expect(await screen.findByText("User A Secret Template")).toBeVisible();

    act(() => cloudMock.authCallback?.({ uid: "user-b" }));
    expect(screen.queryByText("User A Secret Template")).not.toBeInTheDocument();

    await act(async () => {
      resolveUserBSeed();
      await Promise.resolve();
    });
  });
});
