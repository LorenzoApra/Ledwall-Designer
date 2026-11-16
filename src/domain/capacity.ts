import type {
  AppLibraries,
  CapacityResult,
  ControllerInstance,
  ControllerModel,
  LedwallProject,
  PortMetrics,
} from "./types";
import { cabinetPixelCount, cabinetPixelSize } from "./geometry";
import type { CabinetInstance, CabinetModel } from "./types";
import { effectiveBitDepth, supportsOptimizedCoex10Bit, validateReceivingCard } from "./receivingCards";

export interface PixelLoad {
  actualPixels: number;
  loadingPixels: number;
  virtualPixels: number;
  widthPixels: number;
  heightPixels: number;
}

export function calculateControllerCapacity(
  model: ControllerModel,
  controller: ControllerInstance,
  cabinetModels: CabinetModel[] = [],
): CapacityResult {
  const warnings: string[] = [];
  const mode = controller.mode;
  let valid = true;

  if (!model.capabilities.frameRates.includes(mode.frameRate)) {
    warnings.push(`${model.name}: ${mode.frameRate} Hz non e elencato tra i frame rate supportati.`);
  }
  if (!model.capabilities.bitDepths.includes(mode.bitDepth)) {
    warnings.push(`${model.name}: profondita ${mode.bitDepth} bit non supportata dal profilo.`);
    valid = false;
  }
  if (mode.hdr && !model.capabilities.hdr) {
    warnings.push(`${model.name}: HDR non supportato.`);
    valid = false;
  }
  if (mode.threeD && !model.capabilities.threeD) {
    warnings.push(`${model.name}: 3D non supportato.`);
    valid = false;
  }
  if (mode.lowLatency && !model.capabilities.lowLatency) {
    warnings.push(`${model.name}: low latency non supportata.`);
    valid = false;
  }
  if (mode.redundancy && !model.capabilities.portBackup) {
    warnings.push(`${model.name}: backup di porta non supportato.`);
  }

  if (!Number.isFinite(mode.frameRate) || mode.frameRate <= 0 ||
      !Number.isFinite(mode.safetyMarginPercent) || mode.safetyMarginPercent < 0 || mode.safetyMarginPercent > 100) {
    warnings.push(`${model.name}: frame rate o margine di sicurezza non valido.`);
    return { portCapacityPixels: 0, totalCapacityPixels: 0, warnings, valid: false };
  }
  if (model.loading && mode.threeD && mode.lowLatency) {
    warnings.push(`${model.name}: 3D e low latency non possono essere attivi insieme.`);
    valid = false;
  }
  const bitDepth = effectiveBitDepth(controller);
  let pixelsPerSecond = bitDepth > 8
    ? model.bandwidthPixelsPerSecondHighBit
    : model.bandwidthPixelsPerSecond8Bit;
  if (model.loading && bitDepth === 10 && supportsOptimizedCoex10Bit(cabinetModels)) {
    pixelsPerSecond = model.loading.optimized10BitPixelsPerSecond;
  }
  if (!Number.isFinite(pixelsPerSecond) || pixelsPerSecond <= 0 ||
      !Number.isInteger(model.ethernetPorts) || model.ethernetPorts < 1 ||
      !Number.isFinite(model.totalCapacityPixels) || model.totalCapacityPixels <= 0) {
    warnings.push(`${model.name}: profilo di capacità non valido.`);
    valid = false;
  }
  const threeDFactor = mode.threeD ? 0.5 : 1;
  const safetyFactor = Math.max(0, Math.min(1, 1 - mode.safetyMarginPercent / 100));
  const rawPortCapacity = (pixelsPerSecond / mode.frameRate) * threeDFactor;
  const portCapacityPixels = valid ? Math.floor(rawPortCapacity * safetyFactor) : 0;
  const someOptimized = model.loading && bitDepth === 10 && cabinetModels.some((cabinet) => supportsOptimizedCoex10Bit([cabinet]));
  const totalPortBandwidth = someOptimized ? Math.max(pixelsPerSecond, model.loading!.optimized10BitPixelsPerSecond) : pixelsPerSecond;
  const totalByPorts = totalPortBandwidth / mode.frameRate * threeDFactor * model.ethernetPorts;
  const totalAtReferenceRate = (bitDepth === 10 ? (someOptimized ? model.loading?.totalCapacityOptimized10Bit : model.loading?.totalCapacity10Bit)
    : bitDepth === 12 ? model.loading?.totalCapacity12Bit : undefined) ?? model.totalCapacityPixels;
  // Never increase advertised device capacity at lower frame rates without a
  // documented device-mode table. At high rates also respect its pixel clock.
  const deviceRateFactor = model.loading ? Math.min(1, model.loading.referenceFrameRate / mode.frameRate) : 1;
  const totalBase = totalAtReferenceRate * threeDFactor * deviceRateFactor;
  const totalCapacityPixels = valid ? Math.floor(Math.min(totalBase, totalByPorts) * safetyFactor) : 0;

  if (mode.hdr && mode.bitDepth === 8) {
    warnings.push("HDR usa internamente il profilo di capacita 10/12 bit anche se e selezionato 8 bit.");
  }
  if (mode.lowLatency) {
    warnings.push("Low latency: verificare il vincolo di caricamento verticale previsto da NovaStar.");
  }

  return { portCapacityPixels, totalCapacityPixels, warnings, valid };
}

