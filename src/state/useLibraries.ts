import { useCallback, useState } from "react";
import { DEFAULT_LIBRARIES } from "../data/defaultLibraries";
import bundledLibraryCsv from "../data/ledwall-library.csv?raw";
import { parseLibraryCsv } from "../domain/libraryCsv";
import type { AppLibraries } from "../domain/types";

import { mergeBundledLibraryAdditions } from "../domain/libraries";
export { mergeBundledLibraryAdditions } from "../domain/libraries";

const STORAGE_KEY = "ledwall-designer:libraries:v1";
const BUNDLED_LIBRARIES = parseLibraryCsv(bundledLibraryCsv, DEFAULT_LIBRARIES).libraries;

function readLibraries(): AppLibraries {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return structuredClone(BUNDLED_LIBRARIES);
    const parsed = JSON.parse(stored) as AppLibraries;
    if (!Array.isArray(parsed.cabinets) || !Array.isArray(parsed.controllers)) {
      return structuredClone(BUNDLED_LIBRARIES);
    }
    return mergeBundledLibraryAdditions(BUNDLED_LIBRARIES, {
      ...parsed,
      flybars: Array.isArray(parsed.flybars) ? parsed.flybars : structuredClone(BUNDLED_LIBRARIES.flybars),
      accessories: Array.isArray(parsed.accessories) ? parsed.accessories : structuredClone(BUNDLED_LIBRARIES.accessories),
    });
  } catch {
    return structuredClone(BUNDLED_LIBRARIES);
  }
}

export function useLibraries() {
  const [libraries, setLibrariesState] = useState<AppLibraries>(readLibraries);

  const setLibraries = useCallback((next: AppLibraries) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setLibrariesState(next);
  }, []);

  const resetLibraries = useCallback(() => {
    const defaults = structuredClone(BUNDLED_LIBRARIES);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(defaults));
    setLibrariesState(defaults);
  }, []);

  return { libraries, setLibraries, resetLibraries, defaults: BUNDLED_LIBRARIES };
}
