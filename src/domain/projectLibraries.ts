import { mergeById } from "./libraries";
import type { AppLibraries, LedwallProject } from "./types";

/** Project snapshots take precedence without replacing the installation library. */
export function projectLibraries(installation: AppLibraries, embedded?: AppLibraries): AppLibraries {
  if (!embedded) return installation;
  return {
    cabinets: mergeById(installation.cabinets, embedded.cabinets),
    controllers: mergeById(installation.controllers, embedded.controllers),
    flybars: mergeById(installation.flybars, embedded.flybars),
    accessories: mergeById(installation.accessories, embedded.accessories),
  };
}

export function portableProject(project: LedwallProject, libraries: AppLibraries): LedwallProject {
  // Keep unused custom entries too: editing a model before placing its first
  // cabinet must not lose it on save/reopen or automatic recovery.
  return { ...project, libraries: structuredClone(libraries) };
}
