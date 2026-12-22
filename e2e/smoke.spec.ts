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

test("deactivated members stay in the statistics; checks, crosses and missing attendance", async ({ page, browser }, testInfo) => {
  const suffix = `${testInfo.project.name}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const username = `e2e-${suffix}`;
  const name = `E2E ${suffix}`;
  await login(page);

  // A new member, added on the members' page (each project its own, as both run against the same database).
  await page.goto("/mitglieder");
  await page.getByRole("button", { name: "Hinzufügen" }).click();
  const add = page.getByRole("dialog", { name: "Mitglied hinzufügen" });
  await add.getByRole("textbox", { name: "Benutzername" }).fill(username);
  await add.getByRole("textbox", { name: "Anzeigename" }).fill(name);
  const startPassword = await add.getByRole("textbox", { name: "Startpasswort" }).inputValue();
  await add.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("cell", { name, exact: true })).toBeVisible();

  // Back closes a dialog first and stays on the page.
  await page.getByRole("button", { name: "Hinzufügen" }).click();
  await expect(add).toBeVisible();
  await page.goBack();
  await expect(add).toBeHidden();
  await expect(page).toHaveURL(/\/mitglieder$/);

  // Two gigs that started just now (so they can be recorded): the member was at the first, the second isn't
  // recorded. Set up through the API; recording through the UI is covered by the test above.
  const users = (await (await page.request.get("/api/admin/users")).json()) as { id: string; username: string }[];
  const memberId = users.find((u) => u.username === username)!.id;
  const createGig = async (summary: string, minutesAgo: number) => {
    const start = new Date(Date.now() - minutesAgo * 60_000);
    const res = await page.request.post("/api/events", {
      data: { summary, start: start.toISOString(), end: new Date(start.getTime() + 3_600_000).toISOString(), allDay: false, isGig: true },
    });
    expect(res.status()).toBe(201);
    return (await res.json()) as { id: string; code: string };
  };
  const recordedTitle = `Erfasst ${suffix}`;
  const openTitle = `Offen ${suffix}`;
  const recorded = await createGig(recordedTitle, 2);
  const open = await createGig(openTitle, 1);
  const put = await page.request.put(`/api/events/${recorded.id}/attendance`, { data: { userIds: [memberId] } });
  expect(put.status()).toBe(200);

  // Deactivate: confirm, then the member is listed under "Ehemalige".
  await page.reload();
  await page.getByRole("button", { name: `${name} deaktivieren` }).click();
  await page.getByRole("dialog", { name: "Mitglied deaktivieren?" }).getByRole("button", { name: "Deaktivieren" }).click();
  await expect(page.getByText(`${name} ist jetzt ehemaliges Mitglied.`)).toBeVisible();
  await expect(page.getByRole("table", { name: "Ehemalige Mitglieder" }).getByRole("cell", { name, exact: true })).toBeVisible();

  // The former member can no longer log in.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await otherPage.goto("/");
  await otherPage.getByRole("textbox", { name: "Benutzername" }).fill(username);
  await otherPage.locator('input[autocomplete="current-password"]').fill(startPassword);
  await otherPage.getByRole("button", { name: "Anmelden" }).click();
  await expect(otherPage.getByText("Benutzername oder Passwort falsch.")).toBeVisible();
  await other.close();

  // In the events: still listed as present (marked former), but no longer among the members without an answer.
  await page.goto(`/termin/${recorded.code}`);
  const recordedDetails = page.getByRole("dialog", { name: recordedTitle });
  await expect(recordedDetails.getByText(`${name} (ehemalig)`)).toBeVisible();
  await expect(recordedDetails.getByText(/Keine Antwort/)).toBeVisible();
  await expect(recordedDetails.getByText(new RegExp(`^[^(]*${name}[^(]*$`))).toHaveCount(0);

  // Statistics: the former member's row has a check in the recorded gig, Admin a cross; the unrecorded gig shows
  // "–" and is listed as missing.
  await page.goto("/statistik");
  const table = page.getByRole("table", { name: "Anwesenheit pro Mitglied" });
  await expect(table).toBeVisible();
  const headers = await table.getByRole("columnheader").allTextContents();
  const recordedColumn = headers.findIndex((h) => h.includes(recordedTitle));
  const openColumn = headers.findIndex((h) => h.includes(openTitle));
  expect(recordedColumn).toBeGreaterThan(0);
  expect(openColumn).toBeGreaterThan(0);
  const row = (rowName: string) =>
    table.getByRole("row").filter({ has: page.getByRole("cell", { name: rowName, exact: true }) });
  const memberRow = row(`${name} (ehemalig)`);
  await expect(memberRow.getByRole("cell").nth(recordedColumn)).toHaveAttribute("aria-label", "anwesend");
  await expect(memberRow.getByRole("cell").nth(openColumn)).toHaveAttribute("aria-label", "nicht erfasst");
  await expect(row("Admin").getByRole("cell").nth(recordedColumn)).toHaveAttribute("aria-label", "nicht anwesend");
  await expect(page.getByRole("alert").getByRole("link", { name: new RegExp(openTitle) })).toBeVisible();

  // Last year has none of this year's gigs.
  await page.getByRole("button", { name: "Letztes Jahr" }).click();
  await expect(table.getByRole("columnheader", { name: new RegExp(recordedTitle) })).toHaveCount(0);

  // Clean up: delete the gigs and the member (with a warning that the statistics lose the history).
  for (const gig of [recorded, open]) {
    expect((await page.request.delete(`/api/events/${gig.id}`, { data: {} })).status()).toBe(200);
  }
  await page.goto("/mitglieder");
  await page.getByRole("button", { name: `${name} löschen` }).click();
  const confirm = page.getByRole("dialog", { name: "Mitglied löschen?" });
  await expect(confirm.getByText(/fällt damit aus der Statistik/)).toBeVisible();
  await confirm.getByRole("button", { name: "Löschen" }).click();
  await expect(page.getByRole("cell", { name, exact: true })).toHaveCount(0);
});
