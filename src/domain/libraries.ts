import { LEGACY_CONTROLLER_DEFAULTS } from "../data/legacyControllerDefaults";
import type { AppLibraries, ControllerModel } from "./types";

export function mergeBundledLibraryAdditions(
  bundled: AppLibraries,
  stored: AppLibraries,
): AppLibraries {
  return {
    cabinets: mergeById(bundled.cabinets, stored.cabinets),
    controllers: mergeById(bundled.controllers, stored.controllers).map((model) =>
      upgradeControllerSpecification(model, bundled.controllers.find((item) => item.id === model.id)),
    ),
    flybars: mergeById(bundled.flybars, stored.flybars),
    accessories: mergeById(bundled.accessories, stored.accessories),
  };
}

export function upgradeControllerSpecification(stored: ControllerModel, bundled?: ControllerModel): ControllerModel {
  if (!bundled || stored.family !== bundled.family) return stored;
  const next: ControllerModel = { ...bundled, ...stored, loading: stored.loading ?? bundled.loading,
    specificationRevision: stored.specificationRevision ?? bundled.specificationRevision,
    capabilities: { ...bundled.capabilities, ...stored.capabilities } };
  // A saved profile already containing this specification revision was migrated or
  // intentionally edited with the new format. Do not replay old corrections.
  if (stored.specificationRevision === bundled.specificationRevision && stored.specificationRevision !== undefined) return next;
  const previous = LEGACY_CONTROLLER_DEFAULTS[stored.id];
  if (!previous) return next;
  for (const key of Object.keys(previous) as (keyof typeof previous)[]) {
    if (key === "capabilities") {
      for (const field of Object.keys(previous.capabilities ?? {}) as (keyof ControllerModel["capabilities"])[]) {
        if (JSON.stringify(stored.capabilities[field]) === JSON.stringify(previous.capabilities?.[field])) {
          Object.assign(next.capabilities, { [field]: structuredClone(bundled.capabilities[field]) });
        }
      }
    } else if (JSON.stringify(stored[key]) === JSON.stringify(previous[key])) {
      Object.assign(next, { [key]: bundled[key] });
    }
  }
  return next;
}

export function mergeById<T extends { id: string }>(bundled: T[], stored: T[]): T[] {
  const storedIds = new Set(stored.map((item) => item.id));
  return [...stored, ...bundled.filter((item) => !storedIds.has(item.id))];
}

