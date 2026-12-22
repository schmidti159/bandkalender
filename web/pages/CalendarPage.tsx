import FullCalendar, {
  type CalendarRef,
  type DateClickInfo,
  type EventClickInfo,
  type EventDisplayInfo,
  type EventInput as FcEventInput,
} from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import interactionPlugin from "@fullcalendar/react/interaction";
import listPlugin from "@fullcalendar/react/list";
import deLocale from "@fullcalendar/react/locales/de";
import classicThemePlugin from "@fullcalendar/react/themes/classic";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import "@fullcalendar/react/skeleton.css";
import "@fullcalendar/react/themes/classic/theme.css";
import "@fullcalendar/react/themes/classic/palette.css";
import AddIcon from "@mui/icons-material/Add";
import CancelIcon from "@mui/icons-material/Cancel";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import EventIcon from "@mui/icons-material/Event";
import EventAvailableIcon from "@mui/icons-material/EventAvailable";
import EventBusyIcon from "@mui/icons-material/EventBusy";
import HourglassEmptyIcon from "@mui/icons-material/HourglassEmpty";
import HelpIcon from "@mui/icons-material/Help";
import HelpOutlineIcon from "@mui/icons-material/HelpOutlineOutlined";
import Alert from "@mui/material/Alert";
import Snackbar from "@mui/material/Snackbar";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Container from "@mui/material/Container";
import Fab from "@mui/material/Fab";
import GlobalStyles from "@mui/material/GlobalStyles";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import { alpha, useTheme } from "@mui/material/styles";
import dayjs from "dayjs";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CalendarEvent, EventStatus, Me, Member, RsvpStatus } from "../../shared/types";
import { api, errorMessage } from "../api";
import DuplicateDialog from "../components/DuplicateDialog";
import EventDetailsDialog from "../components/EventDetailsDialog";
import { clearEventLinkFromUrl, eventLinkFromUrl, findLinkedEvent } from "../eventLink";
import EventFormDialog, { type EventFormState } from "../components/EventFormDialog";
import { RSVP_LABEL, STATUS_LABEL, isUpcoming } from "../format";

/** How often open tabs check for changes by other members. */
const POLL_INTERVAL_MS = 15_000;

/** Filter by the event's status (bestätigt / vorläufig / abgesagt). */
type StatusFilter = "all" | EventStatus;
/** Filter by my own answer: unanswered ("open") events or one RSVP state. */
type RsvpFilter = "all" | "open" | RsvpStatus;

interface FilterOption<T extends string> {
  value: T;
  label: string;
  icon: ReactNode;
}

const STATUS_OPTIONS: FilterOption<StatusFilter>[] = [
  { value: "all", label: "Alle", icon: <EventIcon fontSize="small" /> },
  { value: "CONFIRMED", label: STATUS_LABEL.CONFIRMED, icon: <EventAvailableIcon fontSize="small" color="success" /> },
  { value: "TENTATIVE", label: STATUS_LABEL.TENTATIVE, icon: <HourglassEmptyIcon fontSize="small" color="warning" /> },
  { value: "CANCELLED", label: STATUS_LABEL.CANCELLED, icon: <EventBusyIcon fontSize="small" color="error" /> },
];

const RSVP_OPTIONS: FilterOption<RsvpFilter>[] = [
  { value: "all", label: "Alle", icon: <EventIcon fontSize="small" /> },
  { value: "open", label: "Offen", icon: <HelpOutlineIcon fontSize="small" color="disabled" /> },
  { value: "yes", label: RSVP_LABEL.yes, icon: <CheckCircleIcon fontSize="small" color="success" /> },
  { value: "maybe", label: RSVP_LABEL.maybe, icon: <HelpIcon fontSize="small" color="warning" /> },
  { value: "no", label: RSVP_LABEL.no, icon: <CancelIcon fontSize="small" color="error" /> },
];

/** Small select with an icon per option; `suffix` can append e.g. a count to an option label. */
function FilterSelect<T extends string>(props: {
  label: string;
  value: T;
  options: FilterOption<T>[];
  onChange: (value: T) => void;
  suffix?: (value: T) => string;
}) {
  const { label, value, options, onChange, suffix = () => "" } = props;
  const text = (o: FilterOption<T>) => o.label + suffix(o.value);
  return (
    <TextField
      select
      size="small"
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      sx={{ minWidth: 140, flex: { xs: 1, sm: "none" } }}
      slotProps={{
        select: {
          renderValue: (selected) => {
            const option = options.find((o) => o.value === selected)!;
            return (
              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                {option.icon}
                <span>{text(option)}</span>
              </Stack>
            );
          },
        },
      }}
    >
      {options.map((o) => (
        <MenuItem key={o.value} value={o.value}>
          <ListItemIcon>{o.icon}</ListItemIcon>
          <ListItemText>{text(o)}</ListItemText>
        </MenuItem>
      ))}
    </TextField>
  );
}

