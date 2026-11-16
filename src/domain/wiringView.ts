import { cabinetPixelSize, calculateScreenPixelBounds } from "./geometry";
import type { AppLibraries, LedwallProject } from "./types";

/** Mirror positions, keeping labels readable and route IDs/order untouched. */
export function wiringDisplayProject(project: LedwallProject, libraries: AppLibraries, mirrorMaster = false): LedwallProject {
  if (project.wiringView !== "rear") return project;
  const models = new Map(libraries.cabinets.map((model) => [model.id, model]));
  const bounds = new Map(project.screens.map((screen) => [screen.id, calculateScreenPixelBounds(screen, project.cabinets, libraries.cabinets)]));
  return { ...project,
    cabinets: project.cabinets.map((cabinet) => {
      const model = models.get(cabinet.modelId);
      const box = bounds.get(cabinet.screenId);
      return model && box ? { ...cabinet, pixelX: 2 * box.x + box.width - cabinet.pixelX - cabinetPixelSize(cabinet, model).width } : cabinet;
    }),
    screens: project.screens.map((screen) => {
      const box = bounds.get(screen.id)!;
      return mirrorMaster ? { ...screen, canvasX: project.canvasWidth - screen.canvasX - 2 * box.x - box.width } : screen;
    }),
  };
}
