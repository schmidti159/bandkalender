import CancelIcon from "@mui/icons-material/Cancel";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import HelpIcon from "@mui/icons-material/Help";
import GroupsIcon from "@mui/icons-material/Groups";
import LinkIcon from "@mui/icons-material/Link";
import MicExternalOnIcon from "@mui/icons-material/MicExternalOn";
import PlaceIcon from "@mui/icons-material/Place";
import ScheduleIcon from "@mui/icons-material/Schedule";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "./AppDialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import { useTheme } from "@mui/material/styles";
import { useEffect, useState } from "react";
import type { CalendarEvent, Me, Member, RsvpStatus } from "../../shared/types";
import { api, errorMessage } from "../api";
import { eventUrl } from "../eventLink";
import { RSVP_COLOR, RSVP_GROUP_LABEL, RSVP_LABEL, STATUS_LABEL, canRecordAttendance, formatEventRange } from "../format";
import AttendanceDialog from "./AttendanceDialog";
import ConfirmDialog from "./ConfirmDialog";

const RSVP_ICON = { yes: CheckCircleIcon, no: CancelIcon, maybe: HelpIcon };
const RSVP_ORDER: RsvpStatus[] = ["yes", "maybe", "no"];

interface Props {
  event: CalendarEvent | null;
  me: Me;
  members: Member[];
  onClose: () => void;
  onEdit: (event: CalendarEvent) => void;
  onDuplicate: (event: CalendarEvent) => void;
  onChanged: (event: CalendarEvent) => void;
  onDeleted: (id: string) => void;
}

