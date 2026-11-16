import { withoutCabinets } from "./cabinetReferences";
import { createId } from "./id";
import { appendCabinetToPortRun } from "./wiring";
import type { ControllerInstance, LedwallProject } from "./types";

export function addController(project: LedwallProject, template: ControllerInstance): LedwallProject {
  let number = project.controllers.length + 1;
  const prefix = template.name.replace(/-\d+$/, "");
  while (project.controllers.some((item) => item.name === `${prefix}-${number}`)) number++;
  const controller: ControllerInstance = { ...template, id: createId("controller"),
    name: `${prefix}-${number}`,
    mode: { ...template.mode }, portRuns: [] };
  return { ...project, controllers: [...project.controllers, controller] };
}

export function assignControllerPort(project: LedwallProject, controllerId: string, port: number | undefined, ids: string[]): LedwallProject {
  if (!project.controllers.some((item) => item.id === controllerId)) return project;
  const moved = new Set(ids);
  return { ...project, controllers: project.controllers.map((controller) => {
    // Disconnecting from the selected controller must preserve other controllers.
    if (port === undefined && controller.id !== controllerId) return controller;
    let portRuns = withoutCabinets(controller.portRuns, moved);
    if (controller.id === controllerId && port !== undefined) {
      // Keep the existing position of cabinets already on this route.
      portRuns = controller.portRuns;
      for (const id of ids) portRuns = appendCabinetToPortRun(portRuns, port, id);
    }
    return { ...controller, portRuns };
  }) };
}
