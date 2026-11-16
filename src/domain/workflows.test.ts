import { describe, expect, it } from "vitest";
import { DEFAULT_LIBRARIES } from "../data/defaultLibraries";
import { createDefaultProject } from "../data/defaultProject";
import { addController, assignControllerPort } from "./controllers";
import { portableProject, projectLibraries } from "./projectLibraries";
import { validateProject } from "./projectValidation";
import { createCabinetGrid } from "./layout";
import { createAutomaticPowerLines } from "./electrical";
import { createAutoWiring } from "./wiring";
import { wiringDisplayProject } from "./wiringView";
import { parseProject } from "../platform/files";
import { addProjectCanvas, canvasProject, projectCanvases, updateCanvasProject } from "./canvases";

function fixture() {
  const project = createDefaultProject();
  const libraries = structuredClone(DEFAULT_LIBRARIES);
  libraries.cabinets[0].receivingCardDriver = "pwm";
  const screen = project.screens[0];
  project.cabinets = createCabinetGrid(screen, libraries.cabinets[0], { rows: 2, columns: 3, rotation: 0 });
  screen.cabinetIds = project.cabinets.map((cabinet) => cabinet.id);
  project.controllers[0].portRuns = createAutoWiring(screen, project.cabinets, project.controllers[0], libraries).runs;
  project.powerLines = createAutomaticPowerLines(project.cabinets, libraries, project.electrical);
  return { project, libraries, screen };
}

describe("portable project workflow", () => {
  it("opens custom models on another installation without changing that installation", () => {
    const { project, libraries } = fixture();
    libraries.cabinets[0].name = "My touring cabinet";
    libraries.cabinets[0].powerMaxW = 234;
    const saved = portableProject(project, libraries);
    const reopened = parseProject(JSON.stringify(saved));
    const available = projectLibraries(DEFAULT_LIBRARIES, reopened.libraries);
    expect(available.cabinets.find((item) => item.id === project.cabinets[0].modelId))
      .toMatchObject({ name: "My touring cabinet", powerMaxW: 234 });
    expect(DEFAULT_LIBRARIES.cabinets[0].name).not.toBe("My touring cabinet");
    expect(saved.libraries!.controllers).toHaveLength(libraries.controllers.length);
    expect(saved.libraries!.cabinets).toHaveLength(1);
    expect(project.libraries).toBeUndefined();
  });

  it("retains project library changes and wiring view across canvas edits", () => {
    let { project, libraries } = fixture();
    project.libraries = libraries;
    project.wiringView = "rear";
    project = addProjectCanvas(project, "Second", "Second");
    const id = projectCanvases(project)[1].id;
    project = updateCanvasProject(project, id, (current) => ({ ...current, metadata: { ...current.metadata, revision: "02" } }));
    const reopened = parseProject(JSON.stringify(portableProject(project, libraries)));
    expect(canvasProject(reopened, id).wiringView).toBe("rear");
    expect(reopened.metadata.revision).toBe("02");
    expect(reopened.libraries!.cabinets[0].id).toBe(project.cabinets[0].modelId);
  });
});

describe("multiple controllers", () => {
  it("moves cabinets between controllers while preserving other route orders", () => {
    let { project } = fixture();
    const first = project.controllers[0];
    project = addController(project, first);
    const second = project.controllers[1];
    const ids = project.cabinets.map((item) => item.id);
    project = assignControllerPort(project, second.id, 1, [ids[0], ids[1]]);
    expect(project.controllers[0].portRuns.flatMap((run) => run.cabinetIds)).not.toContain(ids[0]);
    expect(project.controllers[1].portRuns[0].cabinetIds).toEqual([ids[0], ids[1]]);
    project = assignControllerPort(project, first.id, undefined, [ids[0]]);
    expect(project.controllers[1].portRuns[0].cabinetIds).toEqual([ids[0], ids[1]]);
    project = assignControllerPort(project, first.id, 2, [ids[0]]);
    expect(project.controllers[1].portRuns[0].cabinetIds).toEqual([ids[1]]);
    expect(project.controllers.flatMap((item) => item.portRuns.flatMap((run) => run.cabinetIds)).filter((id) => id === ids[0])).toHaveLength(1);
  });

  it("allows reuse of the same port number on separate controllers", () => {
    let { project, libraries } = fixture();
    project = addController(project, project.controllers[0]);
    project.controllers.forEach((item) => { item.mode.redundancy = false; });
    project = assignControllerPort(project, project.controllers[1].id, 1, [project.cabinets[0].id]);
    expect(validateProject(project, libraries).filter((issue) => issue.severity === "error")).toEqual([]);
    project.controllers[0].portRuns[0].cabinetIds.push(project.cabinets[0].id);
    expect(validateProject(project, libraries).some((issue) => issue.code === "duplicate-data")).toBe(true);
  });
});

