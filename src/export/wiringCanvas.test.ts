// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LIBRARIES } from "../data/defaultLibraries";
import { createDefaultProject } from "../data/defaultProject";
import { createCabinetGrid } from "../domain/layout";
import { addController, assignControllerPort } from "../domain/controllers";
import { renderWiringCanvas } from "./wiringCanvas";
import { wiringColors, wiringTextColor } from "../domain/wiringColors";
import { selectedCanvasProjects } from "./selection";

afterEach(() => vi.restoreAllMocks());

describe("wiring export content", () => {
  it("distinguishes repeated port numbers on different controllers and 24 power lines in existing files", () => {
    let project = createDefaultProject();
    project = addController(project, project.controllers[0]);
    project.controllers.forEach((controller, index) => {
      controller.portRuns = Array.from({ length: 8 }, (_, port) => ({ id: `${index}-${port}`, portNumber: port + 1, cabinetIds: [], color: "#39d6d2" }));
    });
    project.powerLines = Array.from({ length: 24 }, (_, index) => ({ id: `power-${index}`, lineNumber: index + 1, cabinetIds: [], color: "#39d6d2" }));
    const data = wiringColors(project, "data");
    expect(new Set(data.values()).size).toBe(16);
    expect(new Set(wiringColors(project, "power").values()).size).toBe(24);
    expect(data.get("0-0")).not.toBe(data.get("1-0"));
    expect(project.controllers[0].portRuns[0].color).toBe("#39d6d2");
    expect(wiringTextColor("#402075")).toBe("#ffffff");
    expect(wiringTextColor("#f3c623")).toBe("#10212d");
  });

  it("keeps full-canvas route colors when exporting only one screen", () => {
    const fills: string[] = [];
    const context = new Proxy({ fillStyle: "", fillRect: () => fills.push(context.fillStyle),
      measureText: (text: string) => ({ width: text.length * 8 }) },
    { get: (target, key) => key in target ? target[key as keyof typeof target] : () => undefined });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const project = createDefaultProject();
    const first = project.screens[0];
    const second = { ...first, id: "second", cabinetIds: [] as string[] };
    project.screens.push(second);
    project.cabinets = [first, second].flatMap((screen) => createCabinetGrid(screen, DEFAULT_LIBRARIES.cabinets[0], { rows: 1, columns: 1, rotation: 0 }));
    project.controllers[0].portRuns = project.cabinets.map((cabinet, index) => ({ id: `run-${index}`, portNumber: index + 1, cabinetIds: [cabinet.id], color: "red" }));
    const colors = wiringColors(project, "data");
    const scope = selectedCanvasProjects(project, [second.id])[0];
    renderWiringCanvas(scope, DEFAULT_LIBRARIES, second, "data", "it", colors);
    expect(fills).toEqual(["#fff", colors.get("run-1")]);
  });

  it("draws every controller and mirrors only geometry in rear view", () => {
    const labels: { text: string; x: number; y: number }[] = [];
    const context = new Proxy({
      fillText: (text: string, x: number, y: number) => labels.push({ text, x, y }),
      measureText: (text: string) => ({ width: text.length * 8 }),
    }, { get: (target, key) => key in target ? target[key as keyof typeof target] : () => undefined });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
    let project = createDefaultProject();
    const screen = project.screens[0];
    project.cabinets = createCabinetGrid(screen, DEFAULT_LIBRARIES.cabinets[0], { rows: 1, columns: 2, rotation: 0 });
    project = addController(project, project.controllers[0]);
    project = assignControllerPort(project, project.controllers[0].id, 1, [project.cabinets[0].id]);
    project = assignControllerPort(project, project.controllers[1].id, 1, [project.cabinets[1].id]);
    renderWiringCanvas(project, DEFAULT_LIBRARIES, screen, "data");
    const front = labels.find((label) => label.text === "C-1 / RV-1")!.x;
    expect(labels.some((label) => label.text === "C-2 / RV-1")).toBe(true);
    labels.length = 0;
    renderWiringCanvas({ ...project, wiringView: "rear" }, DEFAULT_LIBRARIES, screen, "data");
    const rear = labels.find((label) => label.text === "C-1 / RV-1")!.x;
    expect(rear).toBeGreaterThan(front);
    expect(labels.some((label) => label.text.startsWith("Rear View"))).toBe(true);
    expect(labels.some((label) => label.text === "C2 P-1")).toBe(true);
    expect(project.cabinets[0].pixelX).toBe(0);
  });
});
