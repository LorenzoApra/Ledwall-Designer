import { useEffect, useRef } from "react";
import { portableProject } from "../domain/projectLibraries";
import { parseProject } from "../platform/files";
import type { AppLibraries, LedwallProject } from "../domain/types";

const KEY = "ledwall-designer:recovery:v1";
export interface Recovery { project: LedwallProject; filePath?: string; savedAt: string }

export function readRecovery(): Recovery | undefined {
  try {
    const value = localStorage.getItem(KEY);
    if (!value) return undefined;
    const raw = JSON.parse(value) as Recovery;
    return { project: parseProject(JSON.stringify(raw.project)), filePath: raw.filePath, savedAt: raw.savedAt };
  } catch { return undefined; }
}

export function writeRecovery(project: LedwallProject, libraries: AppLibraries, filePath?: string): void {
  localStorage.setItem(KEY, JSON.stringify({ project: portableProject(project, libraries), filePath, savedAt: new Date().toISOString() }));
}

export function clearRecovery(): void { localStorage.removeItem(KEY); }

/** Recovery never overwrites the user's .lwd file. Flush also on page teardown. */
export function useProjectRecovery(project: LedwallProject, libraries: AppLibraries, dirty: boolean, ready: boolean,
  filePath: string | undefined, onFailure: (message: string) => void) {
  const latest = useRef({ project, libraries, dirty, ready, filePath, onFailure });
  const suspended = useRef(false);
  latest.current = { project, libraries, dirty, ready, filePath, onFailure };
  const persist = () => {
    const state = latest.current;
    if (suspended.current || !state.ready || !state.dirty) return;
    try { writeRecovery(state.project, state.libraries, state.filePath); }
    catch { state.onFailure("Salvataggio di recupero non riuscito: salva il progetto su file."); }
  };
  useEffect(() => {
    if (!ready) return;
    if (!dirty) { try { clearRecovery(); } catch { /* A later write can retry. */ } return; }
    const timer = window.setTimeout(persist, 1500);
    return () => window.clearTimeout(timer);
  }, [project, libraries, dirty, ready, filePath]);
  useEffect(() => {
    const onHidden = () => { if (document.visibilityState === "hidden") persist(); };
    window.addEventListener("pagehide", persist);
    window.addEventListener("beforeunload", persist);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      window.removeEventListener("pagehide", persist);
      window.removeEventListener("beforeunload", persist);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, []);
  return {
    discard: () => { suspended.current = true; try { clearRecovery(); } catch { /* Nothing to restore if storage is unavailable. */ } },
    resume: () => { suspended.current = false; },
  };
}
