import { canvasProject, projectCanvases } from "../domain/canvases";
import { calculatePowerLineMetrics } from "../domain/electrical";
import type { AppLibraries, LedwallProject } from "../domain/types";

/** Export whole circuit loads, even when only some connected screens are selected. */
export function createPowerCircuitsCsv(project: LedwallProject, libraries: AppLibraries, screenIds: string[]): string {
  const selected = new Set(screenIds);
  const scopes = projectCanvases(project).map((canvas) => ({ canvas, view: canvasProject(project, canvas.id) }))
    .filter(({ view }) => view.screens.some((screen) => selected.has(screen.id)));
  const models = new Map(libraries.cabinets.map((model) => [model.id, model]));
  const watts = new Intl.NumberFormat("it-IT", { useGrouping: false, maximumFractionDigits: 6 });
  const rows: string[][] = [["Nome Circuito", "Wattaggio massimo"]];
  for (const { canvas, view } of scopes) {
    const cabinets = new Map(view.cabinets.map((cabinet) => [cabinet.id, cabinet]));
    const selectedCabinets = new Set(view.cabinets.filter((cabinet) => selected.has(cabinet.screenId)).map((cabinet) => cabinet.id));
    const metrics = calculatePowerLineMetrics(view, libraries)
      .filter((metric) => metric.line.cabinetIds.some((id) => selectedCabinets.has(id)))
      .sort((a, b) => a.line.lineNumber - b.line.lineNumber);
    for (const metric of metrics) {
      if (metric.line.cabinetIds.some((id) => {
        const cabinet = cabinets.get(id);
        const model = cabinet && models.get(cabinet.modelId);
        return !model || !Number.isFinite(model.powerMaxW) || model.powerMaxW < 0;
      }) || !Number.isFinite(metric.maxW)) {
        throw new Error("Impossibile esportare i circuiti elettrici: dati di potenza mancanti o non validi.");
      }
      const name = scopes.length > 1 ? `${canvas.name} / L-${metric.line.lineNumber}` : `L-${metric.line.lineNumber}`;
      rows.push([name, watts.format(metric.maxW)]);
    }
  }
  if (rows.length === 1) throw new Error("Nessun circuito elettrico assegnato agli schermi selezionati.");
  // UTF-8 BOM, semicolon delimiter and decimal comma work directly in Italian Excel.
  return "\uFEFF" + rows.map((row) => row.map(csvCell).join(";")).join("\r\n") + "\r\n";
}

function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