export default function EventDetailsDialog({
  event,
  me,
  members,
  onClose,
  onEdit,
  onDuplicate,
  onChanged,
  onDeleted,
}: Props) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [attendanceOpen, setAttendanceOpen] = useState(false);

  const mine = event?.rsvps.find((r) => r.userId === me.id);
  useEffect(() => {
    setComment(mine?.comment ?? "");
    setError(null);
  }, [event?.id, mine?.comment]);

  if (!event) return null;

  const memberName = (id: string | null) => members.find((m) => m.id === id)?.displayName ?? "Unbekannt";

  async function answer(status: RsvpStatus) {
    if (!event) return;
    setBusy(true);
    setError(null);
    try {
      onChanged(await api.rsvp(event.id, status, comment.trim() || null));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!event) return;
    try {
      await api.deleteEvent(event.id);
      setConfirmDelete(false);
      onDeleted(event.id);
    } catch (err) {
      setConfirmDelete(false);
      setError(errorMessage(err));
    }
  }

  // Answers of former (deactivated) members are no longer shown.
  const memberIds = new Set(members.map((m) => m.id));
  const rsvps = event.rsvps.filter((r) => memberIds.has(r.userId));
  const answered = new Set(rsvps.map((r) => r.userId));
  const pending = members.filter((m) => !answered.has(m.id));
  const commentChanged = mine !== undefined && (mine.comment ?? "") !== comment.trim();

  return (
    <>
      <Dialog
        open
        onClose={onClose}
        fullWidth
        maxWidth="sm"
        fullScreen={fullScreen}
        historyUrl={eventUrl(event)}
      >
        <DialogTitle sx={{ pr: 2 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
            <Box
              component="span"
              sx={{ textDecoration: event.status === "CANCELLED" ? "line-through" : undefined }}
            >
              {event.summary}
            </Box>
            {event.isGig && (
              <Chip size="small" icon={<MicExternalOnIcon />} label="Auftritt" color="secondary" variant="outlined" />
            )}
            {event.status !== "CONFIRMED" && (
              <Chip
                size="small"
                label={STATUS_LABEL[event.status]}
                color={event.status === "CANCELLED" ? "error" : "warning"}
              />
            )}
          </Stack>
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            {error && <Alert severity="error">{error}</Alert>}
            <Stack spacing={1}>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <ScheduleIcon fontSize="small" color="action" />
                <Typography>{formatEventRange(event)}</Typography>
              </Stack>
              {event.location && (
                <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                  <PlaceIcon fontSize="small" color="action" />
                  <Typography>{event.location}</Typography>
                </Stack>
              )}
              {event.url && (
                <Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}>
                  <LinkIcon fontSize="small" color="action" />
                  <Link href={event.url} target="_blank" rel="noopener noreferrer" noWrap>
                    {event.url}
                  </Link>
                </Stack>
              )}
              {event.description && (
                <Typography sx={{ whiteSpace: "pre-wrap", pt: 1 }}>{event.description}</Typography>
              )}
              {event.categories.length > 0 && (
                <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap" }}>
                  {event.categories.map((c) => (
                    <Chip key={c} label={c} size="small" variant="outlined" />
                  ))}
                </Stack>
              )}
            </Stack>

            {canRecordAttendance(event) && (
              <>
                <Divider />
                <Box>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 0.5 }}>
                    <GroupsIcon fontSize="small" color="action" />
                    <Typography variant="subtitle2" sx={{ flexGrow: 1 }}>
                      Anwesenheit{event.attendance ? ` (${event.attendance.length})` : ""}
                    </Typography>
                    {me.isAdmin && (
                      <Button size="small" onClick={() => setAttendanceOpen(true)}>
                        {event.attendance ? "Ändern" : "Anwesenheit erfassen"}
                      </Button>
                    )}
                  </Stack>
                  <Typography variant="body2" color={event.attendance ? undefined : "text.secondary"} sx={{ pl: 3.5 }}>
                    {event.attendance === null
                      ? "Noch nicht erfasst."
                      : event.attendance.length === 0
                        ? "Niemand."
                        : event.attendance.map((a) => (a.former ? `${a.displayName} (ehemalig)` : a.displayName)).join(", ")}
                  </Typography>
                </Box>
              </>
            )}

            <Divider />

            <Box>
              <Typography variant="subtitle2" gutterBottom>
                Deine Antwort
              </Typography>
              <ToggleButtonGroup
                exclusive
                fullWidth
                value={mine?.status ?? null}
                onChange={(_, value: RsvpStatus | null) => value && answer(value)}
                disabled={busy}
              >
                {RSVP_ORDER.map((s) => {
                  const Icon = RSVP_ICON[s];
                  return (
                    <ToggleButton key={s} value={s} color={RSVP_COLOR[s]}>
                      <Icon fontSize="small" sx={{ mr: 0.75 }} />
                      {RSVP_LABEL[s]}
                    </ToggleButton>
                  );
                })}
              </ToggleButtonGroup>
              {!mine && (
                <Typography variant="body2" color="warning.main" sx={{ mt: 1 }}>
                  Du hast noch nicht geantwortet.
                </Typography>
              )}
              <Stack direction="row" spacing={1} sx={{ mt: 1.5, alignItems: "flex-start" }}>
                <TextField
                  size="small"
                  fullWidth
                  label="Kommentar (optional)"
                  placeholder="z. B. komme 30 Min. später"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  slotProps={{ htmlInput: { maxLength: 300 } }}
                />
                {commentChanged && mine && (
                  <Button onClick={() => answer(mine.status)} disabled={busy}>
                    Speichern
                  </Button>
                )}
              </Stack>
            </Box>

            <Divider />

            <Box>
              <Typography variant="subtitle2" gutterBottom>
                Rückmeldungen
              </Typography>
              <Stack spacing={1.5}>
                {RSVP_ORDER.map((s) => {
                  const list = rsvps.filter((r) => r.status === s);
                  const Icon = RSVP_ICON[s];
                  return (
                    <Box key={s}>
                      <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 0.5 }}>
                        <Icon fontSize="small" color={RSVP_COLOR[s]} />
                        <Typography variant="body2" sx={{ fontWeight: 500 }}>
                          {RSVP_GROUP_LABEL[s]} ({list.length})
                        </Typography>
                      </Stack>
                      <Box sx={{ pl: 3.5 }}>
                        {list.length === 0 && (
                          <Typography variant="body2" color="text.secondary">
                            –
                          </Typography>
                        )}
                        {list.map((r) => (
                          <Typography key={r.userId} variant="body2">
                            {memberName(r.userId)}
                            {r.comment && (
                              <Typography component="span" variant="body2" color="text.secondary">
                                {" "}
                                – {r.comment}
                              </Typography>
                            )}
                          </Typography>
                        ))}
                      </Box>
                    </Box>
                  );
                })}
                <Box>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 0.5 }}>
                    <HelpIcon fontSize="small" color="disabled" />
                    <Typography variant="body2" sx={{ fontWeight: 500 }}>
                      Keine Antwort ({pending.length})
                    </Typography>
                  </Stack>
                  <Typography variant="body2" color="text.secondary" sx={{ pl: 3.5 }}>
                    {pending.length ? pending.map((m) => m.displayName).join(", ") : "–"}
                  </Typography>
                </Box>
              </Stack>
            </Box>

            <Typography variant="caption" color="text.secondary">
              Erstellt von {memberName(event.createdBy)}
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button color="error" onClick={() => setConfirmDelete(true)} sx={{ mr: "auto" }}>
            Löschen
          </Button>
          <Button onClick={() => onDuplicate(event)}>Duplizieren</Button>
          <Button onClick={() => onEdit(event)}>Bearbeiten</Button>
          <Button variant="contained" onClick={onClose}>
            Schließen
          </Button>
        </DialogActions>
      </Dialog>
      <ConfirmDialog
        open={confirmDelete}
        title="Termin löschen?"
        text={`„${event.summary}“ und alle Rückmeldungen dazu werden endgültig gelöscht.`}
        confirmLabel="Löschen"
        onClose={() => setConfirmDelete(false)}
        onConfirm={remove}
      />
      <AttendanceDialog
        event={attendanceOpen ? event : null}
        members={members}
        onClose={() => setAttendanceOpen(false)}
        onSaved={(updated) => {
          setAttendanceOpen(false);
          onChanged(updated);
        }}
      />
    </>
  );
}
