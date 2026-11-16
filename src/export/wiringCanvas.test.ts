// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LIBRARIES } from "../data/defaultLibraries";
import { createDefaultProject } from "../data/defaultProject";
import { createCabinetGrid } from "../domain/layout";
import { addController, assignControllerPort } from "../domain/controllers";
import { renderWiringCanvas } from "./wiringCanvas";

afterEach(() => vi.restoreAllMocks());

describe("wiring export content", () => {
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
