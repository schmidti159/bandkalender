import { expect, test } from "@playwright/test";

// Local seed account from scripts/seed-local.mjs (development/test database only).
const USER = "admin";
const PASSWORD = "dev-passwort-123";

test("log in, create, view, link and delete an event", async ({ page }, testInfo) => {
  // Unique per run and project: desktop and mobile run in parallel against the same database.
  const title = `Smoke-Test ${testInfo.project.name} ${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  // Login, with the show-password button.
  await page.goto("/");
  await page.getByRole("textbox", { name: "Benutzername" }).fill(USER);
  const password = page.locator('input[autocomplete="current-password"]');
  await password.fill(PASSWORD);
  await page.getByRole("button", { name: "Passwort anzeigen" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Anmelden" }).click();

  // The calendar renders with its view switcher.
  for (const view of ["Woche", "Monat", "Jahr"]) {
    await expect(page.getByRole("tab", { name: `Ansicht: ${view}` })).toBeVisible();
  }

  // New event (today 19:00–22:00); saving opens its details.
  await page.getByRole("button", { name: "Termin" }).click();
  const form = page.getByRole("dialog", { name: "Neuer Termin" });
  await form.getByRole("textbox", { name: "Titel" }).fill(title);
  await form.getByRole("button", { name: "Speichern" }).click();
  const details = page.getByRole("dialog", { name: title });
  await expect(details).toBeVisible();

  // While the details are open, the address is the event's direct link.
  await expect(page).toHaveURL(/\/termin\/[2-9a-hjkmnp-z]{6}$/);
  const link = page.url();

  // Browser back closes the dialog, stays in the app and brings back the plain address.
  await page.goBack();
  await expect(details).toBeHidden();
  await expect(page.getByRole("tab", { name: "Ansicht: Jahr" })).toBeVisible();
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/");

  // Opening the direct link shows the event; closing it leaves the plain address.
  await page.goto(link);
  await expect(details).toBeVisible();
  await details.getByRole("button", { name: "Schließen" }).click();
  await expect(details).toBeHidden();
  await expect(page).toHaveURL((url) => url.pathname === "/" && url.search === "");

  // The year list shows the event with its time.
  await page.getByRole("tab", { name: "Ansicht: Jahr" }).click();
  const row = page.getByText(title);
  await expect(row).toBeVisible();
  await expect(page.getByText("19:00 - 22:00").first()).toBeVisible();

  // Delete it again (details → Löschen → confirm).
  await row.click();
  await page.getByRole("dialog", { name: title }).getByRole("button", { name: "Löschen" }).click();
  await page.getByRole("dialog", { name: "Termin löschen?" }).getByRole("button", { name: "Löschen" }).click();
  await expect(page.getByText(title)).toHaveCount(0);

  // The link of a deleted event says so instead of failing silently.
  await page.goto(link);
  await expect(page.getByText("Termin nicht gefunden")).toBeVisible();
});