describe("checks before export", () => {
  it("checks full route loads for a partial screen selection", () => {
    const { project, libraries, screen } = fixture();
    const second = { ...screen, id: "other", name: "Other", cabinetIds: [] as string[] };
    project.screens.push(second);
    const extra = createCabinetGrid(second, libraries.cabinets[0], { rows: 1, columns: 1, rotation: 0 });
    project.cabinets.push(...extra);
    project.controllers[0].portRuns[0].cabinetIds.push(extra[0].id);
    project.powerLines[0].cabinetIds.push(extra[0].id);
    expect(validateProject(project, libraries, { screenIds: [screen.id] }).filter((issue) => issue.severity === "error")).toEqual([]);
    project.controllers[0].portRuns = [];
    project.powerLines = [];
    const issues = validateProject(project, libraries, { screenIds: [screen.id] });
    expect(issues.find((issue) => issue.code === "unwired-cabinets")?.message).toContain("6 cabinet");
    expect(issues.find((issue) => issue.code === "unpowered-cabinets")?.message).toContain("6 cabinet");
  });

  it("permits pixelmap design before wiring and reports missing equipment models", () => {
    const { project, libraries } = fixture();
    project.controllers[0].portRuns = [];
    project.powerLines = [];
    const options = { wiring: false, power: false, rigging: false };
    expect(validateProject(project, libraries, options)).toEqual([]);
    project.cabinets[0].modelId = "missing";
    expect(validateProject(project, libraries, options).some((issue) => issue.code === "missing-cabinet-model")).toBe(true);
  });

  it("detects electrical overload and invalid single-phase settings", () => {
    const { project, libraries } = fixture();
    project.electrical.breakerA = 1;
    expect(validateProject(project, libraries).some((issue) => issue.code === "power-overload")).toBe(true);
    project.electrical.voltageV = 0;
    expect(validateProject(project, libraries).some((issue) => issue.code === "invalid-power-settings")).toBe(true);
  });

  it("rejects invalid power ratings and detects duplicated circuit numbers", () => {
    const { project, libraries } = fixture();
    libraries.cabinets[0].powerMaxW = -1;
    expect(validateProject(project, libraries).some((issue) => issue.code === "invalid-cabinet-power")).toBe(true);
    project.powerLines.push({ ...project.powerLines[0], id: "duplicate", cabinetIds: [project.cabinets[0].id] });
    expect(validateProject(project, libraries).some((issue) => issue.code === "invalid-power-number")).toBe(true);
  });
});

describe("rear wiring view", () => {
  it("mirrors positions without mirroring labels, renumbering or changing stored data", () => {
    const { project, libraries } = fixture();
    project.wiringView = "rear";
    const before = JSON.stringify(project);
    const rear = wiringDisplayProject(project, libraries);
    expect(rear.cabinets.slice(0, 3).map((cabinet) => cabinet.pixelX)).toEqual([256, 128, 0]);
    expect(rear.cabinets.slice(0, 3).map((cabinet) => cabinet.column)).toEqual([1, 2, 3]);
    expect(rear.controllers).toBe(project.controllers);
    expect(rear.powerLines).toBe(project.powerLines);
    expect(JSON.stringify(project)).toBe(before);
    expect(wiringDisplayProject({ ...project, wiringView: "front" }, libraries).cabinets).toBe(project.cabinets);
  });
});
