import AccountCircleIcon from "@mui/icons-material/AccountCircle";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import GroupIcon from "@mui/icons-material/Group";
import InsightsIcon from "@mui/icons-material/Insights";
import InstallMobileIcon from "@mui/icons-material/InstallMobile";
import KeyIcon from "@mui/icons-material/Key";
import LogoutIcon from "@mui/icons-material/Logout";
import RssFeedIcon from "@mui/icons-material/RssFeed";
import AppBar from "@mui/material/AppBar";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import type { Me } from "../../shared/types";
import type { View } from "../navigation";
import { isInstalledApp } from "../install";
import ThemeToggle from "./ThemeToggle";

interface Props {
  appName: string;
  me: Me;
  view: View;
  onNavigate: (view: View) => void;
  onChangePassword: () => void;
  onSubscribe: () => void;
  onInstall: () => void;
  onLogout: () => void;
}

export default function AppHeader({
  appName,
  me,
  view,
  onNavigate,
  onChangePassword,
  onSubscribe,
  onInstall,
  onLogout,
}: Props) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);
  const pick = (fn: () => void) => () => {
    close();
    fn();
  };

  return (
    <AppBar position="sticky">
      <Toolbar>
        <CalendarMonthIcon sx={{ mr: 1.5 }} />
        <Typography
          variant="h6"
          component="div"
          sx={{ flexGrow: 1, cursor: "pointer" }}
          onClick={() => onNavigate("calendar")}
        >
          {appName}
        </Typography>
        <Typography variant="body2" sx={{ mr: 1, display: { xs: "none", sm: "block" } }}>
          {me.displayName}
        </Typography>
        <ThemeToggle />
        <IconButton color="inherit" onClick={(e) => setAnchor(e.currentTarget)} aria-label="Benutzermenü">
          <AccountCircleIcon />
        </IconButton>
        <Menu anchorEl={anchor} open={anchor !== null} onClose={close}>
          <MenuItem disabled sx={{ opacity: "1 !important" }}>
            <ListItemText primary={me.displayName} secondary={`@${me.username}`} />
          </MenuItem>
          <Divider />
          {view !== "calendar" && (
            <MenuItem onClick={pick(() => onNavigate("calendar"))}>
              <ListItemIcon>
                <CalendarMonthIcon fontSize="small" />
              </ListItemIcon>
              Kalender
            </MenuItem>
          )}
          {view !== "stats" && (
            <MenuItem onClick={pick(() => onNavigate("stats"))}>
              <ListItemIcon>
                <InsightsIcon fontSize="small" />
              </ListItemIcon>
              Statistik
            </MenuItem>
          )}
          {me.isAdmin && view !== "members" && (
            <MenuItem onClick={pick(() => onNavigate("members"))}>
              <ListItemIcon>
                <GroupIcon fontSize="small" />
              </ListItemIcon>
              Mitglieder
            </MenuItem>
          )}
          <MenuItem onClick={pick(onSubscribe)}>
            <ListItemIcon>
              <RssFeedIcon fontSize="small" />
            </ListItemIcon>
            Kalender abonnieren
          </MenuItem>
          {!isInstalledApp() && (
            <MenuItem onClick={pick(onInstall)}>
              <ListItemIcon>
                <InstallMobileIcon fontSize="small" />
              </ListItemIcon>
              Als App installieren
            </MenuItem>
          )}
          <MenuItem onClick={pick(onChangePassword)}>
            <ListItemIcon>
              <KeyIcon fontSize="small" />
            </ListItemIcon>
            Passwort ändern
          </MenuItem>
          <Divider />
          <MenuItem onClick={pick(onLogout)}>
            <ListItemIcon>
              <LogoutIcon fontSize="small" />
            </ListItemIcon>
            Abmelden
          </MenuItem>
        </Menu>
      </Toolbar>
    </AppBar>
  );
}
