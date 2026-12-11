import { describe, expect, it, vi } from "vitest";
import { DEFAULT_LIBRARIES } from "../data/defaultLibraries";
import { createDefaultProject } from "../data/defaultProject";
import { createCabinetGrid } from "../domain/layout";
import { createWiringPdf } from "./reports";

vi.mock("./wiringCanvas", () => ({ renderWiringCanvas: () => ({ width: 200, height: 100,
  toDataURL: () => "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC" }) }));

function fixture() {
  const project = createDefaultProject();
  const screen = project.screens[0];
  project.cabinets = createCabinetGrid(screen, DEFAULT_LIBRARIES.cabinets[0], { rows: 1, columns: 1, rotation: 0 });
  screen.cabinetIds = [project.cabinets[0].id];
  const run = { id: "route", portNumber: 1, backupPortNumber: 9 as number | undefined,
    backupControllerName: undefined as string | undefined, cabinetIds: screen.cabinetIds, color: "red" };
  project.controllers[0].portRuns = [run];
  project.powerLines = [{ id: "power", lineNumber: 1, cabinetIds: screen.cabinetIds, color: "blue" }];
  return { project, run };
}

describe("wiring PDF legends", () => {
  it("shows internal backup without an unrelated controller warning or IC warning", () => {
    const { project, run } = fixture();
    run.backupControllerName = "Secondo MCTRL4K: porta 1";
    const text = new TextDecoder().decode(createWiringPdf(project, DEFAULT_LIBRARIES));
    expect(text).toContain("Main P-1 -> backup interno P-9");
    expect(text).not.toContain("backup controller");
    expect(text).not.toContain("Secondo MCTRL4K");
    expect(text).not.toContain("IC non specificato");
  });

  it("shows an external backup only when configured and still flags missing backups", () => {
    const { project, run } = fixture();
    run.backupPortNumber = undefined;
    run.backupControllerName = "Spare MCTRL4K: porta 1";
    const external = new TextDecoder().decode(createWiringPdf(project, DEFAULT_LIBRARIES, "en"));
    expect(external).toContain("Main P-1 -> Spare MCTRL4K: porta 1");
    expect(external).not.toContain("internal backup");
    run.backupControllerName = undefined;
    const missing = new TextDecoder().decode(createWiringPdf(project, DEFAULT_LIBRARIES, "en"));
    expect(missing).toContain("backup not specified");
    expect(missing).toContain("no backup defined");
  });

  it("omits electrical utilization percentages while retaining load and overload status", () => {
    const { project } = fixture();
    project.controllers[0].portRuns = [];
    project.electrical.breakerA = 0.1;
    const text = new TextDecoder().decode(createWiringPdf(project, DEFAULT_LIBRARIES));
    expect(text).toContain("kW max -");
    expect(text).toContain("A - OLTRE LIMITE");
    expect(text).not.toMatch(/\d(?:[.,]\d+)?%/);
  });
});
