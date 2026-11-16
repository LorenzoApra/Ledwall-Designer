// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { createDefaultProject } from "./data/defaultProject";
import { DEFAULT_LIBRARIES } from "./data/defaultLibraries";
import { createCabinetGrid } from "./domain/layout";
import { portableProject } from "./domain/projectLibraries";
import { writeRecovery } from "./state/useProjectRecovery";

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function createGrid() {
  fireEvent.click(screen.getByRole("button", { name: "Crea bulk" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("Colonne"), { target: { value: "2" } });
  fireEvent.change(dialog.getByLabelText("Righe"), { target: { value: "1" } });
  fireEvent.click(dialog.getByRole("button", { name: "Crea matrice" }));
}

describe("application editing workflows", () => {
  it("wires separate controllers, selects rear view and warns before exporting an incomplete project", () => {
    const { container } = render(<App />);
    createGrid();
    fireEvent.click(screen.getByRole("button", { name: "Tutto lo schermo" }));
    fireEvent.click(screen.getByRole("button", { name: /DT\s*Dati/ }));
    fireEvent.click(screen.getByRole("button", { name: "Calcola cablaggio automatico" }));
    expect(container.querySelectorAll(".run-card").length).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "+ Controller" }));
    expect(container.querySelectorAll(".run-card").length).toBe(0);
    fireEvent.change(screen.getByLabelText("Porta di partenza"), { target: { value: "1" } });
    expect(container.querySelectorAll(".run-card").length).toBe(1);
    expect(container.querySelector(".design-canvas")?.textContent).toContain("C-2");
    fireEvent.change(screen.getByLabelText("Vista cablaggio (disegno e PDF)"), { target: { value: "rear" } });
    expect(container.querySelector(".statusbar")?.textContent).toContain("Rear View");
    const first = container.querySelector(".cabinet-node");
    expect(first?.getAttribute("transform")).toBe("translate(128 0)");
    const controllerSelect = screen.getByLabelText("Controller nel canvas") as HTMLSelectElement;
    fireEvent.change(controllerSelect, { target: { value: controllerSelect.options[0].value } });
    expect(container.querySelectorAll(".run-card").length).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: /EX\s*Output/ }));
    expect(screen.getByText(/2 cabinet attivi senza linea elettrica/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "PDF cablaggi A3" }));
    expect(screen.getByRole("dialog").textContent).toContain("Verifica prima dell’export");
    expect(screen.getByRole("button", { name: "Esporta bozza" })).toBeTruthy();
  });

  it("asks to save before replacing a dirty project and can cancel safely", () => {
    const { container } = render(<App />);
    createGrid();
    fireEvent.click(screen.getByRole("button", { name: "Nuovo" }));
    expect(screen.getByRole("dialog").textContent).toContain("Modifiche non salvate");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Annulla" }));
    expect(container.querySelectorAll(".cabinet-node")).toHaveLength(2);
  });

  it("restores the saved custom cabinet data after a crash without changing the installation", () => {
    const project = createDefaultProject();
    const libraries = structuredClone(DEFAULT_LIBRARIES);
    libraries.cabinets[0].id = "custom-touring-cabinet";
    libraries.cabinets[0].name = "Touring custom 256";
    libraries.cabinets[0].pixelWidth = 256;
    project.cabinets = createCabinetGrid(project.screens[0], libraries.cabinets[0], { rows: 1, columns: 1, rotation: 0 });
    project.screens[0].cabinetIds = project.cabinets.map((item) => item.id);
    writeRecovery(portableProject(project, libraries), libraries, "/tmp/show.lwd");
    const { container } = render(<App />);
    expect(container.querySelector(".statusbar")?.textContent).toContain("Sessione recuperata");
    expect(container.querySelector(".cabinet-node")?.textContent).toContain("256x128px");
    expect(localStorage.getItem("ledwall-designer:libraries:v1")).toBeNull();
  });
});
