import { deleteApp, getApps } from "firebase/app";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

async function cleanupFirebaseApps() {
  await Promise.all(getApps().map((app) => deleteApp(app)));
  delete (
    globalThis as typeof globalThis & { __leanBulkFirebaseState?: unknown }
  ).__leanBulkFirebaseState;
}

describe("Firebase module initialization without .env (CI / Offline clone)", () => {
  beforeEach(async () => {
    await cleanupFirebaseApps();
    vi.resetModules();
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await cleanupFirebaseApps();
    vi.resetModules();
  });

  it("does not throw auth/invalid-api-key when VITE_FIREBASE_API_KEY is unset", async () => {
    vi.stubEnv("VITE_FIREBASE_API_KEY", "");
    vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "");

    const mod = await import("./firebase");
    expect(mod.isFirebaseConfigured).toBe(false);
    expect(mod.auth).toBeDefined();
    expect(mod.db).toBeDefined();
  });
});
