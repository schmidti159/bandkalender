import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormGroup from "@mui/material/FormGroup";
import Stack from "@mui/material/Stack";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CalendarEvent, Member } from "../../shared/types";
import { api, errorMessage } from "../api";
import Dialog from "./AppDialog";

interface Props {
  /** The gig; null keeps the dialog closed. */
  event: CalendarEvent | null;
  /** Active members. */
  members: Member[];
  onClose: () => void;
  onSaved: (event: CalendarEvent) => void;
}

/**
 * Admins tick who was at a gig. Preselected are the recorded attendees, or everyone who said yes while nobody is
 * recorded (not recorded yet, or recorded as "nobody", e.g. saved before the answers came in).
 */
function preselection(event: CalendarEvent): string[] {
  if (event.attendance && event.attendance.length > 0) return event.attendance.map((a) => a.userId);
  return event.rsvps.filter((r) => r.status === "yes").map((r) => r.userId);
}

export default function AttendanceDialog({ event, members, onClose, onSaved }: Props) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Active members, plus former members who are already recorded as present.
  const options = useMemo(() => {
    if (!event) return [];
    const active = members.map((m) => ({ id: m.id, name: m.displayName, former: false }));
    const former = (event.attendance ?? [])
      .filter((a) => a.former)
      .map((a) => ({ id: a.userId, name: a.displayName, former: true }));
    return [...active, ...former];
  }, [event, members]);

  // Preselect only when the dialog opens: live updates (a new event object every few seconds when someone changes
  // something) must not undo the ticks made so far.
  const latest = useRef(event);
  latest.current = event;
  const openId = event?.id ?? null;
  useEffect(() => {
    if (!latest.current) return;
    setSelected(new Set(preselection(latest.current)));
    setError(null);
  }, [openId]);

  if (!event) return null;

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  async function save() {
    if (!event) return;
    setBusy(true);
    setError(null);
    try {
      // Only ids that are offered here: a yes from a former member is not ticked silently.
      const ids = options.filter((o) => selected.has(o.id)).map((o) => o.id);
      onSaved(await api.setAttendance(event.id, ids));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Anwesenheit erfassen</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5}>
          {error && <Alert severity="error">{error}</Alert>}
          <DialogContentText>
            Wer war bei „{event.summary}“ dabei?
            {!event.attendance?.length && " Vorausgewählt sind alle Zusagen."}
          </DialogContentText>
          <FormGroup>
            {options.map((o) => (
              <FormControlLabel
                key={o.id}
                control={<Checkbox checked={selected.has(o.id)} onChange={() => toggle(o.id)} />}
                label={o.former ? `${o.name} (ehemalig)` : o.name}
              />
            ))}
          </FormGroup>
          <Stack direction="row" spacing={1}>
            <Button size="small" onClick={() => setSelected(new Set(options.map((o) => o.id)))}>
              Alle
            </Button>
            <Button size="small" onClick={() => setSelected(new Set())}>
              Keine
            </Button>
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Abbrechen</Button>
        <Button variant="contained" onClick={save} loading={busy}>
          Speichern ({options.filter((o) => selected.has(o.id)).length})
        </Button>
      </DialogActions>
    </Dialog>
  );
}
