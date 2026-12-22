import { type Page, expect, test } from "@playwright/test";

// Local seed account from scripts/seed-local.mjs (development/test database only).
const USER = "admin";
const PASSWORD = "dev-passwort-123";

// Unique per run and project: desktop and mobile run in parallel against the same database.
const uniqueTitle = (prefix: string, project: string) =>
  `${prefix} ${project} ${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

async function login(page: Page) {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Benutzername" }).fill(USER);
  const password = page.locator('input[autocomplete="current-password"]');
  await password.fill(PASSWORD);
  await page.getByRole("button", { name: "Passwort anzeigen" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Anmelden" }).click();
}

test("log in, create, view, link and delete an event", async ({ page }, testInfo) => {
  const title = uniqueTitle("Smoke-Test", testInfo.project.name);
  await login(page);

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

test("record attendance at today's gig and see it in the statistics", async ({ page }, testInfo) => {
  const title = uniqueTitle("Auftritt-Test", testInfo.project.name);
  await login(page);

  // A gig tonight: attendance can already be recorded on the day itself.
  await page.getByRole("button", { name: "Termin" }).click();
  const form = page.getByRole("dialog", { name: "Neuer Termin" });
  await form.getByRole("textbox", { name: "Titel" }).fill(title);
  await form.getByRole("switch", { name: "Auftritt" }).check();
  await form.getByRole("button", { name: "Speichern" }).click();
  const details = page.getByRole("dialog", { name: title });
  await expect(details.getByText("Noch nicht erfasst.")).toBeVisible();

  // Recorded as "nobody" first (e.g. before the answers came in).
  await details.getByRole("button", { name: "Anwesenheit erfassen" }).click();
  const attendance = page.getByRole("dialog", { name: "Anwesenheit erfassen" });
  await attendance.getByRole("button", { name: "Keine" }).click();
  await attendance.getByRole("button", { name: /Speichern/ }).click();
  await expect(details.getByText("Niemand.")).toBeVisible();

  // Then say yes and change the attendance: with nobody recorded, the yes answers are preselected.
  await details.getByRole("button", { name: "Zusage" }).click();
  await expect(details.getByText("Zusagen (1)")).toBeVisible();
  await details.getByRole("button", { name: "Ändern" }).click();
  await expect(attendance.getByRole("checkbox", { name: "Admin" })).toBeChecked();
  await attendance.getByRole("button", { name: /Speichern/ }).click();
  await expect(attendance).toBeHidden();
  await expect(details.getByText("Anwesenheit (1)")).toBeVisible();
  await details.getByRole("button", { name: "Schließen" }).click();

  // The statistics (own address, also after a reload) count it for this year.
  await page.getByRole("button", { name: "Benutzermenü" }).click();
  await page.getByRole("menuitem", { name: "Statistik" }).click();
  await expect(page).toHaveURL(/\/statistik$/);
  await page.reload();
  const table = page.getByRole("table", { name: "Anwesenheit pro Mitglied" });
  const adminRow = table.getByRole("row").filter({ has: page.getByRole("cell", { name: "Admin", exact: true }) });
  await expect(adminRow).toBeVisible();
  // One column per gig: the new gig is in the table, with a check (present) in Admin's row.
  await expect(table.getByRole("columnheader", { name: title.slice(0, 10) }).first()).toBeVisible();
  await expect(adminRow.getByLabel("anwesend", { exact: true }).first()).toBeVisible();

  // The members' page too; the browser's back button returns to the statistics and then to the calendar.
  await page.getByRole("button", { name: "Benutzermenü" }).click();
  await page.getByRole("menuitem", { name: "Mitglieder" }).click();
  await expect(page).toHaveURL(/\/mitglieder$/);
  await expect(page.getByRole("heading", { name: "Mitglieder" })).toBeVisible();
  await page.goBack();
  await expect(table).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === "/");

  // Clean up.
  await page.getByRole("tab", { name: "Ansicht: Jahr" }).click();
  await page.getByText(title).click();
  await page.getByRole("dialog", { name: title }).getByRole("button", { name: "Löschen" }).click();
  await page.getByRole("dialog", { name: "Termin löschen?" }).getByRole("button", { name: "Löschen" }).click();
  await expect(page.getByText(title)).toHaveCount(0);
});
