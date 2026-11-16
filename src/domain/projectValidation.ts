import { calculateControllerCapacity, calculatePortMetrics, controllerCabinetModels } from "./capacity";
import { canvasProject, projectCanvases } from "./canvases";
import { calculatePowerLineMetrics } from "./electrical";
import { calculateFlybarMetrics } from "./flybars";
import { calculateScreenPixelBounds } from "./geometry";
import { translateText, type AppLanguage } from "../i18n";
import type { AppLibraries, LedwallProject } from "./types";

export interface ProjectIssue {
  severity: "error" | "warning";
  code: string;
  message: string;
  canvasId: string;
  screenId?: string;
  controllerId?: string;
}
export interface ValidationOptions {
  screenIds?: string[];
  wiring?: boolean;
  power?: boolean;
  rigging?: boolean;
  requireCanvasFit?: boolean;
  language?: AppLanguage;
}

/** Validate the original canvas so partially selected routes retain their load. */
export function validateProject(project: LedwallProject, libraries: AppLibraries, options: ValidationOptions = {}): ProjectIssue[] {
  const issues: ProjectIssue[] = [];
  const chosen = options.screenIds && new Set(options.screenIds);
  const models = new Map(libraries.cabinets.map((item) => [item.id, item]));
  const t = (it: string, en: string) => options.language === "en" ? en : it;
  for (const canvas of projectCanvases(project)) {
    const view = canvasProject(project, canvas.id);
    const screens = view.screens.filter((screen) => !chosen || chosen.has(screen.id));
    if (!screens.length) continue;
    const screenIds = new Set(screens.map((screen) => screen.id));
    const selected = view.cabinets.filter((item) => screenIds.has(item.screenId));
    const selectedIds = new Set(selected.map((item) => item.id));
    const knownIds = new Set(view.cabinets.map((item) => item.id));
    const add = (severity: ProjectIssue["severity"], code: string, message: string, screenId?: string, controllerId?: string) =>
      issues.push({ severity, code, message: `${canvas.name}: ${translateText(message, options.language ?? "it")}`, canvasId: canvas.id, screenId, controllerId });
    for (const cabinet of selected) {
      const model = models.get(cabinet.modelId);
      if (!model) add("error", "missing-cabinet-model", t(`Modello cabinet mancante: ${cabinet.modelId}.`, `Missing cabinet model: ${cabinet.modelId}.`), cabinet.screenId);
      else if (![model.pixelWidth, model.pixelHeight, model.widthMm, model.heightMm].every((n) => Number.isFinite(n) && n > 0) ||
          ![cabinet.pixelX, cabinet.pixelY].every(Number.isFinite)) {
        add("error", "invalid-geometry", t(`Geometria cabinet non valida: ${model.name}.`, `Invalid cabinet geometry: ${model.name}.`), cabinet.screenId);
      }
      if (model && options.power !== false && (![model.powerMaxW, model.powerAverageW].every((n) => Number.isFinite(n) && n >= 0) || model.powerAverageW > model.powerMaxW)) {
        add("error", "invalid-cabinet-power", t(`${model.name}: consumi non validi.`, `${model.name}: invalid power ratings.`), cabinet.screenId);
      }
      if (model && options.rigging !== false && (!Number.isFinite(model.weightKg) || model.weightKg < 0)) {
        add("error", "invalid-weight", t(`${model.name}: peso non valido.`, `${model.name}: invalid weight.`), cabinet.screenId);
      }
    }
    for (const screen of screens) {
      const box = calculateScreenPixelBounds(screen, view.cabinets.filter((item) => !item.excludeFromPixelmap), libraries.cabinets);
      if (box.width && (screen.canvasX + box.x < 0 || screen.canvasY + box.y < 0 ||
          screen.canvasX + box.x + box.width > canvas.width || screen.canvasY + box.y + box.height > canvas.height)) {
        add(options.requireCanvasFit ? "error" : "warning", "outside-canvas", t(`${screen.name}: pixel attivi fuori dal canvas.`, `${screen.name}: active pixels are outside the canvas.`), screen.id);
      }
    }
    if (options.wiring !== false) {
      const counts = new Map<string, number>();
      for (const controller of view.controllers) for (const run of controller.portRuns) for (const id of run.cabinetIds) counts.set(id, (counts.get(id) ?? 0) + 1);
      const unwired = selected.filter((item) => !item.excludeFromPixelmap && !counts.has(item.id));
      if (unwired.length) add("error", "unwired-cabinets", t(`${unwired.length} cabinet attivi senza collegamento dati.`, `${unwired.length} active cabinets have no data connection.`));
      if (selected.some((item) => (counts.get(item.id) ?? 0) > 1)) add("error", "duplicate-data", t("Cabinet assegnati a più percorsi/controller.", "Cabinets are assigned to multiple routes/controllers."));
      if (selected.some((item) => item.excludeFromPixelmap && counts.has(item.id))) add("warning", "excluded-wired", t("Cabinet esclusi dalla pixelmap ancora collegati ai dati.", "Cabinets excluded from the pixelmap still have data assignments."));
      for (const controller of view.controllers) {
        if (!controller.portRuns.some((run) => run.cabinetIds.some((id) => selectedIds.has(id)))) continue;
        const model = libraries.controllers.find((item) => item.id === controller.modelId);
        if (!model) { add("error", "missing-controller-model", t(`Modello controller mancante: ${controller.name}.`, `Missing controller model: ${controller.name}.`), undefined, controller.id); continue; }
        const capacity = calculateControllerCapacity(model, controller, controllerCabinetModels(view, libraries, controller));
        for (const warning of capacity.warnings) add(capacity.valid ? "warning" : "error", "controller-mode", `${controller.name}: ${warning}`, undefined, controller.id);
        const metrics = calculatePortMetrics(view, libraries, controller);
        for (const metric of metrics) {
          if (!metric.run.cabinetIds.some((id) => selectedIds.has(id))) continue;
          if (!metric.valid) add("error", "port-invalid", `${controller.name} / P-${metric.run.portNumber}: ${metric.errors.join(" ") || t("capacità porta superata.", "port capacity exceeded.")}`, undefined, controller.id);
          for (const warning of metric.warnings) add("warning", "receiver-reference", `${controller.name} / P-${metric.run.portNumber}: ${warning}`, undefined, controller.id);
          if (controller.mode.redundancy && metric.run.backupPortNumber === undefined && !metric.run.backupControllerName) add("warning", "missing-backup", t(`${controller.name} / P-${metric.run.portNumber}: backup non definito.`, `${controller.name} / P-${metric.run.portNumber}: no backup defined.`), undefined, controller.id);
        }
        if (metrics.reduce((sum, metric) => sum + metric.loadingPixels, 0) > capacity.totalCapacityPixels) add("error", "controller-overload", t(`${controller.name}: capacità totale superata.`, `${controller.name}: total capacity exceeded.`), undefined, controller.id);
        const connected = new Set(controller.portRuns.flatMap((run) => run.cabinetIds));
        const bounds = view.screens.map((screen) => ({ screen, box: calculateScreenPixelBounds(screen, view.cabinets.filter((cabinet) => connected.has(cabinet.id)), libraries.cabinets) })).filter(({ box }) => box.width > 0);
        if (bounds.length) {
          const width = Math.max(...bounds.map(({ screen, box }) => screen.canvasX + box.x + box.width)) - Math.min(...bounds.map(({ screen, box }) => screen.canvasX + box.x));
          const height = Math.max(...bounds.map(({ screen, box }) => screen.canvasY + box.y + box.height)) - Math.min(...bounds.map(({ screen, box }) => screen.canvasY + box.y));
          if (width > model.maxWidthPixels || height > model.maxHeightPixels) add("error", "controller-span", t(`${controller.name}: ingombro oltre i limiti di uscita.`, `${controller.name}: layout exceeds output dimensions.`), undefined, controller.id);
        }
      }
    }
    if (options.power !== false) {
      const settings = view.electrical;
      if (![settings.voltageV, settings.breakerA, settings.utilizationPercent].every((n) => Number.isFinite(n) && n > 0) || settings.utilizationPercent > 100) add("error", "invalid-power-settings", t("Parametri monofase non validi.", "Invalid single-phase settings."));
      const assigned = view.powerLines.flatMap((line) => line.cabinetIds);
      const powerCounts = new Map<string, number>();
      for (const id of assigned) powerCounts.set(id, (powerCounts.get(id) ?? 0) + 1);
      const unpowered = selected.filter((item) => !item.excludeFromPixelmap && !powerCounts.has(item.id));
      if (unpowered.length) add("error", "unpowered-cabinets", t(`${unpowered.length} cabinet attivi senza linea elettrica.`, `${unpowered.length} active cabinets have no power circuit.`));
      if (selected.some((item) => (powerCounts.get(item.id) ?? 0) > 1)) add("error", "duplicate-power", t("Cabinet assegnati a più linee elettriche.", "Cabinets are assigned to multiple power circuits."));
      for (const metric of calculatePowerLineMetrics(view, libraries)) {
        if (!metric.line.cabinetIds.some((id) => selectedIds.has(id))) continue;
        if (!Number.isInteger(metric.line.lineNumber) || metric.line.lineNumber < 1 ||
            view.powerLines.filter((line) => line.lineNumber === metric.line.lineNumber).length > 1) add("error", "invalid-power-number", t(`L-${metric.line.lineNumber}: numero linea non valido o duplicato.`, `L-${metric.line.lineNumber}: invalid or duplicate circuit number.`));
        if (!metric.valid) add("error", "power-overload", t(`L-${metric.line.lineNumber}: limite monofase superato.`, `L-${metric.line.lineNumber}: single-phase circuit limit exceeded.`));
        if (metric.line.cabinetIds.some((id) => !knownIds.has(id))) add("error", "missing-power-cabinet", t(`L-${metric.line.lineNumber}: riferimenti a cabinet mancanti.`, `L-${metric.line.lineNumber}: missing cabinet references.`));
      }
      if (selected.some((item) => (models.get(item.modelId)?.powerMaxW ?? 0) <= 0)) add("warning", "unknown-power", t("Consumo massimo non compilato per alcuni cabinet.", "Some cabinet maximum power values are missing."));
    }
    if (options.rigging !== false) {
      if (Object.values(view.rigging).some((value) => !Number.isFinite(value) || value < 0)) add("error", "invalid-rigging-settings", t("Parametri peso/rigging non validi.", "Invalid weight/rigging settings."));
      for (const metric of calculateFlybarMetrics(view, libraries)) {
        if (!metric.flybar.cabinetIds.some((id) => selectedIds.has(id))) continue;
        if (!metric.valid) add("error", "flybar-overload", t(`${metric.flybar.label}: portata flybar mancante o superata.`, `${metric.flybar.label}: flybar capacity is missing or exceeded.`));
        if (metric.model && !metric.model.supportedModes.includes(metric.flybar.mode)) add("error", "flybar-mode", t(`${metric.flybar.label}: installazione non prevista dal modello.`, `${metric.flybar.label}: installation mode is not supported by this model.`));
      }
      for (const screen of screens) {
        const riggingIds = [...screen.suspensionPoints, ...screen.supportPlates, ...screen.flybars].flatMap((item) => item.cabinetIds);
        if (riggingIds.some((id) => !knownIds.has(id))) add("error", "missing-rigging-cabinet", t(`${screen.name}: riferimenti rigging a cabinet mancanti.`, `${screen.name}: rigging references missing cabinets.`), screen.id);
      }
      if (selected.some((item) => (models.get(item.modelId)?.weightKg ?? 0) <= 0)) add("warning", "unknown-weight", t("Peso non compilato per alcuni cabinet.", "Some cabinet weights are missing."));
    }
  }
  return issues.filter((issue, index) => issues.findIndex((other) => other.message === issue.message && other.severity === issue.severity) === index);
}
