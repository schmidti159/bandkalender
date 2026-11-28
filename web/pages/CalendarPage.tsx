import type { DateClickArg } from "@fullcalendar/interaction";
import type { EventClickArg, EventContentArg, EventInput as FcEventInput } from "@fullcalendar/core";
import deLocale from "@fullcalendar/core/locales/de";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import listPlugin from "@fullcalendar/list";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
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

/** Agenda rows: title plus status and location. */
function listEventContent(arg: EventContentArg) {
  const { location, status } = arg.event.extendedProps as { location: string | null; status: EventStatus };
  return (
    <>
      <span className="fc-list-event-title-text">{arg.event.title}</span>
      {status === "TENTATIVE" && <span className="ev-meta"> · vorläufig</span>}
      {status === "CANCELLED" && <span className="ev-meta"> · abgesagt</span>}
      {location && <span className="ev-meta"> · {location}</span>}
    </>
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
  const calendarRef = useRef<FullCalendar>(null);

  const reload = useCallback(async () => {
    try {
      // Read the version first: a change that lands while loading bumps it again and triggers another reload.
      const { version } = await api.version();
      const [ev, mem] = await Promise.all([api.events(), api.members()]);
      shownVersion.current = version;
      setEvents(ev);
      setMembers(mem);
      setError(null);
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
          title: (mine ? "" : "? ") + e.summary,
          start: e.start,
          end: e.end,
          allDay: e.allDay,
          backgroundColor: cancelled ? p.action.disabledBackground : (color?.main ?? p.background.paper),
          borderColor: cancelled ? p.action.disabled : (color?.main ?? p.primary.main),
          textColor: cancelled ? p.text.secondary : (color?.contrastText ?? p.primary.main),
          classNames: [cancelled ? "ev-cancelled" : "", mine ? "" : "ev-open"],
          extendedProps: { location: e.location, status: e.status },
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

  function onDateClick(arg: DateClickArg) {
    createAt(dayjs(arg.date), !arg.allDay);
  }

  function onEventClick(arg: EventClickArg) {
    arg.jsEvent.preventDefault();
    setSelectedId(arg.event.id);
  }

  return (
    <Container maxWidth="lg" sx={{ pt: 3, pb: 12 }}>
      <GlobalStyles
        styles={{
          ".fc": {
            "--fc-border-color": theme.palette.divider,
            "--fc-page-bg-color": theme.palette.background.paper,
            "--fc-neutral-bg-color": theme.palette.action.hover,
            "--fc-list-event-hover-bg-color": theme.palette.action.hover,
            "--fc-today-bg-color": alpha(theme.palette.primary.main, 0.08),
            "--fc-button-text-color": theme.palette.primary.contrastText,
            "--fc-button-bg-color": theme.palette.primary.main,
            "--fc-button-border-color": theme.palette.primary.main,
            "--fc-button-hover-bg-color": theme.palette.primary.dark,
            "--fc-button-hover-border-color": theme.palette.primary.dark,
            "--fc-button-active-bg-color": theme.palette.primary.dark,
            "--fc-button-active-border-color": theme.palette.primary.dark,
            fontFamily: theme.typography.fontFamily,
          },
          ".fc .fc-button": { textTransform: "none", borderRadius: 8, boxShadow: "none !important" },
          ".fc .fc-toolbar-title": { fontSize: isMobile ? "1.1rem" : "1.4rem", fontWeight: 500 },
          ".fc .fc-toolbar.fc-header-toolbar": { flexWrap: "wrap", gap: 8 },
          ".fc .fc-event": { cursor: "pointer" },
          ".fc .fc-daygrid-day, .fc .fc-timegrid-slot": { cursor: "copy" },
          ".fc .fc-daygrid-event.ev-open, .fc .fc-timegrid-event.ev-open": { borderStyle: "dashed", borderWidth: 2 },
          ".fc .ev-cancelled .fc-event-title, .fc .ev-cancelled .fc-list-event-title": {
            textDecoration: "line-through",
          },
          ".fc a": { color: "inherit", textDecoration: "none" },
          ".fc .ev-meta": { color: theme.palette.text.secondary },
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

      <Paper variant="outlined" sx={{ p: { xs: 1, sm: 2 } }}>
        <FullCalendar
          ref={calendarRef}
          plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
          locale={deLocale}
          initialView={isMobile ? "agenda" : "dayGridMonth"}
          headerToolbar={
            isMobile
              ? { left: "prev,next", center: "title", right: "heute" }
              : { left: "prev,next heute", center: "title", right: "dayGridMonth,timeGridWeek,agenda" }
          }
          footerToolbar={isMobile ? { center: "dayGridMonth,timeGridWeek,agenda" } : undefined}
          // Own "Heute" button instead of the built-in "today": that one is disabled while today is anywhere in the
          // shown range, so after "<" in the agenda (range still contains today) there was no way back to today.
          customButtons={{ heute: { text: "Heute", hint: "Heute", click: () => calendarRef.current?.getApi().today() } }}
          viewHint={(buttonText: string) => `Ansicht: ${buttonText}`}
          views={{
            dayGridMonth: { buttonText: "Monat", displayEventEnd: false },
            timeGridWeek: { buttonText: "Woche" },
            // Agenda: all events from today on, for the next 12 months, as one list; prev/next shift it by a month.
            // The duration must be given in days: prev/next first round the current date down to the start of the
            // duration's unit (month/year) and then add the step, so with { years: 1 } or { months: 12 } "next"
            // landed before the current start and the list wandered into the past.
            agenda: {
              type: "list",
              duration: { days: 365 },
              dateAlignment: "day",
              dateIncrement: { months: 1 },
              buttonText: "Agenda",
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