/** Shared by manual-port validation and automatic splitting. */
export function calculatePortLoad(
  cabinets: CabinetInstance[], modelById: Map<string, CabinetModel>,
  sender: ControllerModel, controller: ControllerInstance,
  screenOffsets?: Map<string, { x: number; y: number }>,
): PixelLoad & { capacityPixels: number; warnings: string[]; errors: string[] } {
  const models = [...new Set(cabinets.map((cabinet) => cabinet.modelId))]
    .flatMap((id) => modelById.get(id) ? [modelById.get(id)!] : []);
  const capacity = calculateControllerCapacity(sender, controller, models);
  const load = calculateCabinetGroupPixelLoad(cabinets, modelById, usesNovaLctVirtualTail(sender), screenOffsets);
  const warnings: string[] = [];
  const errors = capacity.valid ? [] : [...capacity.warnings];
  if (models.some((model) => !Number.isSafeInteger(model.pixelWidth) || model.pixelWidth < 1 ||
      !Number.isSafeInteger(model.pixelHeight) || model.pixelHeight < 1)) {
    errors.push("Risoluzione cabinet non valida.");
  }
  for (const model of models) {
    const result = validateReceivingCard(model, sender, controller);
    warnings.push(...result.warnings);
    errors.push(...result.errors);
  }
  if (cabinets.some((cabinet) => !modelById.has(cabinet.modelId))) {
    errors.push("Modello cabinet non trovato: carico porta incompleto.");
  }
  if (sender.loading) {
    const minimumWidth = sender.loading.minRectangleWidthPixels;
    // Conservatively treat each cabinet as a rectangular load area. Adjacent
    // narrow areas may be optimized differently by VMP/firmware.
    const padding = cabinets.reduce((sum, cabinet) => {
      const model = modelById.get(cabinet.modelId);
      if (!model) return sum;
      const size = cabinetPixelSize(cabinet, model);
      return sum + Math.max(0, minimumWidth - size.width) * size.height;
    }, 0);
    load.loadingPixels += padding;
    load.virtualPixels += padding;
    if (padding > 0) warnings.push(`COEX: inclusi ${padding} px di riserva per aree larghe meno di ${minimumWidth} px (stima conservativa per cabinet).`);
    if (cabinets.length > sender.loading.maxReceivingCardsPerPort) {
      errors.push(`Superato il limite di ${sender.loading.maxReceivingCardsPerPort} receiving card per porta (ipotesi: una per cabinet).`);
    }
  }
  return { ...load, capacityPixels: capacity.portCapacityPixels, warnings: [...new Set(warnings)], errors: [...new Set(errors)] };
}

