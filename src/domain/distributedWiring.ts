import { withoutCabinets } from "./cabinetReferences";
import { orderCabinetsByPattern } from "./cablingPatterns";
import { calculateControllerCapacity, calculatePortLoad, calculatePortMetrics, controllerCabinetModels } from "./capacity";
import { cabinetPixelSize } from "./geometry";
import { createId } from "./id";
import { mergeAutomaticPortRuns } from "./wiring";
import type { AppLibraries, CabinetInstance, CabinetModel, ControllerInstance, ControllerModel, LedwallProject, PortRun } from "./types";

interface Bounds { minX: number; minY: number; maxX: number; maxY: number }
interface Group { cabinets: CabinetInstance[]; loadingPixels: number }
interface Plan {
  controller: ControllerInstance;
  model?: ControllerModel;
  models: CabinetModel[];
  retained: PortRun[];
  freePorts: number;
  groups: Group[];
  loadingPixels: number;
  bounds: Bounds;
  blocked: boolean;
}

export interface DistributedWiringResult {
  project: LedwallProject;
  warnings: string[];
  controllerCount: number;
  portCount: number;
  error?: string;
}

/** Plan a single canvas atomically, retaining the wiring of unselected screens. */
export function createDistributedAutoWiring(
  project: LedwallProject, libraries: AppLibraries, screenIds: string[],
): DistributedWiringResult {
  const chosen = new Set(screenIds);
  const targets = project.cabinets.filter((cabinet) => chosen.has(cabinet.screenId));
  const targetIds = new Set(targets.map((cabinet) => cabinet.id));
  // Order the complete screen once: reordering a subset would change serpentine parity.
  const ordered = project.screens.filter((screen) => chosen.has(screen.id)).flatMap((screen) =>
    orderCabinetsByPattern(targets.filter((cabinet) => cabinet.screenId === screen.id && !cabinet.excludeFromPixelmap),
      screen.dataPattern ?? "columns-tl"));
  const failure = (error: string): DistributedWiringResult => ({ project, warnings: [], controllerCount: 0, portCount: 0, error });
  const insufficient = "Cablaggio non generato: porte, capacità, dimensioni o compatibilità delle sending card del canvas insufficienti. Il cablaggio esistente è stato mantenuto.";
  if (!ordered.length) return failure("Gli schermi selezionati non contengono cabinet attivi.");

  const modelById = new Map(libraries.cabinets.map((model) => [model.id, model]));
  const cabinetById = new Map(project.cabinets.map((cabinet) => [cabinet.id, cabinet]));
  const offsets = new Map(project.screens.map((screen) => [screen.id, { x: screen.canvasX, y: screen.canvasY }]));
  const emptyBounds = (): Bounds => ({ minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
  function extendBounds(bounds: Bounds, cabinet: CabinetInstance): Bounds {
    const model = modelById.get(cabinet.modelId)!;
    const size = cabinetPixelSize(cabinet, model);
    const offset = offsets.get(cabinet.screenId)!;
    const x = offset.x + cabinet.pixelX;
    const y = offset.y + cabinet.pixelY;
    return { minX: Math.min(bounds.minX, x), minY: Math.min(bounds.minY, y),
      maxX: Math.max(bounds.maxX, x + size.width), maxY: Math.max(bounds.maxY, y + size.height) };
  }
  if (ordered.some((cabinet) => !modelById.has(cabinet.modelId) || !offsets.has(cabinet.screenId) ||
      !Number.isFinite(cabinet.pixelX) || !Number.isFinite(cabinet.pixelY))) {
    return failure("Cablaggio non generato: verificare i limiti del cabinet e della receiving card.");
  }

  const initial: Plan[] = project.controllers.map((original) => {
    const retained = withoutCabinets(original.portRuns, targetIds);
    const controller = { ...original, portRuns: retained };
    const model = libraries.controllers.find((item) => item.id === controller.modelId);
    const metrics = calculatePortMetrics(project, libraries, controller);
    const models = controllerCabinetModels(project, libraries, controller);
    const reserved = new Set(retained.flatMap((run) => controller.mode.redundancy && run.backupPortNumber !== undefined
      ? [run.portNumber, run.backupPortNumber] : [run.portNumber]));
    const ports = model && Number.isInteger(model.ethernetPorts) && model.ethernetPorts > 0 ? model.ethernetPorts : 0;
    let bounds = emptyBounds();
    for (const id of retained.flatMap((run) => run.cabinetIds)) {
      const cabinet = cabinetById.get(id);
      if (cabinet && modelById.has(cabinet.modelId) && offsets.has(cabinet.screenId)) bounds = extendBounds(bounds, cabinet);
    }
    return { controller, model, models, retained,
      freePorts: Array.from({ length: ports }, (_, index) => index + 1).filter((port) => !reserved.has(port)).length,
      groups: [], loadingPixels: metrics.reduce((sum, metric) => sum + metric.loadingPixels, 0), bounds,
      blocked: !model || metrics.some((metric) => !metric.valid) };
  });

  function append(plan: Plan, cabinet: CabinetInstance, utilizationLimit: number): boolean {
    const sender = plan.model;
    if (!sender || plan.blocked) return false;
    const cabinetModel = modelById.get(cabinet.modelId)!;
    const models = plan.models.some((model) => model.id === cabinetModel.id) ? plan.models : [...plan.models, cabinetModel];
    const capacity = calculateControllerCapacity(sender, plan.controller, models);
    if (!capacity.valid) return false;
    const bounds = extendBounds(plan.bounds, cabinet);
    if (Math.ceil(bounds.maxX - bounds.minX) > sender.maxWidthPixels || Math.ceil(bounds.maxY - bounds.minY) > sender.maxHeightPixels) return false;
    const last = plan.groups.at(-1);
    // Try extending the current port first, then a new port. A new rectangle can
    // also avoid a virtual-tail increase that would exceed the device total.
    for (const extend of [true, false]) {
      if (extend ? !last || last.cabinets[0].screenId !== cabinet.screenId : plan.groups.length >= plan.freePorts) continue;
      const cabinets = extend ? [...last!.cabinets, cabinet] : [cabinet];
      const load = calculatePortLoad(cabinets, modelById, sender, plan.controller, offsets);
      const total = plan.loadingPixels - (extend ? last!.loadingPixels : 0) + load.loadingPixels;
      if (load.errors.length || load.loadingPixels > load.capacityPixels || total > capacity.totalCapacityPixels * utilizationLimit + 1e-6) continue;
      const group = { cabinets, loadingPixels: load.loadingPixels };
      if (extend) plan.groups[plan.groups.length - 1] = group;
      else plan.groups.push(group);
      plan.loadingPixels = total;
      plan.models = models;
      plan.bounds = bounds;
      return true;
    }
    return false;
  }

  function allocate(utilizationLimit: number): Plan[] | undefined {
    const plans = initial.map((plan) => ({ ...plan, groups: [] as Group[] }));
    let cursor = 0;
    for (const plan of plans) {
      while (cursor < ordered.length && append(plan, ordered[cursor], utilizationLimit)) cursor++;
    }
    return cursor === ordered.length ? plans : undefined;
  }

  let best = allocate(1);
  if (!best) return failure(insufficient);
  // Lower the shared utilization ceiling to balance contiguous portions between
  // devices, including their retained loads. Always keep a complete valid plan.
  let low = 0;
  let high = 1;
  for (let iteration = 0; iteration < 16; iteration++) {
    const middle = (low + high) / 2;
    const candidate = allocate(middle);
    if (candidate) { best = candidate; high = middle; }
    else low = middle;
  }

  const warnings = new Set<string>();
  let controllerCount = 0;
  let portCount = 0;
  const controllers: ControllerInstance[] = [];
  for (const plan of best) {
    if (!plan.groups.length) { controllers.push(plan.controller); continue; }
    controllerCount++;
    portCount += plan.groups.length;
    const generated = plan.groups.map((group) => ({ id: createId("port-run"), portNumber: 0,
      cabinetIds: group.cabinets.map((cabinet) => cabinet.id), color: "" }));
    const newIds = new Set(generated.map((run) => run.id));
    const merged = mergeAutomaticPortRuns(plan.retained, targetIds, generated, plan.model!.ethernetPorts,
      plan.controller.mode.redundancy, "");
    if (merged.error) return failure(insufficient);
    // All participating devices carry primary data; none is implicitly a spare.
    const portRuns = merged.runs.map((run) => newIds.has(run.id) ? { ...run,
      backupPortNumber: plan.model!.capabilities.portBackup ? run.backupPortNumber : undefined,
      backupControllerName: undefined } : run);
    const controller = { ...plan.controller, portRuns };
    const capacity = calculateControllerCapacity(plan.model!, controller, plan.models);
    const metrics = calculatePortMetrics(project, libraries, controller);
    if (metrics.some((metric) => newIds.has(metric.run.id) && !metric.valid) ||
        metrics.reduce((sum, metric) => sum + metric.loadingPixels, 0) > capacity.totalCapacityPixels) return failure(insufficient);
    capacity.warnings.forEach((warning) => warnings.add(warning));
    metrics.forEach((metric) => {
      if (newIds.has(metric.run.id)) metric.warnings.forEach((warning) => warnings.add(warning));
    });
    if (controller.mode.redundancy && portRuns.some((run) => newIds.has(run.id) && run.backupPortNumber === undefined)) {
      warnings.add("Porte insufficienti per un backup interno completo; prevedere una sending card di riserva.");
    }
    controllers.push(controller);
  }
  return { project: { ...project, controllers }, warnings: [...warnings], controllerCount, portCount };
}
