import EventNoteIcon from "@mui/icons-material/EventNote";
import Alert from "@mui/material/Alert";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { type FormEvent, useState } from "react";
import type { Me } from "../../shared/types";
import { api, errorMessage } from "../api";
import ThemeToggle from "../components/ThemeToggle";
import PasswordField from "../components/PasswordField";

export default function LoginPage({ appName, onLogin }: { appName: string; onLogin: (me: Me) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onLogin(await api.login(username, password));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center", p: 2, bgcolor: "background.default" }}>
      <Box sx={{ position: "fixed", top: 8, right: 8 }}>
        <ThemeToggle color="default" />
      </Box>
      <Paper elevation={3} sx={{ p: 4, width: "100%", maxWidth: 380 }}>
        <Box component="form" onSubmit={submit} sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1, mb: 1 }}>
            <Avatar sx={{ bgcolor: "primary.main", width: 56, height: 56 }}>
              <EventNoteIcon fontSize="large" />
            </Avatar>
            <Typography variant="h5" component="h1">
              {appName}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Bitte melde dich an.
            </Typography>
          </Box>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label="Benutzername"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            autoFocus
            required
          />
          <PasswordField
            label="Passwort"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
          <Button type="submit" variant="contained" size="large" loading={busy}>
            Anmelden
          </Button>
        </Box>
      </Paper>
    </Box>
  );
}
