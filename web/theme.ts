import { createTheme } from "@mui/material/styles";
import { deDE as coreDeDE } from "@mui/material/locale";
import { deDE as pickersDeDE } from "@mui/x-date-pickers/locales";

export const theme = createTheme(
  {
    // Light by default; the header toggle switches to dark (remembered per device).
    colorSchemes: {
      light: { palette: { primary: { main: "#3949ab" } } },
      dark: { palette: { primary: { main: "#9fa8da" } } },
    },
    shape: { borderRadius: 10 },
  },
  pickersDeDE,
  coreDeDE,
);
