import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import { useTheme } from "@mui/material/styles";
import { DateCalendar } from "@mui/x-date-pickers/DateCalendar";
import { PickerDay, type PickerDayProps } from "@mui/x-date-pickers/PickerDay";
import dayjs, { type Dayjs } from "dayjs";
import { createContext, useContext, useEffect, useState } from "react";
import type { CalendarEvent } from "../../shared/types";
import { api, errorMessage } from "../api";
import { formatEventRange } from "../format";

const MAX_COPIES = 100;
const KEY_FORMAT = "YYYY-MM-DD";

/** Lets the custom day cell know which days are selected and which one is the original. */
const SelectionContext = createContext<{ selected: Set<string>; sourceKey: string }>({
  selected: new Set(),
  sourceKey: "",
});

function MultiSelectDay(props: PickerDayProps) {
  const { selected, sourceKey } = useContext(SelectionContext);
  const key = props.day.format(KEY_FORMAT);
  const isSelected = !props.outsideCurrentMonth && selected.has(key);
  const isSource = !props.outsideCurrentMonth && key === sourceKey;
  return (
    <PickerDay
      {...props}
      selected={isSelected}
      isVisuallySelected={isSelected}
      sx={isSource ? { border: "2px dashed", borderColor: "primary.main" } : undefined}
    />
  );
}

/** Start/end for a copy on `date`: same local time of day and same duration as the original. */
function occurrenceOn(event: CalendarEvent, date: Dayjs): { start: string; end: string } {
  if (event.allDay) {
    const days = dayjs(event.end).diff(dayjs(event.start), "day");
    return { start: date.format(KEY_FORMAT), end: date.add(days, "day").format(KEY_FORMAT) };
  }
  const start = dayjs(event.start);
  const newStart = date.hour(start.hour()).minute(start.minute()).second(0).millisecond(0);
  const duration = dayjs(event.end).diff(start);
  return { start: newStart.toISOString(), end: newStart.add(duration, "millisecond").toISOString() };
}

interface Props {
  event: CalendarEvent | null;
  onClose: () => void;
  onDuplicated: (count: number) => void;
}

export default function DuplicateDialog({ event, onClose, onDuplicated }: Props) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSelected(new Set());
    setError(null);
  }, [event?.id]);

  if (!event) return null;
  const sourceKey = dayjs(event.start).format(KEY_FORMAT);
  const sortedDays = [...selected].sort();

  function toggle(day: Dayjs | null) {
    if (!day) return;
    const key = day.format(KEY_FORMAT);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else if (next.size < MAX_COPIES) next.add(key);
      return next;
    });
  }

  async function submit() {
    if (!event || selected.size === 0) return;
    setBusy(true);
    setError(null);
    try {
      const occurrences = sortedDays.map((key) => occurrenceOn(event, dayjs(key)));
      const { ids } = await api.duplicateEvent(event.id, occurrences);
      onDuplicated(ids.length);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" fullScreen={fullScreen}>
      <DialogTitle>Termin duplizieren</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5}>
          <Typography variant="body2">
            <strong>{event.summary}</strong> · {formatEventRange(event)}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Tippe alle Tage an, an denen der Termin zusätzlich stattfinden soll. Uhrzeit, Ort, Status und Beschreibung
            werden übernommen, Rückmeldungen nicht. Der gestrichelte Tag ist das Original.
          </Typography>
          {error && <Alert severity="error">{error}</Alert>}
          <SelectionContext.Provider value={{ selected, sourceKey }}>
            <DateCalendar
              value={null}
              onChange={toggle}
              referenceDate={dayjs(event.start)}
              slots={{ day: MultiSelectDay }}
              sx={{ mx: "auto" }}
            />
          </SelectionContext.Provider>
          <Box>
            <Typography variant="subtitle2" gutterBottom>
              Ausgewählt: {selected.size} {selected.size === 1 ? "Tag" : "Tage"}
            </Typography>
            <Stack direction="row" useFlexGap spacing={0.5} sx={{ flexWrap: "wrap" }}>
              {sortedDays.map((key) => (
                <Chip
                  key={key}
                  size="small"
                  label={dayjs(key).format("dd., D. MMM YYYY")}
                  onDelete={() => toggle(dayjs(key))}
                />
              ))}
            </Stack>
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Abbrechen</Button>
        <Button variant="contained" onClick={submit} disabled={selected.size === 0} loading={busy}>
          {selected.size === 1 ? "1 Termin anlegen" : `${selected.size} Termine anlegen`}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
