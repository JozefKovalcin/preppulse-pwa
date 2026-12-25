import { expect, test } from "@playwright/test";

test("the mobile log drawer preserves draft entries and updates saved charts", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: /Pokračovať lokálne/ }).click();
  await page.getByRole("button", { name: "Profil" }).click();
  const date = (daysAgo: number) => {
    const day = new Date();
    day.setDate(day.getDate() - daysAgo);
    return new Date(day.getTime() - day.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  };
  await page.getByLabel(/Importovať súbor/i).setInputFiles({
    name: "weigh-ins.csv",
    mimeType: "text/csv",
    buffer: Buffer.from([
      "date;weight;kcal;protein;carbs;fat",
      `${date(2)};84,8;2120;190;240;44`,
      `${date(1)};84,6;2090;192;235;42`
    ].join("\n"))
  });
  await page.getByRole("button", { name: "Zlúčiť dáta" }).click();
  await page.getByRole("button", { name: "Dnes", exact: true }).click();

  const chart = page.getByRole("img", { name: /graf hmotnosti/i });
  const jump = page.getByRole("button", { name: /Zapísať dnešný deň/i });
  const calories = page.getByRole("heading", { name: "Denný cieľ" });
  const drawer = page.getByRole("dialog", { name: "Večerný zápis" });
  for (const [width, height] of [[360, 800], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await expect(chart).toBeVisible();
    await expect(jump).toBeInViewport({ ratio: 1 });
    await expect(calories).toBeInViewport({ ratio: 1 });
  }
  await expect(drawer).toBeHidden();
  await jump.click();
  await expect(drawer).toBeVisible();
  await drawer.getByRole("button", { name: /Včerajšok/i }).click();
  await expect(drawer.getByRole("status")).toHaveText("Skopírované včerajšie hodnoty");
  await expect(drawer.getByLabel("Kalórie spolu")).toHaveValue("2090");
  await drawer.getByLabel(/^Sacharidy$/i).fill("200");
  await expect(drawer.getByLabel("Kalórie spolu")).toHaveValue("2090");
  await expect(drawer.getByText(/Z makier:/i)).toBeVisible();
  const weight = drawer.getByLabel("Ranná váha");
  await weight.fill("84.4");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(jump).toBeFocused();
  await expect(page.getByText(/^84[,.]6\s*kg$/)).toBeVisible();
  await jump.click();
  await expect(weight).toHaveValue("84.4");
  await page.getByRole("button", { name: /Uložiť dnešný záznam/i }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByText(/Dnešný záznam uložený/i)).toBeVisible();
  await expect(page.getByText(/^84[,.]4\s*kg$/)).toBeVisible();
  await page.getByRole("button", { name: /záznam uložený/i }).first().click();
  await expect(page.getByRole("heading", { name: /Záznam ·/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Denný cieľ" })).toBeVisible();
  await page.getByRole("button", { name: "Späť na dnešok" }).click();
  await page.getByRole("button", { name: "Progres", exact: true }).click();
  await page.getByRole("button", { name: "14 dní", exact: true }).click();
  await expect(chart).toBeVisible();
  await expect(page.getByText(/^84[,.]4\s*kg$/)).toBeVisible();
});
