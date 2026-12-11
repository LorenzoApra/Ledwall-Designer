import type { LedwallProject } from "./types";

// Saturated hues and distinct lightness levels, without repeating after 16 lines.
const ROUTE_COLORS = [
  "#00a6a6", "#e53935", "#6b4cbe", "#f3c623", "#1874c3", "#ef7d19",
  "#2c8a47", "#df5193", "#654321", "#76c7e4", "#9da926", "#9d1c54",
  "#006072", "#e5a5bb", "#ba8500", "#8f81bc", "#65b86b", "#c2a67f",
  "#70271c", "#8bc4c0", "#ffaa63", "#5e6570", "#402075", "#b3d653",
];

export function portColor(index: number): string {
  return ROUTE_COLORS[((index % ROUTE_COLORS.length) + ROUTE_COLORS.length) % ROUTE_COLORS.length];
}

/** Use the whole canvas as context, including when exporting selected screens.
 * Deriving display colors also updates projects saved with the old palette. */
export function wiringColors(project: Pick<LedwallProject, "controllers" | "powerLines">, mode: "data" | "power"): Map<string, string> {
  const routes = mode === "data"
    ? project.controllers.flatMap((controller) => [...controller.portRuns].sort((a, b) => a.portNumber - b.portNumber))
    : [...project.powerLines].sort((a, b) => a.lineNumber - b.lineNumber);
  return new Map(routes.map((route, index) => [route.id, portColor(index)]));
}

/** Keep cabinet labels legible on both light and dark route fills. */
export function wiringTextColor(background: string): string {
  const rgb = background.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
  if (!rgb) return "#10212d";
  const channels = rgb.slice(1).map((hex) => {
    const value = parseInt(hex, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  return (luminance + 0.05) / (0.014 + 0.05) >= 1.05 / (luminance + 0.05) ? "#10212d" : "#ffffff";
}
