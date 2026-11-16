// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHistoryProject } from "./useHistoryProject";
import { readRecovery, useProjectRecovery, writeRecovery } from "./useProjectRecovery";
import { createDefaultProject } from "../data/defaultProject";
import { DEFAULT_LIBRARIES } from "../data/defaultLibraries";

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
    clear: () => values.clear(),
  });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("undo transactions", () => {
  it("undoes many drag updates once and preserves separate following edits", () => {
    const initial = createDefaultProject();
    const { result } = renderHook(() => useHistoryProject(initial));
    act(() => {
      result.current.beginGroup();
      for (let x = 1; x <= 80; x++) result.current.commit((project) => ({ ...project, canvasWidth: 3840 + x }));
      result.current.endGroup();
    });
    expect(result.current.project.canvasWidth).toBe(3920);
    act(() => result.current.commit((project) => ({ ...project, canvasHeight: 1080 })));
    act(() => result.current.undo());
    expect(result.current.project.canvasWidth).toBe(3920);
    expect(result.current.project.canvasHeight).toBe(2160);
    act(() => result.current.undo());
    expect(result.current.project).toBe(initial);
    act(() => result.current.redo());
    expect(result.current.project.canvasWidth).toBe(3920);
    expect(result.current.canRedo).toBe(true);
  });

  it("does not create history for a click without a move", () => {
    const { result } = renderHook(() => useHistoryProject(createDefaultProject));
    act(() => { result.current.beginGroup(); result.current.endGroup(); });
    expect(result.current.canUndo).toBe(false);
  });
});

describe("automatic recovery", () => {
  it("saves a recoverable portable snapshot after editing and clears it after explicit save", () => {
    vi.useFakeTimers();
    const project = createDefaultProject();
    const failure = vi.fn();
    const { rerender } = renderHook(({ dirty }) => useProjectRecovery(project, DEFAULT_LIBRARIES, dirty, true, "/show.lwd", failure), { initialProps: { dirty: true } });
    act(() => vi.advanceTimersByTime(1500));
    expect(readRecovery()).toMatchObject({ filePath: "/show.lwd", project: { id: project.id } });
    expect(readRecovery()?.project.libraries?.controllers).toHaveLength(DEFAULT_LIBRARIES.controllers.length);
    rerender({ dirty: false });
    expect(readRecovery()).toBeUndefined();
    expect(failure).not.toHaveBeenCalled();
  });

  it("flushes on teardown and does not restore work explicitly discarded on quit", () => {
    const project = createDefaultProject();
    const { result } = renderHook(() => useProjectRecovery(project, DEFAULT_LIBRARIES, true, true, undefined, vi.fn()));
    act(() => window.dispatchEvent(new Event("pagehide")));
    expect(readRecovery()?.project.id).toBe(project.id);
    act(() => { result.current.discard(); window.dispatchEvent(new Event("beforeunload")); });
    expect(readRecovery()).toBeUndefined();
  });

  it("reports storage failure and retains the previous recoverable snapshot", () => {
    vi.useFakeTimers();
    const project = createDefaultProject();
    writeRecovery(project, DEFAULT_LIBRARIES);
    const failure = vi.fn();
    const set = vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new Error("quota"); });
    renderHook(() => useProjectRecovery({ ...project, canvasWidth: 1000 }, DEFAULT_LIBRARIES, true, true, undefined, failure));
    act(() => vi.advanceTimersByTime(1500));
    expect(failure).toHaveBeenCalledOnce();
    expect(readRecovery()?.project.canvasWidth).toBe(3840);
    set.mockRestore();
  });
});
