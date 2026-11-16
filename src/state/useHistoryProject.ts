import { useCallback, useRef, useState } from "react";
import type { LedwallProject } from "../domain/types";

interface HistoryState {
  past: LedwallProject[];
  present: LedwallProject;
  future: LedwallProject[];
  grouped: boolean;
}

export function useHistoryProject(initialProject: LedwallProject | (() => LedwallProject)) {
  const [history, setHistory] = useState<HistoryState>(() => ({
    past: [],
    present: typeof initialProject === "function" ? initialProject() : initialProject,
    future: [],
    grouped: false,
  }));
  const grouping = useRef(false);
  const beginGroup = useCallback(() => { grouping.current = true; }, []);
  const endGroup = useCallback(() => {
    grouping.current = false;
    setHistory((current) => current.grouped ? { ...current, grouped: false } : current);
  }, []);

  const commit = useCallback((update: (project: LedwallProject) => LedwallProject) => {
    const group = grouping.current;
    setHistory((current) => {
      const next = update(current.present);
      if (next === current.present) return current;
      return {
        past: group && current.grouped ? current.past : [...current.past.slice(-49), current.present],
        present: { ...next, updatedAt: new Date().toISOString() },
        future: [],
        grouped: group,
      };
    });
  }, []);

  const replace = useCallback((project: LedwallProject) => {
    grouping.current = false;
    setHistory({ past: [], present: project, future: [], grouped: false });
  }, []);

  const undo = useCallback(() => {
    grouping.current = false;
    setHistory((current) => {
      const previous = current.past.at(-1);
      if (!previous) return current;
      return {
        past: current.past.slice(0, -1),
        present: previous,
        future: [current.present, ...current.future],
        grouped: false,
      };
    });
  }, []);

  const redo = useCallback(() => {
    grouping.current = false;
    setHistory((current) => {
      const next = current.future[0];
      if (!next) return current;
      return {
        past: [...current.past, current.present],
        present: next,
        future: current.future.slice(1),
        grouped: false,
      };
    });
  }, []);

  return {
    project: history.present,
    commit,
    replace,
    undo,
    redo,
    beginGroup,
    endGroup,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  };
}

