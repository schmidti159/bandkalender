// Small hand-written input validators. Throw ValidationError → HTTP 400.
import { EVENT_STATUSES, MIN_PASSWORD_LENGTH, RSVP_STATUSES } from "../shared/types";
import type { EventStatus, RsvpStatus } from "../shared/types";

export class ValidationError extends Error {}

type Body = Record<string, unknown>;

export function asObject(value: unknown): Body {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ValidationError("Ungültige Anfrage.");
  }
  return value as Body;
}

export function requiredString(body: Body, field: string, label: string, max: number): string {
  const v = body[field];
  if (typeof v !== "string" || v.trim() === "") throw new ValidationError(`${label} fehlt.`);
  const trimmed = v.trim();
  if (trimmed.length > max) throw new ValidationError(`${label} ist zu lang (max. ${max} Zeichen).`);
  return trimmed;
}

export function optionalString(body: Body, field: string, label: string, max: number): string | null {
  const v = body[field];
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") throw new ValidationError(`${label} ist ungültig.`);
  const trimmed = v.trim();
  if (trimmed.length > max) throw new ValidationError(`${label} ist zu lang (max. ${max} Zeichen).`);
  return trimmed === "" ? null : trimmed;
}

export function optionalBoolean(body: Body, field: string): boolean | undefined {
  const v = body[field];
  if (v === undefined) return undefined;
  if (typeof v !== "boolean") throw new ValidationError(`Feld ${field} ist ungültig.`);
  return v;
}

const USERNAME_RE = /^[a-z0-9._-]{2,32}$/i;

export function username(body: Body): string {
  const v = requiredString(body, "username", "Benutzername", 32);
  if (!USERNAME_RE.test(v)) {
    throw new ValidationError("Benutzername: 2–32 Zeichen, nur Buchstaben, Ziffern, Punkt, Binde- und Unterstrich.");
  }
  return v;
}

export function newPassword(body: Body, field: string): string {
  const v = body[field];
  if (typeof v !== "string" || v.length < MIN_PASSWORD_LENGTH) {
    throw new ValidationError(`Das Passwort muss mindestens ${MIN_PASSWORD_LENGTH} Zeichen lang sein.`);
  }
  if (v.length > 200) throw new ValidationError("Das Passwort ist zu lang.");
  return v;
}

export function rsvpStatus(body: Body): RsvpStatus {
  const v = body.status;
  if (!RSVP_STATUSES.includes(v as RsvpStatus)) throw new ValidationError("Ungültige Antwort.");
  return v as RsvpStatus;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export interface NormalizedEvent {
  summary: string;
  description: string | null;
  location: string | null;
  url: string | null;
  start: string;
  end: string;
  allDay: boolean;
  status: EventStatus;
  categories: string[];
  isGig: boolean;
}

export function eventInput(raw: unknown): NormalizedEvent {
  const body = asObject(raw);
  const summary = requiredString(body, "summary", "Titel", 200);
  const description = optionalString(body, "description", "Beschreibung", 5000);
  const location = optionalString(body, "location", "Ort", 300);
  const url = optionalString(body, "url", "Link", 2000);
  if (url) {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new ValidationError("Der Link ist ungültig.");
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new ValidationError("Der Link muss mit http:// oder https:// beginnen.");
    }
  }

  const allDay = body.allDay === true;
  if (body.allDay !== undefined && typeof body.allDay !== "boolean") throw new ValidationError("Ganztägig ist ungültig.");
  if (typeof body.start !== "string" || typeof body.end !== "string") {
    throw new ValidationError("Beginn und Ende sind erforderlich.");
  }
  let start: string;
  let end: string;
  if (allDay) {
    if (!isValidDate(body.start) || !isValidDate(body.end)) throw new ValidationError("Ungültiges Datum.");
    start = body.start;
    end = body.end;
    if (end <= start) throw new ValidationError("Das Ende muss nach dem Beginn liegen.");
  } else {
    const s = Date.parse(body.start);
    const e = Date.parse(body.end);
    if (Number.isNaN(s) || Number.isNaN(e)) throw new ValidationError("Ungültige Uhrzeit.");
    if (e < s) throw new ValidationError("Das Ende muss nach dem Beginn liegen.");
    start = new Date(s).toISOString();
    end = new Date(e).toISOString();
  }

  let status: EventStatus = "CONFIRMED";
  if (body.status !== undefined) {
    if (!EVENT_STATUSES.includes(body.status as EventStatus)) throw new ValidationError("Ungültiger Status.");
    status = body.status as EventStatus;
  }

  let categories: string[] = [];
  if (body.categories !== undefined) {
    if (!Array.isArray(body.categories) || body.categories.some((c) => typeof c !== "string")) {
      throw new ValidationError("Kategorien sind ungültig.");
    }
    categories = [...new Set((body.categories as string[]).map((c) => c.trim()).filter(Boolean))];
    if (categories.length > 10 || categories.some((c) => c.length > 50)) {
      throw new ValidationError("Zu viele oder zu lange Kategorien.");
    }
  }

  if (body.isGig !== undefined && typeof body.isGig !== "boolean") throw new ValidationError("Auftritt ist ungültig.");
  const isGig = body.isGig === true;

  return { summary, description, location, url, start, end, allDay, status, categories, isGig };
}
