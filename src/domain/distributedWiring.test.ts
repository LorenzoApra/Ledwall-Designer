import { describe, expect, it } from "vitest";
import { DEFAULT_LIBRARIES } from "../data/defaultLibraries";
import { createDefaultProject } from "../data/defaultProject";
import { calculateControllerCapacity, calculatePortMetrics, controllerCabinetModels } from "./capacity";
import { addController } from "./controllers";
import { createDistributedAutoWiring } from "./distributedWiring";
import { createCabinetGrid } from "./layout";
import { orderCabinetsByPattern } from "./cablingPatterns";
import type { CablingPattern, LedwallProject } from "./types";
import { createAutoWiring } from "./wiring";
import { addProjectCanvas, canvasProject, projectCanvases, updateCanvasProject } from "./canvases";
import { portableProject } from "./projectLibraries";
import { parseProject } from "../platform/files";

function fixture(rows = 2, columns = 6) {
  let project = createDefaultProject();
  const libraries = structuredClone(DEFAULT_LIBRARIES);
  libraries.cabinets[0].receivingCardDriver = "pwm";
  const screen = project.screens[0];
  project.cabinets = createCabinetGrid(screen, libraries.cabinets[0], { rows, columns, rotation: 0 });
  screen.cabinetIds = project.cabinets.map((cabinet) => cabinet.id);
  project.controllers[0].mode.redundancy = false;
  project = addController(project, project.controllers[0]);
  const pixelCount = libraries.cabinets[0].pixelWidth * libraries.cabinets[0].pixelHeight;
  const model = libraries.controllers.find((item) => item.id === project.controllers[0].modelId)!;
  return { project, libraries, screen, model, pixelCount };
}

function expectValid(project: LedwallProject, libraries: typeof DEFAULT_LIBRARIES) {
  const assigned = project.controllers.flatMap((controller) => controller.portRuns.flatMap((run) => run.cabinetIds));
  expect(new Set(assigned).size).toBe(assigned.length);
  for (const controller of project.controllers) {
    const metrics = calculatePortMetrics(project, libraries, controller);
    expect(metrics.flatMap((metric) => metric.errors)).toEqual([]);
    const model = libraries.controllers.find((item) => item.id === controller.modelId)!;
    expect(metrics.reduce((sum, metric) => sum + metric.loadingPixels, 0)).toBeLessThanOrEqual(
      calculateControllerCapacity(model, controller, controllerCabinetModels(project, libraries, controller)).totalCapacityPixels);
  }
}

