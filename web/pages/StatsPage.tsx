import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Container from "@mui/material/Container";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableFooter from "@mui/material/TableFooter";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { alpha, type SxProps, type Theme } from "@mui/material/styles";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import dayjs, { type Dayjs } from "dayjs";
import { useEffect, useState } from "react";
import type { AttendanceStats, AttendanceStatsGig, Me } from "../../shared/types";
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
    <Container maxWidth="lg" sx={{ py: 3 }}>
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

      {valid && stats && <StatsTable stats={stats} me={me} loading={loading} />}
    </Container>
  );
}

/** The name column stays in view while the gig columns scroll sideways. */
const stickyName: SxProps<Theme> = {
  position: "sticky",
  left: 0,
  zIndex: 1,
  bgcolor: "background.paper",
  whiteSpace: "nowrap",
};

const gigLabel = (g: AttendanceStatsGig) => `${dayjs(g.start).format("dd., D. MMM YYYY")}: ${g.summary}`;

/** Members × gigs: a green check where the member was there, a red cross where not, "–" while not recorded. */
function StatsTable({ stats, me, loading }: { stats: AttendanceStats; me: Me; loading: boolean }) {
  const unrecorded = stats.gigs.filter((g) => g.attendees === null);
  const present = new Map(stats.gigs.map((g) => [g.id, new Set(g.attendees ?? [])]));

  return (
    <Box sx={{ opacity: loading ? 0.6 : 1 }}>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {stats.gigs.length === 0
          ? "Keine Auftritte im gewählten Zeitraum."
          : `${stats.gigs.length} ${stats.gigs.length === 1 ? "Auftritt" : "Auftritte"}, davon ${stats.recordedGigs} mit erfasster Anwesenheit.`}{" "}
        Anteil = eigene Anwesenheiten / Auftritte mit erfasster Anwesenheit.
      </Typography>

      {unrecorded.length > 0 && (
        <Alert severity="info" sx={{ mb: 2 }}>
          <Typography variant="body2" gutterBottom>
            Bei {unrecorded.length === 1 ? "einem Auftritt" : `${unrecorded.length} Auftritten`} fehlt noch die
            Anwesenheit{me.isAdmin ? "" : " (Admins können sie erfassen)"}:
          </Typography>
          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
            {unrecorded.map((g) => (
              <li key={g.id}>
                <Typography variant="body2">
                  {me.isAdmin ? <Link href={eventUrl(g)}>{gigLabel(g)}</Link> : gigLabel(g)}
                </Typography>
              </li>
            ))}
          </Box>
        </Alert>
      )}

      <Paper variant="outlined" sx={{ overflowX: "auto" }}>
        <Table size="small" aria-label="Anwesenheit pro Mitglied">
          <TableHead>
            <TableRow>
              <TableCell sx={stickyName}>Name</TableCell>
              {stats.gigs.map((g) => (
                <GigHeader key={g.id} gig={g} link={me.isAdmin} />
              ))}
              <TableCell align="right">Summe</TableCell>
              <TableCell align="right">Anteil</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {stats.members.map((m) => (
              <TableRow key={m.userId}>
                <TableCell sx={stickyName}>
                  {m.displayName}
                  {m.former && (
                    <Typography component="span" variant="body2" color="text.secondary">
                      {" "}
                      (ehemalig)
                    </Typography>
                  )}
                </TableCell>
                {stats.gigs.map((g) => (
                  <AttendanceCell
                    key={g.id}
                    state={g.attendees === null ? "unknown" : present.get(g.id)!.has(m.userId) ? "present" : "absent"}
                  />
                ))}
                <TableCell align="right" sx={{ fontWeight: 500 }}>
                  {m.count}
                </TableCell>
                <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                  {percent.format(m.share)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell sx={stickyName}>Summe</TableCell>
              {stats.gigs.map((g) => (
                <TableCell key={g.id} align="center">
                  {g.attendees?.length ?? "–"}
                </TableCell>
              ))}
              <TableCell align="right">{stats.totalAttendances}</TableCell>
              <TableCell />
            </TableRow>
          </TableFooter>
        </Table>
      </Paper>
    </Box>
  );
}

/** Gig column header: date and (shortened) title; the full title as tooltip, linked to the gig for admins. */
function GigHeader({ gig, link }: { gig: AttendanceStatsGig; link: boolean }) {
  const content = (
    <>
      <Box component="span" sx={{ display: "block", fontWeight: 500 }}>
        {dayjs(gig.start).format("D.M.")}
      </Box>
      <Box
        component="span"
        sx={{ display: "block", maxWidth: 96, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
      >
        {gig.summary}
      </Box>
    </>
  );
  return (
    <Tooltip title={gig.attendees === null ? `${gigLabel(gig)} (noch nicht erfasst)` : gigLabel(gig)}>
      <TableCell align="center" sx={{ fontSize: "0.75rem", lineHeight: 1.3, px: 1 }}>
        {link ? (
          <Link href={eventUrl(gig)} color="inherit" underline="hover">
            {content}
          </Link>
        ) : (
          content
        )}
      </TableCell>
    </Tooltip>
  );
}

const CELL_LABEL = { present: "anwesend", absent: "nicht anwesend", unknown: "nicht erfasst" } as const;

function AttendanceCell({ state }: { state: keyof typeof CELL_LABEL }) {
  return (
    <TableCell
      align="center"
      aria-label={CELL_LABEL[state]}
      sx={(theme) => ({
        px: 1,
        color: "text.secondary",
        bgcolor:
          state === "present"
            ? alpha(theme.palette.success.main, 0.18)
            : state === "absent"
              ? alpha(theme.palette.error.main, 0.14)
              : undefined,
        // Thin gaps between the colored cells.
        borderLeft: `2px solid ${theme.palette.background.paper}`,
      })}
    >
      {state === "present" ? (
        <CheckIcon fontSize="small" color="success" sx={{ verticalAlign: "middle" }} />
      ) : state === "absent" ? (
        <CloseIcon fontSize="small" color="error" sx={{ verticalAlign: "middle" }} />
      ) : (
        "–"
      )}
    </TableCell>
  );
}