export function calculatePortMetrics(
  project: LedwallProject,
  libraries: AppLibraries,
  controller: ControllerInstance,
): PortMetrics[] {
  const model = libraries.controllers.find((item) => item.id === controller.modelId);
  if (!model) return [];
  const cabinetById = new Map(project.cabinets.map((cabinet) => [cabinet.id, cabinet]));
  const modelById = new Map(libraries.cabinets.map((item) => [item.id, item]));
  const screenOffsetById = new Map(project.screens.map((screen) => [
    screen.id,
    { x: screen.canvasX, y: screen.canvasY },
  ]));
  const virtualTailApplied = usesNovaLctVirtualTail(model);
  const mainPorts = controller.portRuns.map((run) => run.portNumber);
  const backups = controller.mode.redundancy ? controller.portRuns.flatMap((run) =>
    run.backupPortNumber === undefined ? [] : [run.backupPortNumber]) : [];
  const allCabinetIds = controller.portRuns.flatMap((run) => run.cabinetIds);
  const cabinetCounts = new Map<string, number>();
  for (const id of allCabinetIds) cabinetCounts.set(id, (cabinetCounts.get(id) ?? 0) + 1);

  return controller.portRuns.map((run) => {
    const cabinets = run.cabinetIds
      .map((cabinetId) => cabinetById.get(cabinetId))
      .filter((cabinet): cabinet is CabinetInstance => cabinet !== undefined);
    const load = calculatePortLoad(cabinets, modelById, model, controller, screenOffsetById);
    if (cabinets.length !== run.cabinetIds.length) load.errors.push("Il percorso contiene riferimenti a cabinet mancanti.");
    if (!Number.isInteger(run.portNumber) || run.portNumber < 1 || run.portNumber > model.ethernetPorts) {
      load.errors.push(`Porta ${run.portNumber} fuori dai limiti del controller.`);
    }
    if (mainPorts.filter((port) => port === run.portNumber).length > 1 || backups.includes(run.portNumber)) {
      load.errors.push(`Porta ${run.portNumber} assegnata più volte o usata anche come backup.`);
    }
    if (controller.mode.redundancy && run.backupPortNumber !== undefined &&
        (!Number.isInteger(run.backupPortNumber) || run.backupPortNumber < 1 || run.backupPortNumber > model.ethernetPorts ||
         mainPorts.includes(run.backupPortNumber) || backups.filter((port) => port === run.backupPortNumber).length > 1)) {
      load.errors.push(`Backup P-${run.backupPortNumber} non valido o già occupato.`);
    }
    if (run.cabinetIds.some((id) => (cabinetCounts.get(id) ?? 0) > 1)) {
      load.errors.push("Cabinet assegnato più volte nei percorsi dati.");
    }
    if (load.loadingPixels > load.capacityPixels) {
      load.errors.push(`Porta ${run.portNumber}: carico ${load.loadingPixels} px oltre la capacità ${load.capacityPixels} px.`);
    }
    return {
      run,
      pixels: load.actualPixels,
      loadingPixels: load.loadingPixels,
      virtualPixels: load.virtualPixels,
      loadingWidthPixels: load.widthPixels,
      loadingHeightPixels: load.heightPixels,
      virtualTailApplied,
      capacityPixels: load.capacityPixels,
      utilizationPercent:
        load.capacityPixels === 0 ? (load.loadingPixels > 0 ? 100 : 0) : (load.loadingPixels / load.capacityPixels) * 100,
      valid: load.errors.length === 0 && load.loadingPixels <= load.capacityPixels,
      warnings: load.warnings,
      errors: load.errors,
    };
  });
}

