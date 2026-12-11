import { describe, expect, it } from "vitest";
import { DEFAULT_LIBRARIES } from "../data/defaultLibraries";
import { createDefaultProject } from "../data/defaultProject";
import { addProjectCanvas, canvasProject, projectCanvases, updateCanvasProject } from "../domain/canvases";
import { createCabinetGrid } from "../domain/layout";
import { prepareBatchExport } from "./batch";
import { createPowerCircuitsCsv } from "./powerCsv";

function fixture() {
  const project = createDefaultProject();
  const libraries = structuredClone(DEFAULT_LIBRARIES);
  libraries.cabinets[0].powerMaxW = 123.5;
  const first = project.screens[0];
  const second = { ...first, id: "second", cabinetIds: [] as string[] };
  project.screens.push(second);
  project.cabinets = [
    ...createCabinetGrid(first, libraries.cabinets[0], { rows: 1, columns: 2, rotation: 0 }),
    ...createCabinetGrid(second, libraries.cabinets[0], { rows: 1, columns: 1, rotation: 0 }),
  ];
  first.cabinetIds = project.cabinets.slice(0, 2).map((cabinet) => cabinet.id);
  second.cabinetIds = [project.cabinets[2].id];
  project.cabinets[1].excludeFromPixelmap = true;
  project.powerLines = [
    { id: "line-2", lineNumber: 2, color: "red", cabinetIds: [first.cabinetIds[1]] },
    { id: "line-1", lineNumber: 1, color: "blue", cabinetIds: [first.cabinetIds[0], second.cabinetIds[0]] },
    { id: "empty", lineNumber: 3, color: "green", cabinetIds: [] },
  ];
  return { project, libraries, first, second };
}

describe("power circuits CSV", () => {
  it("exports the exact two columns and full shared-circuit loads in numeric watts", () => {
    const { project, libraries, first, second } = fixture();
    const before = JSON.stringify(project);
    expect(createPowerCircuitsCsv(project, libraries, [first.id]))
      .toBe("\uFEFFNome Circuito;Wattaggio massimo\r\nL-1;247\r\nL-2;123,5\r\n");
    expect(createPowerCircuitsCsv(project, libraries, [second.id]))
      .toBe("\uFEFFNome Circuito;Wattaggio massimo\r\nL-1;247\r\n");
    expect(JSON.stringify(project)).toBe(before);
  });

  it("distinguishes circuits across canvases and escapes names for CSV", () => {
    let { project, libraries, first } = fixture();
    project = addProjectCanvas(project, 'FOH; "B"', "Second canvas screen");
    const canvas = projectCanvases(project)[1];
    project = updateCanvasProject(project, canvas.id, (current) => {
      const screen = current.screens[0];
      const cabinets = createCabinetGrid(screen, libraries.cabinets[0], { rows: 1, columns: 1, rotation: 0 });
      return { ...current, cabinets, screens: [{ ...screen, cabinetIds: cabinets.map((cabinet) => cabinet.id) }],
        powerLines: [{ id: "other-line", lineNumber: 1, color: "blue", cabinetIds: cabinets.map((cabinet) => cabinet.id) }] };
    });
    const otherScreen = canvasProject(project, canvas.id).screens[0];
    const result = createPowerCircuitsCsv(project, libraries, [first.id, otherScreen.id]);
    expect(result).toContain("CANVAS 1 / L-1;247\r\n");
    expect(result).toContain('"FOH; ""B"" / L-1";123,5\r\n');
  });

  it("refuses missing power data even on an unselected screen sharing a circuit", () => {
    const { project, libraries, first } = fixture();
    project.cabinets[2].modelId = "missing-model";
    expect(() => createPowerCircuitsCsv(project, libraries, [first.id])).toThrow("dati di potenza mancanti o non validi");
    project.powerLines = [];
    expect(() => createPowerCircuitsCsv(project, libraries, [first.id])).toThrow("Nessun circuito elettrico");
  });

  it("prepares one UTF-8 CSV without skipping structural-only screens or needing data wiring", async () => {
    const { project, libraries, first } = fixture();
    project.cabinets.forEach((cabinet) => { cabinet.excludeFromPixelmap = true; });
    const result = await prepareBatchExport(project, libraries, [first.id], "powerCsv", "it");
    expect(result).toMatchObject({ extension: "csv", mimeType: "text/csv;charset=utf-8", screenCount: 1, skippedScreens: 0 });
    expect(result.name).toBe("Nuovo progetto - Rev 01 - Circuiti elettrici.csv");
    expect([...result.bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(result.bytes)).toBe("Nome Circuito;Wattaggio massimo\r\nL-1;247\r\nL-2;123,5\r\n");
  });
});
