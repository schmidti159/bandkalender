import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import { useCallback, useEffect, useState } from "react";
import type { Me } from "../shared/types";
import { api, setUnauthorizedHandler } from "./api";
import { type View, currentView, onViewChange, pushView, replaceView } from "./navigation";
import { promptInstall } from "./install";
import AppHeader from "./components/AppHeader";
import ChangePasswordDialog from "./components/ChangePasswordDialog";
import InstallDialog from "./components/InstallDialog";
import SubscribeDialog from "./components/SubscribeDialog";
import CalendarPage from "./pages/CalendarPage";
import LoginPage from "./pages/LoginPage";
import MembersPage from "./pages/MembersPage";
import StatsPage from "./pages/StatsPage";


export default function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined); // undefined = still loading
  // The page comes from the address (/statistik, /mitglieder, otherwise the calendar), so back/forward work.
  const [view, setView] = useState<View>(currentView);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [subscribeOpen, setSubscribeOpen] = useState(false);
  const [installHelpOpen, setInstallHelpOpen] = useState(false);
  const [appName, setAppName] = useState(document.title);

  useEffect(() => onViewChange(setView), []);

  const navigate = useCallback((next: View) => {
    pushView(next);
    setView(next);
  }, []);

  // Members' page is for admins only: others land on the calendar (also with an old bookmark).
  useEffect(() => {
    if (me && view === "members" && !me.isAdmin) {
      replaceView("calendar");
      setView("calendar");
    }
  }, [me, view]);

  useEffect(() => {
    setUnauthorizedHandler(() => setMe(null));
    api.me().then(setMe, () => setMe(null));
    api.config().then(
      (config) => {
        setAppName(config.appName);
        document.title = config.appName;
      },
      () => {},
    );
  }, []);

  const logout = useCallback(async () => {
    await api.logout().catch(() => {});
    setMe(null);
    replaceView("calendar");
    setView("calendar");
  }, []);

  if (me === undefined) {
    return (
      <Box sx={{ display: "grid", placeItems: "center", minHeight: "100vh" }}>
        <CircularProgress />
      </Box>
    );
  }
  if (me === null) return <LoginPage appName={appName} onLogin={setMe} />;

  return (
    <>
      <AppHeader
        appName={appName}
        me={me}
        view={view}
        onNavigate={navigate}
        onChangePassword={() => setPasswordOpen(true)}
        onSubscribe={() => setSubscribeOpen(true)}
        onInstall={() => {
          // The browser's own install prompt where there is one (Chrome, Edge, Android), otherwise instructions.
          void promptInstall().then((shown) => shown || setInstallHelpOpen(true));
        }}
        onLogout={logout}
      />
      {!me.mustChangePassword &&
        (view === "members" && me.isAdmin ? (
          <MembersPage me={me} />
        ) : view === "stats" ? (
          <StatsPage me={me} />
        ) : (
          <CalendarPage me={me} />
        ))}
      <ChangePasswordDialog
        open={passwordOpen || me.mustChangePassword}
        forced={me.mustChangePassword}
        onClose={() => setPasswordOpen(false)}
        onChanged={(updated) => {
          setMe(updated);
          setPasswordOpen(false);
        }}
        onLogout={logout}
      />
      <SubscribeDialog open={subscribeOpen} onClose={() => setSubscribeOpen(false)} />
      <InstallDialog open={installHelpOpen} onClose={() => setInstallHelpOpen(false)} />
    </>
  );
}
