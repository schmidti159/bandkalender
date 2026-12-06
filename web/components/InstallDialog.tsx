import Button from "@mui/material/Button";
import Dialog from "./AppDialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { type InstallPlatform, installPlatform } from "../install";

/** Where the browser's own install command is, for browsers without an install prompt the app can show. */
const STEPS: Record<InstallPlatform, ReactNode> = {
  ios: (
    <>
      In Safari unten (iPad: oben) auf <strong>Teilen</strong> tippen, dann <strong>„Zum Home-Bildschirm“</strong>.
    </>
  ),
  android: (
    <>
      Im Browser-Menü <strong>⋮</strong> auf <strong>„App installieren“</strong> bzw.{" "}
      <strong>„Zum Startbildschirm hinzufügen“</strong> tippen.
    </>
  ),
  "mac-safari": (
    <>
      In Safari im Menü <strong>Ablage</strong> auf <strong>„Zum Dock hinzufügen“</strong> klicken.
    </>
  ),
  firefox: (
    <>
      Firefox kann Web-Apps am Computer nicht installieren. In Chrome, Edge oder Safari geht es; am Handy im
      Browser-Menü über <strong>„Zum Startbildschirm hinzufügen“</strong>.
    </>
  ),
  other: (
    <>
      In der Adressleiste auf das <strong>Installieren-Symbol</strong> klicken oder im Browser-Menü{" "}
      <strong>„App installieren“</strong> bzw. <strong>„Seite als App installieren“</strong> wählen.
    </>
  ),
};

export default function InstallDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Als App installieren</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Typography variant="body2">
            Dann startet der Kalender wie eine App vom Home-Bildschirm, aus dem Dock oder dem Startmenü, in einem eigenen
            Fenster.
          </Typography>
          <Typography variant="body2">{STEPS[installPlatform()]}</Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button variant="contained" onClick={onClose}>
          OK
        </Button>
      </DialogActions>
    </Dialog>
  );
}
