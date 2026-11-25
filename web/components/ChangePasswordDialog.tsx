import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { type FormEvent, useEffect, useState } from "react";
import { MIN_PASSWORD_LENGTH, type Me } from "../../shared/types";
import { api, errorMessage } from "../api";

interface Props {
  open: boolean;
  /** Forced change after an admin set the password: cannot be dismissed. */
  forced: boolean;
  onClose: () => void;
  onChanged: (me: Me) => void;
  onLogout: () => void;
}

export default function ChangePasswordDialog({ open, forced, onClose, onChanged, onLogout }: Props) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (open) {
      setCurrent("");
      setNext("");
      setRepeat("");
      setError(null);
      setDone(false);
    }
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (next.length < MIN_PASSWORD_LENGTH) {
      setError(`Das neue Passwort muss mindestens ${MIN_PASSWORD_LENGTH} Zeichen lang sein.`);
      return;
    }
    if (next !== repeat) {
      setError("Die beiden neuen Passwörter stimmen nicht überein.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const me = await api.changePassword(current, next);
      setDone(true);
      onChanged(me);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open && !done} onClose={forced ? undefined : onClose} fullWidth maxWidth="xs">
      <form onSubmit={submit}>
        <DialogTitle>{forced ? "Neues Passwort festlegen" : "Passwort ändern"}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {forced && (
              <Alert severity="info">
                Dein Passwort wurde von einem Admin vergeben. Bitte lege jetzt ein eigenes Passwort fest.
              </Alert>
            )}
            {error && <Alert severity="error">{error}</Alert>}
            <TextField
              label={forced ? "Bisheriges Passwort" : "Aktuelles Passwort"}
              type="password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              autoComplete="current-password"
              required
              autoFocus
            />
            <TextField
              label="Neues Passwort"
              type="password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              autoComplete="new-password"
              helperText={`Mindestens ${MIN_PASSWORD_LENGTH} Zeichen`}
              required
            />
            <TextField
              label="Neues Passwort wiederholen"
              type="password"
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
              autoComplete="new-password"
              required
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          {forced ? <Button onClick={onLogout}>Abmelden</Button> : <Button onClick={onClose}>Abbrechen</Button>}
          <Button type="submit" variant="contained" loading={busy}>
            Speichern
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
