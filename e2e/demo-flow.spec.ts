import { expect, test } from "@playwright/test";

async function freezeDate(
  page: import("@playwright/test").Page,
  isoDate: string
) {
  await page.addInitScript({
    content: `
      (() => {
        const fixedNow = new Date("${isoDate}T10:00:00.000Z").valueOf();
        const RealDate = Date;
        class FixedDate extends RealDate {
          constructor(...args) {
            if (args.length === 0) {
              super(fixedNow);
            } else {
              super(...args);
            }
          }

          static now() {
            return fixedNow;
          }
        }
        window.Date = FixedDate;
      })();
    `
  });
}

test("PrepPulse v3 end-to-end flow: Offline entry -> Dnes 5-field log -> Tréning 3 sets & swap -> Progres -> Profil PrepPilot import & export", async ({
  page
}) => {
  await freezeDate(page, "2026-11-24");
  await page.goto("/");

  // 1. Enter Offline mode
  await page.getByRole("button", { name: /Pokračovať lokálne \(Offline\)/i }).click();
  await expect(page.getByRole("heading", { name: /Dnes ·/i })).toBeVisible();

  // 2. Log 5-field evening summary on Dnes (macros auto-compute kcal)
  await page.getByLabel(/Ranná váha/i).fill("84.5");
  await page.getByLabel(/^Proteín$/i).fill("195");
  await page.getByLabel(/^Sacharidy$/i).fill("230");
  await page.getByLabel(/^Tuky$/i).fill("45");
  await expect(page.getByLabel(/Kalórie spolu/i)).toHaveValue("2105");

  await page.getByRole("button", { name: /Uložiť dnešný záznam/i }).click();
  await expect(page.getByText(/Dnešný záznam uložený/i)).toBeVisible();

  // 3. Log 3 sets + swap exercise on Tréning
  await page.getByRole("button", { name: "Tréning" }).first().click();
  await expect(page.getByRole("heading", { name: /Tréning · Push A/i })).toBeVisible();

  for (const [idx, weight, reps, rir] of [
    [1, "100", "8", "2"],
    [2, "100", "8", "1"],
    [3, "95", "9", "1"]
  ] as const) {
    await page.getByLabel(`Séria ${idx} váha (kg)`).fill(weight);
    await page.getByLabel(`Séria ${idx} opakovania`).fill(reps);
    await page.getByLabel(`Séria ${idx} RIR`).fill(rir);
    await page.getByRole("button", { name: `Dokončiť sériu ${idx}` }).click();
  }

  // Swap active exercise for today
  await page.getByRole("button", { name: /Vymeniť/i }).click();
  const swapDialog = page.getByRole("dialog");
  await expect(swapDialog).toBeVisible();
  await swapDialog.getByRole("searchbox", { name: /Hľadať cvik/i }).fill("Lat pulldown");
  await swapDialog.getByRole("button", { name: /^Vybrať$/i }).first().click();
  await expect(page.getByRole("heading", { name: /Lat pulldown/i })).toBeVisible();

  // 4. Verify Progres KPIs, empty-state with 1 measurement, and scientific bands
  await page.getByRole("button", { name: "Progres" }).first().click();
  await expect(page.getByText(/14d regresia/i)).toBeVisible();
  await expect(page.getByText(/7v7 priemer/i)).toBeVisible();
  await expect(page.getByText(/Relat\. sila/i)).toBeVisible();
  await expect(page.getByText(/Trend hmotnosti/i)).toBeVisible();
  await expect(page.getByText(/Vedecké pásma tempa/i)).toBeVisible();

  // 5. Import PrepPilot CSV on Profil, verify Progres chart renders 3 points, and export JSON
  await page.getByRole("button", { name: "Profil" }).first().click();
  await expect(page.getByRole("heading", { name: /Profil & Dáta/i })).toBeVisible();

  const csvContent = [
    "date;weight;kcal;protein;carbs;fat",
    "2026-11-22;84,8;2120;190;240;44",
    "2026-11-23;84,6;2090;192;235;42"
  ].join("\n");

  await page.getByLabel(/Importovať súbor/i).setInputFiles({
    name: "PrepPilot-data.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csvContent, "utf8")
  });

  await expect(
    page.getByText(/Nájdených 2 záznamov zo súboru PrepPilot-data\.csv/i)
  ).toBeVisible();
  await page.getByRole("button", { name: /^Zlúčiť dáta$/i }).click();
  await expect(page.getByText(/Importovaných 2 záznamov z CSV/i).first()).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Exportovať JSON/i }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain("preppulse-export-2026-11-24.json");

  await page.getByRole("button", { name: "Progres" }).first().click();
  await expect(page.getByRole("img", { name: "Graf hmotnosti" })).toBeVisible();
});

test("mobile 390px viewport keeps touch targets >= 44px and prevents horizontal overflow", async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await freezeDate(page, "2026-11-24");

  await page.goto("/");
  await page.getByRole("button", { name: /Pokračovať lokálne \(Offline\)/i }).click();

  const saveBtn = page.getByRole("button", { name: /Uložiť dnešný záznam/i });
  await expect(saveBtn).toBeVisible();
  const saveBox = await saveBtn.boundingBox();
  expect(saveBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390);

  await page.getByRole("button", { name: "Tréning" }).last().click();
  const setCheckBtn = page.getByRole("button", {
    name: /Dokončiť sériu 1/i
  });
  await expect(setCheckBtn).toBeVisible();
  const checkBox = await setCheckBtn.boundingBox();
  expect(checkBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(checkBox?.width ?? 0).toBeGreaterThanOrEqual(44);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390);

  const presetBtn = page.getByRole("button", { name: "Zmeniť dĺžku prestávky" });
  await expect(presetBtn).toBeVisible();
  const presetBox = await presetBtn.boundingBox();
  expect(presetBox?.height ?? 0).toBeGreaterThanOrEqual(44);

  // Also verify 360px narrow mobile viewport has zero horizontal overflow on Tréning
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(360);
});
