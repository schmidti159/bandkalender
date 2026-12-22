import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Container from "@mui/material/Container";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableFooter from "@mui/material/TableFooter";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import dayjs, { type Dayjs } from "dayjs";
import { useEffect, useState } from "react";
import type { AttendanceStats, Me } from "../../shared/types";
import { api, errorMessage } from "../api";
import { eventUrl } from "../eventLink";

const percent = new Intl.NumberFormat("de-DE", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });

type Range = { from: Dayjs; to: Dayjs };

function yearRange(year: number): Range {
  const start = dayjs().year(year).startOf("year");
  return { from: start, to: start.endOf("year") };
}

/** Attendance at gigs per member over a chosen period (default: this year). Visible to all members. */
export default function StatsPage({ me }: { me: Me }) {
  const thisYear = dayjs().year();
  const [range, setRange] = useState<Range>(() => yearRange(thisYear));
  const [stats, setStats] = useState<AttendanceStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const from = range.from.format("YYYY-MM-DD");
  const to = range.to.format("YYYY-MM-DD");
  const valid = range.from.isValid() && range.to.isValid() && !range.to.isBefore(range.from, "day");

  useEffect(() => {
    if (!valid) return;
    let current = true;
    setLoading(true);
    setError(null);
    api.attendanceStats(from, to).then(
      (result) => current && setStats(result),
      (err) => current && setError(errorMessage(err)),
    ).finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [from, to, valid]);

  const presets = [
    { label: "Dieses Jahr", range: yearRange(thisYear) },
    { label: "Letztes Jahr", range: yearRange(thisYear - 1) },
  ];

  return (
    <Container maxWidth="md" sx={{ py: 3 }}>
      <Typography variant="h5" component="h1" sx={{ mb: 2 }}>
        Statistik: Anwesenheit bei Auftritten
      </Typography>

      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ mb: 1.5 }}>
        <DatePicker
          label="Von"
          value={range.from}
          onChange={(v) => v && setRange({ ...range, from: v })}
          sx={{ flex: 1 }}
        />
        <DatePicker
          label="Bis"
          value={range.to}
          minDate={range.from}
          onChange={(v) => v && setRange({ ...range, to: v })}
          sx={{ flex: 1 }}
        />
      </Stack>
      <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
        {presets.map((p) => {
          const active = p.range.from.isSame(range.from, "day") && p.range.to.isSame(range.to, "day");
          return (
            <Chip
              key={p.label}
              label={p.label}
              color="primary"
              variant={active ? "filled" : "outlined"}
              onClick={() => setRange(p.range)}
            />
          );
        })}
      </Stack>

      {!valid && <Alert severity="warning">Bitte einen gültigen Zeitraum wählen.</Alert>}
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {valid && !stats && loading && (
        <Box sx={{ display: "grid", placeItems: "center", py: 4 }}>
          <CircularProgress />
        </Box>
      )}

      {valid && stats && (
        <Box sx={{ opacity: loading ? 0.6 : 1 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {stats.gigs === 0
              ? "Keine Auftritte im gewählten Zeitraum."
              : `${stats.gigs} ${stats.gigs === 1 ? "Auftritt" : "Auftritte"}, davon ${stats.recordedGigs} mit erfasster Anwesenheit.`}{" "}
            Anteil = eigene Anwesenheiten / alle Anwesenheiten im Zeitraum.
          </Typography>

          {stats.unrecorded.length > 0 && (
            <Alert severity="info" sx={{ mb: 2 }}>
              <Typography variant="body2" gutterBottom>
                Bei {stats.unrecorded.length === 1 ? "einem Auftritt" : `${stats.unrecorded.length} Auftritten`} fehlt
                noch die Anwesenheit{me.isAdmin ? "" : " (Admins können sie erfassen)"}:
              </Typography>
              <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                {stats.unrecorded.map((g) => {
                  const label = `${dayjs(g.start).format("dd., D. MMM YYYY")}: ${g.summary}`;
                  return (
                    <li key={g.id}>
                      <Typography variant="body2">
                        {me.isAdmin ? <Link href={eventUrl(g)}>{label}</Link> : label}
                      </Typography>
                    </li>
                  );
                })}
              </Box>
            </Alert>
          )}

          <Paper variant="outlined" sx={{ overflowX: "auto" }}>
            <Table size="small" aria-label="Anwesenheit pro Mitglied">
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell align="right">Anwesenheiten</TableCell>
                  <TableCell align="right" sx={{ width: "40%" }}>
                    Anteil
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {stats.members.map((m) => (
                  <TableRow key={m.userId}>
                    <TableCell>
                      {m.displayName}
                      {m.former && (
                        <Typography component="span" variant="body2" color="text.secondary">
                          {" "}
                          (ehemalig)
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell align="right">{m.count}</TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "flex-end" }}>
                        <LinearProgress
                          variant="determinate"
                          value={m.share * 100}
                          sx={{ flex: 1, maxWidth: 160, height: 6, borderRadius: 3 }}
                          aria-hidden
                        />
                        <Box component="span" sx={{ minWidth: 52 }}>
                          {percent.format(m.share)}
                        </Box>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell>Summe</TableCell>
                  <TableCell align="right">{stats.totalAttendances}</TableCell>
                  <TableCell align="right">{stats.totalAttendances > 0 ? percent.format(1) : "–"}</TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </Paper>
        </Box>
      )}
    </Container>
  );
}
