import { expect, test } from "@playwright/test";

test("long workouts stay centered and all controls are reachable", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: /Pokračovať lokálne/ }).click();
  await expect(page.getByRole("heading", { name: "Denný cieľ" })).toBeVisible();
  await page.evaluate(() => {
    const key = "lean-bulk-tracker-demo-v1";
    const snapshot = JSON.parse(localStorage.getItem(key)!);
    snapshot.exercises.slice(0, 11).forEach((exercise: { name: string }, index: number) => {
      exercise.name = `Cvik s dlhším názvom v pláne ${index + 1}`;
    });
    snapshot.workoutTemplates = Array.from({ length: 6 }, (_, index) => ({
      id: `test-template-${index}`,
      name: `Hrudník, chrbát, ramená a triceps ${index + 1}`,
      order: index,
      exercises: snapshot.exercises.slice(0, 11).map(({ id }: { id: string }) => ({
        exerciseId: id,
        targetSets: 3
      })),
      updatedAtMs: 1
    }));
    localStorage.setItem(key, JSON.stringify(snapshot));
  });
  await page.reload();
  await page.getByRole("button", { name: /^Tréning$/ }).click();
  const workspace = page.locator(".training-workspace");
  const card = page.locator(".workout-card");
  const exerciseStrip = page.getByRole("group", { name: "Cviky tréningu" });
  await expect(card).toBeVisible();

  for (const width of [1440, 360, 390, 959, 960, 2752, 3440]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await workspace.evaluate((element) => {
      const { left, right, width: workspaceWidth } = element.getBoundingClientRect();
      const { right: sidebarEdge } = document.querySelector(".sidebar")!.getBoundingClientRect();
      const header = document.querySelector(".screen-header")!.getBoundingClientRect();
      const stripRect = element.querySelector(".exercise-list-strip")!.getBoundingClientRect();
      const cardRect = element.querySelector(".workout-card")!.getBoundingClientRect();
      return {
        workspaceWidth,
        available: document.querySelector(".screen")!.clientWidth,
        centerOffset: (left - sidebarEdge - (innerWidth - right)) / 2,
        headerOverflow: header.right - right,
        isTwoColumn: stripRect.right <= cardRect.left + 1 && Math.abs(stripRect.top - cardRect.top) <= 4
      };
    });
    expect(Math.abs(layout.centerOffset), `${width} px: ${JSON.stringify(layout)}`).toBeLessThanOrEqual(1);
    expect(layout.workspaceWidth).toBeLessThanOrEqual(layout.available);
    expect(layout.headerOverflow).toBeLessThanOrEqual(1);
    expect(layout.isTwoColumn).toBe(width >= 768);
    await expect(exerciseStrip).toBeVisible();
  }

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const template = page.locator(".template-pill").filter({ hasText: /triceps 6/ });
    await template.click();
    await expect(page.getByRole("heading", { name: /Tréning · .*triceps 6/ })).toBeVisible();
    const manage = page.getByRole("button", { name: "+ Šablóny" });
    await manage.click({ trial: true });

    const exercise = page.locator(".exercise-pill").last();
    await exercise.focus();
    await expect(exercise).toBeInViewport({ ratio: 1 });
    expect(await exercise.evaluate((button) => {
      const strip = button.parentElement!.getBoundingClientRect();
      const pill = button.getBoundingClientRect();
      return pill.left >= strip.left && pill.right <= strip.right + 1;
    })).toBe(true);
    await exercise.press("Enter");
    await expect(page.getByRole("heading", { name: "Cvik s dlhším názvom v pláne 11" })).toBeVisible();

    const preset = page.getByRole("button", { name: "Zmeniť dĺžku prestávky" });
    await preset.click();
    const presetBox = (await preset.boundingBox())!;
    const stripBox = (await page.getByRole("group", { name: "Cviky tréningu" }).boundingBox())!;
    expect(presetBox.height).toBeGreaterThanOrEqual(44);
    expect(presetBox.width).toBeGreaterThanOrEqual(44);
    expect(presetBox.y + presetBox.height).toBeLessThanOrEqual(stripBox.y);
  }

  const completeSet = page.getByRole("button", { name: "Dokončiť sériu 1" });
  await page.getByLabel("Séria 1 váha (kg)").fill("60");
  await page.getByLabel("Séria 1 opakovania").fill("8");
  await page.getByLabel("Séria 1 RIR").fill("2");
  await completeSet.click();
  await expect(completeSet).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Zastaviť časovač prestávky" })).toBeVisible();
  await completeSet.click();
  await expect(completeSet).toHaveAttribute("aria-pressed", "false");

  const date = page.getByLabel("Dátum tréningu");
  const today = await date.inputValue();
  await date.fill("2025-01-08");
  await expect(date).toHaveValue("2025-01-08");
  await page.getByRole("button", { name: "Späť na dnešok" }).click();
  await expect(date).toHaveValue(today);
  await page.getByRole("button", { name: "+ Šablóny" }).click();
  await expect(page.getByRole("heading", { name: /Profil & Dáta/i })).toBeVisible();
});
