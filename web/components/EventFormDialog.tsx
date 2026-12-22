import Alert from "@mui/material/Alert";
import Autocomplete from "@mui/material/Autocomplete";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "./AppDialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import useMediaQuery from "@mui/material/useMediaQuery";
import { useTheme } from "@mui/material/styles";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { DateTimePicker } from "@mui/x-date-pickers/DateTimePicker";
import dayjs, { type Dayjs } from "dayjs";
import { type FormEvent, useEffect, useState } from "react";
import { EVENT_STATUSES, type CalendarEvent, type EventInput, type EventStatus } from "../../shared/types";
import { api, errorMessage } from "../api";
import { STATUS_LABEL } from "../format";

const QUICK_TITLES = ["Bandprobe"];

export type EventFormState =
  | { mode: "create"; start: Dayjs; end: Dayjs; allDay: boolean }
  | { mode: "edit"; event: CalendarEvent };

interface Props {
  state: EventFormState | null;
  knownCategories: string[];
  onClose: () => void;
  onSaved: (event: CalendarEvent) => void;
}

interface Fields {
  summary: string;
  allDay: boolean;
  start: Dayjs;
  /** Timed: end time. All-day: last day (inclusive, as shown to the user). */
  end: Dayjs;
  status: EventStatus;
  location: string;
  url: string;
  description: string;
  categories: string[];
  isGig: boolean;
}

function initialFields(state: EventFormState): Fields {
  if (state.mode === "create") {
    return {
      summary: "",
      allDay: state.allDay,
      start: state.start,
      end: state.end,
      status: "CONFIRMED",
      location: "",
      url: "",
      description: "",
      categories: [],
      isGig: false,
    };
  }
  const e = state.event;
  return {
    summary: e.summary,
    allDay: e.allDay,
    start: dayjs(e.start),
    end: e.allDay ? dayjs(e.end).subtract(1, "day") : dayjs(e.end),
    status: e.status,
    location: e.location ?? "",
    url: e.url ?? "",
    description: e.description ?? "",
    categories: e.categories,
    isGig: e.isGig,
  };
}

function toInput(f: Fields): EventInput {
  return {
    summary: f.summary,
    allDay: f.allDay,
    start: f.allDay ? f.start.format("YYYY-MM-DD") : f.start.toISOString(),
    end: f.allDay ? f.end.add(1, "day").format("YYYY-MM-DD") : f.end.toISOString(),
    status: f.status,
    location: f.location || null,
    url: f.url || null,
    description: f.description || null,
    categories: f.categories,
    isGig: f.isGig,
  };
}

export default function EventFormDialog({ state, knownCategories, onClose, onSaved }: Props) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const [fields, setFields] = useState<Fields | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (state) {
      setFields(initialFields(state));
      setError(null);
    }
  }, [state]);

  if (!fields) return null;
  const set = (patch: Partial<Fields>) => setFields({ ...fields, ...patch });

  function changeStart(value: Dayjs | null) {
    if (!value || !value.isValid() || !fields) return;
    // Keep the duration when the start moves.
    const duration = fields.end.diff(fields.start);
    set({ start: value, end: value.add(Math.max(duration, 0), "millisecond") });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!fields || !state) return;
    if (fields.end.isBefore(fields.start)) {
      setError("Das Ende muss nach dem Beginn liegen.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const input = toInput(fields);
      const saved = state.mode === "create" ? await api.createEvent(input) : await api.updateEvent(state.event.id, input);
      onSaved(saved);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={state !== null} onClose={onClose} fullWidth maxWidth="sm" fullScreen={fullScreen}>
      <form onSubmit={submit}>
        <DialogTitle>{state?.mode === "edit" ? "Termin bearbeiten" : "Neuer Termin"}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {error && <Alert severity="error">{error}</Alert>}
            <Stack direction="row" spacing={1}>
              {QUICK_TITLES.map((t) => (
                <Chip
                  key={t}
                  label={t}
                  color="primary"
                  variant={fields.summary === t ? "filled" : "outlined"}
                  onClick={() => set({ summary: t })}
                />
              ))}
            </Stack>
            <TextField
              label="Titel"
              value={fields.summary}
              onChange={(e) => set({ summary: e.target.value })}
              required
              autoFocus={state?.mode === "create"}
              slotProps={{ htmlInput: { maxLength: 200 } }}
            />
            <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
              <FormControlLabel
                control={<Switch checked={fields.isGig} onChange={(e) => set({ isGig: e.target.checked })} />}
                label="Auftritt"
              />
              <FormControlLabel
                control={<Switch checked={fields.allDay} onChange={(e) => set({ allDay: e.target.checked })} />}
                label="Ganztägig"
              />
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              {fields.allDay ? (
                <>
                  <DatePicker label="Von" value={fields.start} onChange={changeStart} sx={{ flex: 1 }} />
                  <DatePicker
                    label="Bis"
                    value={fields.end}
                    minDate={fields.start}
                    onChange={(v) => v?.isValid() && set({ end: v })}
                    sx={{ flex: 1 }}
                  />
                </>
              ) : (
                <>
                  <DateTimePicker label="Beginn" value={fields.start} onChange={changeStart} ampm={false} sx={{ flex: 1 }} />
                  <DateTimePicker
                    label="Ende"
                    value={fields.end}
                    minDateTime={fields.start}
                    onChange={(v) => v?.isValid() && set({ end: v })}
                    ampm={false}
                    sx={{ flex: 1 }}
                  />
                </>
              )}
            </Stack>
            <TextField
              select
              label="Status"
              value={fields.status}
              onChange={(e) => set({ status: e.target.value as EventStatus })}
            >
              {EVENT_STATUSES.map((s) => (
                <MenuItem key={s} value={s}>
                  {STATUS_LABEL[s]}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Ort"
              value={fields.location}
              onChange={(e) => set({ location: e.target.value })}
              slotProps={{ htmlInput: { maxLength: 300 } }}
            />
            <TextField
              label="Link"
              type="url"
              placeholder="https://"
              value={fields.url}
              onChange={(e) => set({ url: e.target.value })}
            />
            <TextField
              label="Beschreibung"
              value={fields.description}
              onChange={(e) => set({ description: e.target.value })}
              multiline
              minRows={3}
              slotProps={{ htmlInput: { maxLength: 5000 } }}
            />
            <Autocomplete
              multiple
              freeSolo
              options={knownCategories}
              value={fields.categories}
              onChange={(_, value) => set({ categories: value.map((v) => v.trim()).filter(Boolean) })}
              renderInput={(params) => (
                <TextField {...params} label="Kategorien" helperText="Optional, z. B. Studio, Festival – mit Enter bestätigen" />
              )}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Abbrechen</Button>
          <Button type="submit" variant="contained" loading={busy}>
            Speichern
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
