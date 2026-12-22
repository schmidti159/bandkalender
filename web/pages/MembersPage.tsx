import AdminPanelSettingsIcon from "@mui/icons-material/AdminPanelSettings";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import PersonOffIcon from "@mui/icons-material/PersonOff";
import RestoreIcon from "@mui/icons-material/Restore";
import LockResetIcon from "@mui/icons-material/LockReset";
import PersonAddIcon from "@mui/icons-material/PersonAdd";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Container from "@mui/material/Container";
import Dialog from "../components/AppDialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { MIN_PASSWORD_LENGTH, type AdminUser, type Me } from "../../shared/types";
import { api, errorMessage } from "../api";
import ConfirmDialog from "../components/ConfirmDialog";

/** Readable random password without ambiguous characters (0/O, 1/l/I). */
function generatePassword(length = 14): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint32Array(length));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

type DialogState =
  | { kind: "create" }
  | { kind: "edit"; user: AdminUser }
  | { kind: "reset"; user: AdminUser }
  | { kind: "delete"; user: AdminUser }
  | { kind: "deactivate"; user: AdminUser };

export default function MembersPage({ me }: { me: Me }) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);

  const reload = useCallback(async () => {
    try {
      setUsers(await api.adminUsers());
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);
  useEffect(() => void reload(), [reload]);

  async function setActive(user: AdminUser, active: boolean) {
    try {
      await api.setUserActive(user.id, active);
      setNotice(active ? `${user.displayName} ist wieder aktiv.` : `${user.displayName} ist jetzt ehemaliges Mitglied.`);
      await reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDialog(null);
    }
  }

  const active = users.filter((u) => u.active);
  const former = users.filter((u) => !u.active);

  async function remove(user: AdminUser) {
    try {
      await api.adminDeleteUser(user.id);
      setNotice(`${user.displayName} wurde gelöscht.`);
      await reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDialog(null);
    }
  }

  return (
    <Container maxWidth="md" sx={{ py: 3 }}>
      <Stack direction="row" sx={{ alignItems: "center", mb: 2 }}>
        <Typography variant="h5" component="h1" sx={{ flexGrow: 1 }}>
          Mitglieder
        </Typography>
        <Button variant="contained" startIcon={<PersonAddIcon />} onClick={() => setDialog({ kind: "create" })}>
          Hinzufügen
        </Button>
      </Stack>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      {notice && (
        <Alert severity="success" sx={{ mb: 2, "& .MuiAlert-message": { whiteSpace: "pre-wrap" } }} onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}
      <Paper variant="outlined" sx={{ overflowX: "auto" }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Name</TableCell>
              <TableCell>Benutzername</TableCell>
              <TableCell>Status</TableCell>
              <TableCell align="right">Aktionen</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {active.map((u) => (
              <TableRow key={u.id}>
                <TableCell>{u.displayName}</TableCell>
                <TableCell>{u.username}</TableCell>
                <TableCell>
                  <Stack direction="row" spacing={0.5}>
                    {u.isAdmin && <Chip size="small" icon={<AdminPanelSettingsIcon />} label="Admin" color="primary" />}
                    {u.mustChangePassword && <Chip size="small" label="Startpasswort" variant="outlined" />}
                  </Stack>
                </TableCell>
                <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                  <Tooltip title="Bearbeiten">
                    <IconButton size="small" aria-label={`${u.displayName} bearbeiten`} onClick={() => setDialog({ kind: "edit", user: u })}>
                      <EditIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Passwort zurücksetzen">
                    <IconButton
                      size="small"
                      aria-label={`Passwort von ${u.displayName} zurücksetzen`}
                      onClick={() => setDialog({ kind: "reset", user: u })}
                    >
                      <LockResetIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title={u.id === me.id ? "Du kannst dich nicht selbst deaktivieren" : "Deaktivieren (ehemaliges Mitglied)"}>
                    <span>
                      <IconButton
                        size="small"
                        disabled={u.id === me.id}
                        aria-label={`${u.displayName} deaktivieren`}
                        onClick={() => setDialog({ kind: "deactivate", user: u })}
                      >
                        <PersonOffIcon fontSize="small" />
                      </IconButton>
                    </span>
                  </Tooltip>
                  <Tooltip title={u.id === me.id ? "Du kannst dich nicht selbst löschen" : "Löschen"}>
                    <span>
                      <IconButton
                        size="small"
                        color="error"
                        disabled={u.id === me.id}
                        aria-label={`${u.displayName} löschen`}
                        onClick={() => setDialog({ kind: "delete", user: u })}
                      >
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </span>
                  </Tooltip>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Paper>
      {former.length > 0 && (
        <>
          <Typography variant="h6" component="h2" sx={{ mt: 3, mb: 1 }}>
            Ehemalige
          </Typography>
          <Paper variant="outlined" sx={{ overflowX: "auto" }}>
            <Table size="small" aria-label="Ehemalige Mitglieder">
              <TableBody>
                {former.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell sx={{ color: "text.secondary" }}>{u.displayName}</TableCell>
                    <TableCell sx={{ color: "text.secondary" }}>{u.username}</TableCell>
                    <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                      <Tooltip title="Reaktivieren">
                        <IconButton size="small" aria-label={`${u.displayName} reaktivieren`} onClick={() => setActive(u, true)}>
                          <RestoreIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Löschen">
                        <IconButton
                          size="small"
                          color="error"
                          aria-label={`${u.displayName} löschen`}
                          onClick={() => setDialog({ kind: "delete", user: u })}
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Paper>
        </>
      )}
      <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
        Wer die Band verlässt, wird am besten deaktiviert statt gelöscht: Das Konto ist dann gesperrt, die Anwesenheiten
        bleiben aber in der Statistik.
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        Neue Mitglieder und zurückgesetzte Passwörter bekommen ein Startpasswort, das beim ersten Anmelden geändert werden
        muss. Gib es dem Mitglied persönlich weiter.
      </Typography>

      {dialog?.kind === "create" && (
        <UserDialog
          title="Mitglied hinzufügen"
          withPassword
          onClose={() => setDialog(null)}
          onSubmit={async ({ username, displayName, password, isAdmin }) => {
            const user = await api.adminCreateUser({ username, displayName, password, isAdmin });
            setNotice(`${user.displayName} wurde angelegt.\nBenutzername: ${user.username}\nStartpasswort: ${password}`);
            setDialog(null);
            await reload();
          }}
        />
      )}
      {dialog?.kind === "edit" && (
        <UserDialog
          title="Mitglied bearbeiten"
          user={dialog.user}
          isSelf={dialog.user.id === me.id}
          onClose={() => setDialog(null)}
          onSubmit={async ({ displayName, isAdmin }) => {
            await api.adminUpdateUser(dialog.user.id, { displayName, isAdmin });
            setDialog(null);
            await reload();
          }}
        />
      )}
      {dialog?.kind === "reset" && (
        <ResetPasswordDialog
          user={dialog.user}
          onClose={() => setDialog(null)}
          onSubmit={async (password) => {
            await api.adminResetPassword(dialog.user.id, password);
            setNotice(`Neues Startpasswort für ${dialog.user.displayName}: ${password}`);
            setDialog(null);
            await reload();
          }}
        />
      )}
      <ConfirmDialog
        open={dialog?.kind === "delete"}
        title="Mitglied löschen?"
        text={
          dialog?.kind === "delete"
            ? `${dialog.user.displayName} wird mit allen Rückmeldungen und Anwesenheiten gelöscht und fällt damit aus der Statistik. Termine, die das Mitglied angelegt hat, bleiben erhalten. Um nur den Zugang zu sperren, deaktiviere das Mitglied stattdessen.`
            : ""
        }
        confirmLabel="Löschen"
        onClose={() => setDialog(null)}
        onConfirm={() => (dialog?.kind === "delete" ? remove(dialog.user) : undefined)}
      />
      <ConfirmDialog
        open={dialog?.kind === "deactivate"}
        title="Mitglied deaktivieren?"
        text={
          dialog?.kind === "deactivate"
            ? `${dialog.user.displayName} wird abgemeldet, kann sich nicht mehr anmelden und erscheint nicht mehr bei Rückmeldungen. Bisherige Anwesenheiten bleiben in der Statistik. Du kannst das Mitglied jederzeit reaktivieren.`
            : ""
        }
        confirmLabel="Deaktivieren"
        onClose={() => setDialog(null)}
        onConfirm={() => (dialog?.kind === "deactivate" ? setActive(dialog.user, false) : undefined)}
      />
    </Container>
  );
}

interface UserFields {
  username: string;
  displayName: string;
  password: string;
  isAdmin: boolean;
}

function UserDialog(props: {
  title: string;
  user?: AdminUser;
  isSelf?: boolean;
  withPassword?: boolean;
  onClose: () => void;
  onSubmit: (fields: UserFields) => Promise<void>;
}) {
  const { title, user, isSelf, withPassword, onClose, onSubmit } = props;
  const [fields, setFields] = useState<UserFields>({
    username: user?.username ?? "",
    displayName: user?.displayName ?? "",
    password: withPassword ? generatePassword() : "",
    isAdmin: user?.isAdmin ?? false,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<UserFields>) => setFields({ ...fields, ...patch });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ ...fields, displayName: fields.displayName.trim() || fields.username.trim() });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <form onSubmit={submit}>
        <DialogTitle>{title}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {error && <Alert severity="error">{error}</Alert>}
            <TextField
              label="Benutzername"
              value={fields.username}
              onChange={(e) => set({ username: e.target.value })}
              disabled={!!user}
              required
              autoFocus={!user}
              autoCapitalize="none"
              helperText={user ? undefined : "Zum Anmelden, z. B. anna"}
            />
            <TextField
              label="Anzeigename"
              value={fields.displayName}
              onChange={(e) => set({ displayName: e.target.value })}
              helperText="z. B. Anna (Bass)"
              autoFocus={!!user}
            />
            {withPassword && <PasswordField value={fields.password} onChange={(password) => set({ password })} />}
            <FormControlLabel
              control={
                <Checkbox
                  checked={fields.isAdmin}
                  disabled={isSelf}
                  onChange={(e) => set({ isAdmin: e.target.checked })}
                />
              }
              label="Admin (darf Mitglieder verwalten)"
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

function ResetPasswordDialog(props: { user: AdminUser; onClose: () => void; onSubmit: (password: string) => Promise<void> }) {
  const [password, setPassword] = useState(generatePassword);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await props.onSubmit(password);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={props.onClose} fullWidth maxWidth="xs">
      <form onSubmit={submit}>
        <DialogTitle>Passwort zurücksetzen</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography variant="body2">
              {props.user.displayName} wird auf allen Geräten abgemeldet und muss beim nächsten Anmelden ein eigenes
              Passwort festlegen.
            </Typography>
            {error && <Alert severity="error">{error}</Alert>}
            <PasswordField value={password} onChange={setPassword} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={props.onClose}>Abbrechen</Button>
          <Button type="submit" variant="contained" loading={busy}>
            Zurücksetzen
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function PasswordField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
      <TextField
        label="Startpasswort"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
        fullWidth
        autoComplete="off"
        helperText={`Mindestens ${MIN_PASSWORD_LENGTH} Zeichen`}
        slotProps={{ htmlInput: { minLength: MIN_PASSWORD_LENGTH, spellCheck: false } }}
      />
      <Button onClick={() => onChange(generatePassword())} sx={{ mt: 1 }}>
        Neu
      </Button>
    </Stack>
  );
}
