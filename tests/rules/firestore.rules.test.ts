// @vitest-environment node

import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { afterAll, beforeAll, describe, it } from "vitest";

const protectedPath = "users/jozef/dailyEntries/2026-06-19";
const templatePath = "users/jozef/workoutTemplates/push-a";

describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)(
  "Firestore user isolation",
  () => {
    let env: RulesTestEnvironment;

    beforeAll(async () => {
      env = await initializeTestEnvironment({
        projectId: "demo-lean-bulk",
        firestore: {
          rules: readFileSync("firestore.rules", "utf8")
        }
      });
    });

    afterAll(async () => {
      await env.cleanup();
    });

    it("allows an authenticated user to write their own data", async () => {
      const own = env.authenticatedContext("jozef").firestore();

      await assertSucceeds(
        setDoc(doc(own, protectedPath), { calories: 2100, weightKg: 84.5 })
      );
      await assertSucceeds(
        setDoc(doc(own, templatePath), {
          id: "push-a",
          name: "Push A",
          order: 0,
          exercises: [{ exerciseId: "flat-bench-press", targetSets: 3 }],
          updatedAtMs: 1
        })
      );
      await assertSucceeds(getDoc(doc(own, templatePath)));
    });

    it("denies another user read and write access", async () => {
      const other = env.authenticatedContext("other").firestore();

      await assertFails(getDoc(doc(other, protectedPath)));
      await assertFails(
        setDoc(doc(other, protectedPath), { calories: 3100 })
      );
      await assertFails(getDoc(doc(other, templatePath)));
      await assertFails(
        setDoc(doc(other, templatePath), { name: "Hijacked" })
      );
    });

    it("denies unauthenticated read and write access", async () => {
      const unauthenticated = env.unauthenticatedContext().firestore();

      await assertFails(getDoc(doc(unauthenticated, protectedPath)));
      await assertFails(
        setDoc(doc(unauthenticated, protectedPath), { calories: 3100 })
      );
      await assertFails(getDoc(doc(unauthenticated, templatePath)));
      await assertFails(
        setDoc(doc(unauthenticated, templatePath), { name: "Anon" })
      );
    });
  }
);