describe("automatic wiring across sending cards", () => {
  for (const pattern of ["rows-tl", "columns-tl", "rows-tr", "columns-tr", "rows-bl", "columns-bl", "rows-br", "columns-br"] as CablingPattern[]) {
    it(`balances a single screen and preserves the complete ${pattern} route`, () => {
      const { project, libraries, screen } = fixture();
      screen.dataPattern = pattern;
      const original = JSON.stringify(project);
      const result = createDistributedAutoWiring(project, libraries, [screen.id]);
      expect(result.error).toBeUndefined();
      expect(result.controllerCount).toBe(2);
      expect(result.project.controllers.map((controller) => controller.portRuns.flatMap((run) => run.cabinetIds).length)).toEqual([6, 6]);
      expect(result.project.controllers.flatMap((controller) => controller.portRuns.flatMap((run) => run.cabinetIds))).toEqual(
        orderCabinetsByPattern(project.cabinets, pattern).map((cabinet) => cabinet.id));
      expectValid(result.project, libraries);
      expect(JSON.stringify(project)).toBe(original);
    });
  }

  it("fits the reported 320-cabinet layout across two 10-bit MCTRL4Ks", () => {
    const { project, libraries, screen } = fixture(8, 40);
    screen.dataPattern = "rows-tl";
    project.canvasWidth = 5120;
    for (const controller of project.controllers) {
      controller.mode.bitDepth = 10;
      controller.mode.redundancy = true;
    }
    const result = createDistributedAutoWiring(project, libraries, [screen.id]);
    expect(result.error).toBeUndefined();
    expect(result.controllerCount).toBe(2);
    expect(result.project.controllers.flatMap((controller) => controller.portRuns.flatMap((run) => run.cabinetIds))).toHaveLength(320);
    expect(result.project.controllers.every((controller) => controller.portRuns.every((run) => run.backupPortNumber !== undefined))).toBe(true);
    expectValid(result.project, libraries);
  });

  it("uses different device capacities, port limits, frame rates and safety margins", () => {
    const { project, libraries, screen, model, pixelCount } = fixture(1, 12);
    model.totalCapacityPixels = 8 * pixelCount;
    model.ethernetPorts = 2;
    model.bandwidthPixelsPerSecond8Bit = 4 * pixelCount * 50;
    project.controllers[1].mode.frameRate = 100;
    project.controllers[1].mode.safetyMarginPercent = 0;
    const result = createDistributedAutoWiring(project, libraries, [screen.id]);
    expect(result.error).toBeUndefined();
    expect(result.project.controllers.map((controller) => controller.portRuns.flatMap((run) => run.cabinetIds).length)).toEqual([8, 4]);
    expectValid(result.project, libraries);
    project.controllers[1].mode.safetyMarginPercent = 25;
    const insufficient = createDistributedAutoWiring(project, libraries, [screen.id]);
    expect(insufficient.error).toBeDefined();
    expect(insufficient.project).toBe(project);
  });

  it("reserves other screens' primary and backup ports and remaining total capacity", () => {
    const { project, libraries, screen, model, pixelCount } = fixture(1, 6);
    model.ethernetPorts = 4;
    model.totalCapacityPixels = 6 * pixelCount;
    const other = { ...screen, id: "other", canvasY: 256, cabinetIds: [] as string[] };
    project.screens.push(other);
    const otherCabinets = createCabinetGrid(other, libraries.cabinets[0], { rows: 1, columns: 4, rotation: 0 });
    project.cabinets.push(...otherCabinets);
    const retained = { id: "retained", portNumber: 1, backupPortNumber: 4,
      backupControllerName: "Custom spare", color: "red", cabinetIds: otherCabinets.map((cabinet) => cabinet.id) };
    project.controllers[0].mode.redundancy = true;
    project.controllers[0].portRuns = [retained];
    const result = createDistributedAutoWiring(project, libraries, [screen.id]);
    expect(result.error).toBeUndefined();
    expect(result.project.controllers[0].portRuns[0]).toEqual(retained);
    expect(result.project.controllers[0].portRuns.slice(1).every((run) => run.portNumber !== 1 && run.portNumber !== 4)).toBe(true);
    expect(result.project.controllers[0].portRuns.flatMap((run) => run.cabinetIds)).toHaveLength(5);
    expectValid(result.project, libraries);
  });

  it("splits at device dimensions and excludes structural cabinets", () => {
    const { project, libraries, screen, model } = fixture(1, 7);
    project.cabinets[3].excludeFromPixelmap = true;
    model.maxWidthPixels = 3 * libraries.cabinets[0].pixelWidth;
    const result = createDistributedAutoWiring(project, libraries, [screen.id]);
    expect(result.error).toBeUndefined();
    expect(result.project.controllers.map((controller) => controller.portRuns.flatMap((run) => run.cabinetIds).length)).toEqual([3, 3]);
    expectValid(result.project, libraries);
  });

  it("does not claim a participating primary device as spare when backup ports run out", () => {
    const { project, libraries, screen, model, pixelCount } = fixture(1, 4);
    model.ethernetPorts = 1;
    model.bandwidthPixelsPerSecond8Bit = 2 * pixelCount * 50;
    for (const controller of project.controllers) controller.mode.redundancy = true;
    const result = createDistributedAutoWiring(project, libraries, [screen.id]);
    expect(result.error).toBeUndefined();
    expect(result.warnings).toContain("Porte insufficienti per un backup interno completo; prevedere una sending card di riserva.");
    for (const controller of result.project.controllers) expect(controller.portRuns[0]).toMatchObject({ backupPortNumber: undefined, backupControllerName: undefined });
    expectValid(result.project, libraries);
  });

  it("does not partially overwrite existing wiring when combined capacity or compatibility is insufficient", () => {
    const { project, libraries, screen, model, pixelCount } = fixture(1, 12);
    project.controllers[0].portRuns = createAutoWiring(screen, project.cabinets.slice(0, 3), project.controllers[0], libraries).runs;
    model.totalCapacityPixels = 5 * pixelCount;
    const original = JSON.stringify(project);
    const result = createDistributedAutoWiring(project, libraries, [screen.id]);
    expect(result.error).toBeDefined();
    expect(result.project).toBe(project);
    expect(JSON.stringify(project)).toBe(original);
    model.totalCapacityPixels = 100 * pixelCount;
    project.controllers.forEach((controller) => { controller.mode.bitDepth = 12; controller.modelId = "novastar-vx1000"; });
    expect(createDistributedAutoWiring(project, libraries, [screen.id]).error).toBeDefined();
  });

  it("keeps routes on separate screens even when distributing all screens across three devices", () => {
    let { project, libraries, screen } = fixture(1, 12);
    const other = { ...screen, id: "other", canvasY: 256, dataPattern: "rows-br" as CablingPattern, cabinetIds: [] as string[] };
    project.screens.push(other);
    project.cabinets.push(...createCabinetGrid(other, libraries.cabinets[0], { rows: 1, columns: 12, rotation: 0 }));
    project = addController(project, project.controllers[0]);
    const result = createDistributedAutoWiring(project, libraries, [screen.id, other.id]);
    expect(result.error).toBeUndefined();
    expect(result.controllerCount).toBe(3);
    expect(result.project.controllers.map((controller) => controller.portRuns.flatMap((run) => run.cabinetIds).length)).toEqual([8, 8, 8]);
    for (const controller of result.project.controllers) for (const run of controller.portRuns) {
      expect(new Set(run.cabinetIds.map((id) => project.cabinets.find((cabinet) => cabinet.id === id)!.screenId)).size).toBe(1);
    }
    expectValid(result.project, libraries);
  });

  it("keeps other canvases intact and saves both devices with their routes", () => {
    let { project, libraries, screen } = fixture();
    project = addProjectCanvas(project, "Other canvas", "Other screen");
    const canvases = projectCanvases(project);
    const otherBefore = canvasProject(project, canvases[1].id);
    project = updateCanvasProject(project, canvases[0].id, (current) => {
      const result = createDistributedAutoWiring(current, libraries, [screen.id]);
      expect(result.error).toBeUndefined();
      return result.project;
    });
    const reopened = parseProject(JSON.stringify(portableProject(project, libraries)));
    const active = canvasProject(reopened, canvases[0].id);
    expect(active.controllers).toHaveLength(2);
    expect(active.controllers.map((controller) => controller.portRuns.flatMap((run) => run.cabinetIds).length)).toEqual([6, 6]);
    expect(canvasProject(project, canvases[1].id).controllers).toEqual(otherBefore.controllers);
    expect(canvasProject(reopened, canvases[1].id).controllers).toEqual(otherBefore.controllers);
    expectValid(active, libraries);
  });
});