/** "19:00 - 22:00" (v7's own timeText reads "19:00–22:00 Uhr", too wide for the list's time column). */
function listTime(start: Date | null, end: Date | null) {
  const hm = (d: Date) => dayjs(d).format("HH:mm");
  if (!start) return "";
  return end ? `${hm(start)} - ${hm(end)}` : hm(start);
}

/** Year list rows: time, title, status and location. In v7 this replaces the whole row content, time included. */
function listEventContent(arg: EventDisplayInfo) {
  const { location, status } = arg.event.extendedProps as { location: string | null; status: EventStatus };
  return (
    <span className="ev-row">
      <span className="ev-time">{arg.event.allDay ? "Ganztägig" : listTime(arg.event.start, arg.event.end)}</span>
      <span>
        <span className={status === "CANCELLED" ? "ev-cancelled" : undefined}>{arg.event.title}</span>
        {status === "TENTATIVE" && <span className="ev-meta"> · vorläufig</span>}
        {status === "CANCELLED" && <span className="ev-meta"> · abgesagt</span>}
        {location && <span className="ev-meta"> · {location}</span>}
      </span>
    </span>
  );
}

export default function CalendarPage({ me }: { me: Me }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [rsvpFilter, setRsvpFilter] = useState<RsvpFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<EventFormState | null>(null);
  const [duplicating, setDuplicating] = useState<CalendarEvent | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Version of the shared data the calendar currently shows (see worker/version.ts).
  const shownVersion = useRef<number | null>(null);
  const calendarRef = useRef<CalendarRef>(null);
  // Direct link the page was opened with (/termin/<code>, see eventLink.ts): shown once the events are loaded.
  const linkedEvent = useRef(eventLinkFromUrl());

  const reload = useCallback(async () => {
    try {
      // Read the version first: a change that lands while loading bumps it again and triggers another reload.
      const { version } = await api.version();
      const [ev, mem] = await Promise.all([api.events(), api.members()]);
      shownVersion.current = version;
      setEvents(ev);
      setMembers(mem);
      setError(null);
      const linked = linkedEvent.current;
      if (linked) {
        linkedEvent.current = null;
        // The page's own entry goes back to the plain address; the details dialog shows the link while it is open.
        clearEventLinkFromUrl();
        const event = findLinkedEvent(ev, linked);
        if (event) {
          calendarRef.current?.getApi().gotoDate(event.start);
          setSelectedId(event.id);
        } else {
          setNotice("Termin nicht gefunden – vielleicht wurde er gelöscht.");
        }
      }
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  // Live updates: load on start, then every 15 s check the (cheap) change counter while the tab is visible,
  // and reload only when someone changed something. Also check right away when the tab becomes visible.
  useEffect(() => {
    void reload();
    let checking = false;
    const check = async () => {
      if (checking || document.visibilityState !== "visible") return;
      checking = true;
      try {
        const { version } = await api.version();
        if (version !== shownVersion.current) await reload();
      } catch {
        // Offline or logged out: the next check (or the 401 handler) takes care of it.
      } finally {
        checking = false;
      }
    };
    const timer = window.setInterval(check, POLL_INTERVAL_MS);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [reload]);

  const isOpenForMe = useCallback(
    (e: CalendarEvent) => e.status !== "CANCELLED" && isUpcoming(e) && !e.rsvps.some((r) => r.userId === me.id),
    [me.id],
  );
  const openCount = events.filter(isOpenForMe).length;

  const fcEvents = useMemo<FcEventInput[]>(() => {
    const p = theme.palette;
    return events
      .filter((e) => statusFilter === "all" || e.status === statusFilter)
      .filter((e) => {
        if (rsvpFilter === "all") return true;
        if (rsvpFilter === "open") return isOpenForMe(e);
        return e.rsvps.some((r) => r.userId === me.id && r.status === rsvpFilter);
      })
      .map((e) => {
        const mine = e.rsvps.find((r) => r.userId === me.id)?.status;
        const color = mine === "yes" ? p.success : mine === "no" ? p.error : mine === "maybe" ? p.warning : null;
        const cancelled = e.status === "CANCELLED";
        return {
          id: e.id,
          // "?" marks events I haven't answered, the microphone gigs; both show in every view.
          title: (mine ? "" : "? ") + (e.isGig ? "🎤 " : "") + e.summary,
          start: e.start,
          end: e.end,
          allDay: e.allDay,
          // Unanswered events (no color) are drawn as a dashed primary outline by the "ev-open" styles below.
          color: cancelled ? p.action.disabled : (color?.main ?? p.primary.main),
          contrastColor: cancelled ? p.text.secondary : (color?.contrastText ?? p.primary.contrastText),
          extendedProps: { location: e.location, status: e.status, open: !mine && !cancelled, cancelled },
        };
      });
  }, [events, statusFilter, rsvpFilter, isOpenForMe, me.id, theme.palette]);

  const knownCategories = useMemo(() => [...new Set(events.flatMap((e) => e.categories))].sort(), [events]);
  const selected = events.find((e) => e.id === selectedId) ?? null;

  function upsert(event: CalendarEvent) {
    setEvents((list) => {
      const others = list.filter((e) => e.id !== event.id);
      return [...others, event].sort((a, b) => a.start.localeCompare(b.start));
    });
  }

  function createAt(date: dayjs.Dayjs, withTime: boolean) {
    const start = withTime ? date : date.hour(19).minute(0).second(0).millisecond(0);
    setForm({ mode: "create", start, end: start.add(3, "hour"), allDay: false });
  }

  function onDateClick(arg: DateClickInfo) {
    createAt(dayjs(arg.date), !arg.allDay);
  }

  function onEventClick(arg: EventClickInfo) {
    arg.jsEvent.preventDefault();
    setSelectedId(arg.event.id);
  }

  return (
    <Container maxWidth="lg" sx={{ pt: 3, pb: 12 }}>
      {/* FullCalendar v7 has no fixed fc-* classes: the class hooks below (eventClass, toolbarTitleClass, …) add
          these "cal-*" classes, and the classic theme's colors come from its --fc-classic-* variables. */}
      <GlobalStyles
        styles={{
          ".cal": {
            "--fc-classic-background": theme.palette.background.paper,
            "--fc-classic-foreground": theme.palette.text.primary,
            "--fc-classic-border": theme.palette.divider,
            "--fc-classic-muted": theme.palette.action.hover,
            "--fc-classic-faint": theme.palette.action.hover,
            "--fc-classic-muted-foreground": theme.palette.text.secondary,
            "--fc-classic-today": alpha(theme.palette.primary.main, 0.08),
            "--fc-classic-highlight": alpha(theme.palette.primary.main, 0.16),
            "--fc-classic-now": theme.palette.error.main,
            "--fc-classic-primary": theme.palette.primary.main,
            "--fc-classic-primary-foreground": theme.palette.primary.contrastText,
            "--fc-classic-button": theme.palette.primary.main,
            "--fc-classic-button-border": theme.palette.primary.main,
            "--fc-classic-button-strong": theme.palette.primary.dark,
            "--fc-classic-button-strong-border": theme.palette.primary.dark,
            "--fc-classic-button-outline": alpha(theme.palette.primary.main, 0.5),
            "--fc-classic-button-foreground": theme.palette.primary.contrastText,
            fontFamily: theme.typography.fontFamily,
          },
          ".cal .cal-button": { textTransform: "none", boxShadow: "none !important" },
          ".cal .cal-title": { fontSize: isMobile ? "1.1rem" : "1.4rem", fontWeight: 500, margin: 0 },
          ".cal .cal-toolbar": { flexWrap: "wrap", gap: 8 },
          ".cal .cal-event": { cursor: "pointer" },
          ".cal .cal-slot": { cursor: "copy" },
          // The theme paints events from these two variables (set per event from `color`/`contrastColor`).
          ".cal .cal-event.ev-open": {
            "--fc-event-color": "transparent !important",
            "--fc-event-contrast-color": `${theme.palette.primary.main} !important`,
            border: `2px dashed ${theme.palette.primary.main} !important`,
          },
          ".cal .ev-cancelled": { textDecoration: "line-through" },
          ".cal .ev-meta": { color: theme.palette.text.secondary },
          ".cal .ev-row": { display: "flex", gap: 16 },
          ".cal .ev-time": { flex: "none", width: "7.5em", whiteSpace: "nowrap" },
        }}
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Stack direction="row" useFlexGap spacing={1.5} sx={{ mb: 2, alignItems: "center", flexWrap: "wrap" }}>
        <FilterSelect label="Status" value={statusFilter} options={STATUS_OPTIONS} onChange={setStatusFilter} />
        <FilterSelect
          label="Meine Antwort"
          value={rsvpFilter}
          options={RSVP_OPTIONS}
          onChange={setRsvpFilter}
          suffix={(v) => (v === "open" ? ` (${openCount})` : "")}
        />
        <Typography variant="body2" color="text.secondary" sx={{ pl: 1 }}>
          {openCount === 0
            ? "Du hast auf alle kommenden Termine geantwortet."
            : `Du hast bei ${openCount} kommenden ${openCount === 1 ? "Termin" : "Terminen"} noch nicht geantwortet.`}
        </Typography>
      </Stack>

      <Paper variant="outlined" className="cal" sx={{ p: { xs: 1, sm: 2 } }}>
        <FullCalendar
          ref={calendarRef}
          plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin, classicThemePlugin]}
          locale={deLocale}
          colorScheme={theme.palette.mode}
          toolbarClass="cal-toolbar"
          toolbarTitleClass="cal-title"
          buttonClass="cal-button"
          dayCellClass="cal-slot"
          slotLaneClass="cal-slot"
          eventClass={(info) => {
            const { open, cancelled } = info.event.extendedProps as { open: boolean; cancelled: boolean };
            // Only in the grids: the year list shows a colored dot and strikes through just the title itself.
            const grid = info.view.type !== "year";
            return ["cal-event", grid && open ? "ev-open" : "", grid && cancelled ? "ev-cancelled" : ""].join(" ");
          }}
          initialView={isMobile ? "year" : "dayGridMonth"}
          headerToolbar={
            isMobile
              ? { left: "prev,next", center: "title", right: "heute" }
              : { left: "prev,next heute", center: "title", right: "timeGridWeek,dayGridMonth,year" }
          }
          footerToolbar={isMobile ? { center: "timeGridWeek,dayGridMonth,year" } : undefined}
          // Own "Heute" button instead of the built-in "today": that one is disabled while today is anywhere in the
          // shown range, so after "<" in the year list (range still contains today) there was no way back to today.
          buttons={{
            heute: { text: "Heute", hint: "Heute", click: () => calendarRef.current?.getApi().today() },
            timeGridWeek: { text: "Woche" },
            dayGridMonth: { text: "Monat" },
            year: { text: "Jahr" },
          }}
          viewHint={(buttonText: string) => `Ansicht: ${buttonText}`}
          views={{
            dayGridMonth: { displayEventEnd: false },
            // Jahr: all events from today on, for the next 12 months, as one list; prev/next shift it by a month.
            // The duration must be given in days: prev/next first round the current date down to the start of the
            // duration's unit (month/year) and then add the step, so with { years: 1 } or { months: 12 } "next"
            // landed before the current start and the list wandered into the past.
            year: {
              type: "list",
              duration: { days: 365 },
              dateAlignment: "day",
              dateIncrement: { months: 1 },
              titleFormat: { day: "numeric", month: "short", year: "numeric" },
              eventContent: listEventContent,
            },
          }}
          noEventsText="Keine Termine in diesem Zeitraum"
          height="auto"
          eventDisplay="block"
          displayEventEnd
          eventTimeFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
          slotMinTime="08:00:00"
          nowIndicator
          events={fcEvents}
          eventClick={onEventClick}
          dateClick={onDateClick}
        />
      </Paper>

      <Fab
        color="primary"
        variant="extended"
        onClick={() => createAt(dayjs(), false)}
        sx={{ position: "fixed", right: 24, bottom: 24 }}
      >
        <AddIcon sx={{ mr: 1 }} />
        Termin
      </Fab>

      <EventDetailsDialog
        event={selected}
        me={me}
        members={members}
        onClose={() => setSelectedId(null)}
        onEdit={(event) => {
          setSelectedId(null);
          setForm({ mode: "edit", event });
        }}
        onDuplicate={(event) => {
          setSelectedId(null);
          setDuplicating(event);
        }}
        onChanged={upsert}
        onDeleted={(id) => {
          setSelectedId(null);
          setEvents((list) => list.filter((e) => e.id !== id));
        }}
      />
      <DuplicateDialog
        event={duplicating}
        onClose={() => setDuplicating(null)}
        onDuplicated={(count) => {
          setDuplicating(null);
          setNotice(count === 1 ? "1 Kopie angelegt." : `${count} Kopien angelegt.`);
          void reload();
        }}
      />
      <Snackbar
        open={notice !== null}
        autoHideDuration={4000}
        onClose={() => setNotice(null)}
        message={notice}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
      <EventFormDialog
        state={form}
        knownCategories={knownCategories}
        onClose={() => setForm(null)}
        onSaved={(event) => {
          upsert(event);
          setForm(null);
          setSelectedId(event.id);
        }}
      />
    </Container>
  );
}
