import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";

export default function SubscribeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setCopied(false);
    setConfirmRegenerate(false);
    api.icsUrl().then((r) => setUrl(r.url), (err) => setError(errorMessage(err)));
  }, [open]);

  async function copy() {
    if (!url) return;
    await navigator.clipboard.writeText(url);
    setCopied(true);
  }

  async function regenerate() {
    try {
      setUrl((await api.regenerateIcsUrl()).url);
      setConfirmRegenerate(false);
      setCopied(false);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const webcal = url?.replace(/^https?:/, "webcal:");

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Kalender abonnieren</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography variant="body2">
            Mit diesem persönlichen Link erscheinen alle Termine in deiner Kalender-App (Google, Apple, Outlook …).
            Die Termine werden etwa stündlich aktualisiert; zu- und absagen geht weiterhin nur hier.
          </Typography>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label="Dein Abo-Link"
            value={url ?? "…"}
            fullWidth
            slotProps={{
              input: {
                readOnly: true,
                endAdornment: (
                  <InputAdornment position="end">
                    <Tooltip title={copied ? "Kopiert!" : "Kopieren"}>
                      <IconButton onClick={copy} edge="end" aria-label="Link kopieren">
                        <ContentCopyIcon />
                      </IconButton>
                    </Tooltip>
                  </InputAdornment>
                ),
              },
            }}
            onFocus={(e) => e.target.select()}
          />
          <Typography variant="body2" component="div">
            <strong>Apple Kalender / iPhone:</strong> „In Kalender-App öffnen“ antippen.
            <br />
            <strong>Google Kalender:</strong> Weitere Kalender → „Per URL“ → Link einfügen.
            <br />
            <strong>Outlook:</strong> Kalender hinzufügen → „Aus dem Internet abonnieren“ → Link einfügen.
          </Typography>
          <Alert severity="warning">
            Der Link ist geheim – wer ihn kennt, kann die Termine lesen. Falls er in falsche Hände geraten ist, erzeuge
            einen neuen; der alte funktioniert dann nicht mehr.
          </Alert>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ flexWrap: "wrap", gap: 1 }}>
        {confirmRegenerate ? (
          <>
            <Typography variant="body2" sx={{ mr: "auto" }}>
              Alter Link wird ungültig. Sicher?
            </Typography>
            <Button onClick={() => setConfirmRegenerate(false)}>Nein</Button>
            <Button color="warning" onClick={regenerate}>
              Ja, neuen Link erzeugen
            </Button>
          </>
        ) : (
          <>
            <Button color="warning" onClick={() => setConfirmRegenerate(true)} sx={{ mr: "auto" }}>
              Neuen Link erzeugen
            </Button>
            {webcal && <Button href={webcal}>In Kalender-App öffnen</Button>}
            <Button variant="contained" onClick={onClose}>
              Schließen
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}
