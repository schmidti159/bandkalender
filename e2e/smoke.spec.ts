import { expect, test } from "@playwright/test";

// Local seed account from scripts/seed-local.mjs (development/test database only).
const USER = "admin";
const PASSWORD = "dev-passwort-123";

test("log in, create, view and delete an event", async ({ page }) => {
  const title = `Smoke-Test ${Date.now()}`;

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

  // Browser back closes the dialog and stays in the app.
  await page.goBack();
  await expect(details).toBeHidden();
  await expect(page.getByRole("tab", { name: "Ansicht: Jahr" })).toBeVisible();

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
});
