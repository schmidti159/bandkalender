import DarkModeIcon from "@mui/icons-material/DarkMode";
import LightModeIcon from "@mui/icons-material/LightMode";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import { useColorScheme } from "@mui/material/styles";

/** Switches between light and dark mode; MUI remembers the choice in localStorage. */
export default function ThemeToggle({ color = "inherit" }: { color?: "inherit" | "default" }) {
  const { mode, systemMode, setMode } = useColorScheme();
  if (!mode) return null; // not yet resolved on first render
  const current = mode === "system" ? systemMode : mode;
  const next = current === "dark" ? "light" : "dark";
  return (
    <Tooltip title={next === "dark" ? "Dunkler Modus" : "Heller Modus"}>
      <IconButton color={color} onClick={() => setMode(next)} aria-label={next === "dark" ? "Dunkler Modus" : "Heller Modus"}>
        {current === "dark" ? <LightModeIcon /> : <DarkModeIcon />}
      </IconButton>
    </Tooltip>
  );
}