export function controllerCabinetModels(project: LedwallProject, libraries: AppLibraries, controller?: ControllerInstance): CabinetModel[] {
  const assigned = controller ? new Set(controller.portRuns.flatMap((run) => run.cabinetIds)) : undefined;
  const ids = new Set(project.cabinets.filter((cabinet) => !cabinet.excludeFromPixelmap && (!assigned || assigned.has(cabinet.id))).map((cabinet) => cabinet.modelId));
  return libraries.cabinets.filter((model) => ids.has(model.id));
}

/** Diagnostics use the same values as the port cards and exported reports. */
export function controllerDiagnostics(project: LedwallProject, libraries: AppLibraries, controller: ControllerInstance): string[] {
  const model = libraries.controllers.find((item) => item.id === controller.modelId);
  if (!model) return ["Modello controller non trovato."];
  const capacity = calculateControllerCapacity(model, controller, controllerCabinetModels(project, libraries, controller));
  const metrics = calculatePortMetrics(project, libraries, controller);
  const warnings = [...capacity.warnings, ...metrics.flatMap((metric) => [...metric.errors, ...metric.warnings])];
  for (const cabinet of controllerCabinetModels(project, libraries, controller)) {
    const validation = validateReceivingCard(cabinet, model, controller);
    warnings.push(...validation.errors, ...validation.warnings);
  }
  if (metrics.reduce((sum, metric) => sum + metric.loadingPixels, 0) > capacity.totalCapacityPixels) {
    warnings.push(`${model.name}: carico totale superiore alla capacità del controller (${capacity.totalCapacityPixels} px).`);
  }
  const assigned = new Set(controller.portRuns.flatMap((run) => run.cabinetIds));
  const models = new Map(libraries.cabinets.map((item) => [item.id, item]));
  const offsets = new Map(project.screens.map((screen) => [screen.id, { x: screen.canvasX, y: screen.canvasY }]));
  const bounds = calculateCabinetGroupPixelLoad(project.cabinets.filter((cabinet) => assigned.has(cabinet.id)), models, false, offsets);
  if (bounds.widthPixels > model.maxWidthPixels || bounds.heightPixels > model.maxHeightPixels) {
    warnings.push(`${model.name}: ingombro ${bounds.widthPixels}×${bounds.heightPixels} px oltre i limiti ${model.maxWidthPixels}×${model.maxHeightPixels} px.`);
  }
  return [...new Set(warnings)];
}

export function usesNovaLctVirtualTail(model: ControllerModel): boolean {
  return model.family === "MSD" || model.family === "MCTRL" || model.family === "VX";
}

export function calculateCabinetGroupPixelLoad(
  cabinets: CabinetInstance[],
  modelById: Map<string, CabinetModel>,
  includeVirtualTail: boolean,
  screenOffsetById?: Map<string, { x: number; y: number }>,
): PixelLoad {
  let actualPixels = 0;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const cabinet of cabinets) {
    const cabinetModel = modelById.get(cabinet.modelId);
    if (!cabinetModel) continue;
    const size = cabinetPixelSize(cabinet, cabinetModel);
    const offset = screenOffsetById?.get(cabinet.screenId) ?? { x: 0, y: 0 };
    const x = offset.x + cabinet.pixelX;
    const y = offset.y + cabinet.pixelY;
    actualPixels += cabinetPixelCount(cabinetModel);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + size.width);
    maxY = Math.max(maxY, y + size.height);
  }

  if (!Number.isFinite(minX)) {
    return { actualPixels: 0, loadingPixels: 0, virtualPixels: 0, widthPixels: 0, heightPixels: 0 };
  }
  const widthPixels = Math.max(0, Math.ceil(maxX - minX));
  const heightPixels = Math.max(0, Math.ceil(maxY - minY));
  const boundingPixels = widthPixels * heightPixels;
  const loadingPixels = includeVirtualTail ? Math.max(actualPixels, boundingPixels) : actualPixels;
  return {
    actualPixels,
    loadingPixels,
    virtualPixels: Math.max(0, loadingPixels - actualPixels),
    widthPixels,
    heightPixels,
  };
}
