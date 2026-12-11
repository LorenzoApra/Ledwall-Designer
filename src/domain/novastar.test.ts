import { describe, expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { DEFAULT_LIBRARIES } from "../data/defaultLibraries";
import { createDefaultProject } from "../data/defaultProject";
import { LEGACY_CONTROLLER_DEFAULTS } from "../data/legacyControllerDefaults";
import { mergeBundledLibraryAdditions } from "../state/useLibraries";
import { calculateControllerCapacity, calculatePortMetrics, controllerCabinetModels, controllerDiagnostics } from "./capacity";
import { findReceivingCard, supportedControllerMode, validateReceivingCard } from "./receivingCards";
import { createCabinetGrid } from "./layout";
import { createAutoWiring } from "./wiring";
import { parseRcfgFile } from "./rcfg";
import { parseLibraryCsv } from "./libraryCsv";
import type { BitDepth } from "./types";

function fixture(senderId = "novastar-mx40-pro", receivingCard = "A10s Pro") {
  const project = createDefaultProject();
  const libraries = structuredClone(DEFAULT_LIBRARIES);
  const cabinet = libraries.cabinets[0];
  cabinet.receivingCard = receivingCard;
  cabinet.receivingCardDriver = "pwm";
  const controller = project.controllers[0];
  controller.modelId = senderId;
  controller.mode.frameRate = 60;
  controller.mode.redundancy = false;
  const sender = libraries.controllers.find((model) => model.id === senderId)!;
  return { project, libraries, cabinet, controller, sender };
}

describe("documented NovaStar loading", () => {
  it.each([
    [8, "A10s Pro", 659_722],
    [10, "A10s Pro", 494_791],
    [10, "NovaStar A8s Pro", 494_791],
    [10, "Nova A8s-N", 329_861],
    [10, "Unknown A10s Pro variant", 329_861],
    [12, "A10s Pro", 329_861],
  ] as [BitDepth, string, number][])("uses %i-bit transport with %s", (bitDepth, card, expected) => {
    const { cabinet, controller, sender } = fixture("novastar-mx40-pro", card);
    controller.mode.bitDepth = bitDepth;
    expect(calculateControllerCapacity(sender, controller, [cabinet]).portCapacityPixels).toBe(expected);
  });

  it("applies receiver-specific bandwidth to each port, including mixed chains", () => {
    const { project, libraries, cabinet, controller } = fixture();
    controller.mode.bitDepth = 10;
    const oldCabinet = { ...cabinet, id: "older-cabinet", receivingCard: "A8s-N" };
    libraries.cabinets.push(oldCabinet);
    project.cabinets = [
      ...createCabinetGrid(project.screens[0], cabinet, { rows: 1, columns: 1, rotation: 0 }),
      ...createCabinetGrid(project.screens[0], oldCabinet, { rows: 1, columns: 1, rotation: 0, startPixelX: 128 }),
    ];
    const [a, b] = project.cabinets;
    controller.portRuns = [
      { id: "a", portNumber: 1, cabinetIds: [a.id], color: "red" },
      { id: "b", portNumber: 2, cabinetIds: [b.id], color: "blue" },
    ];
    expect(calculatePortMetrics(project, libraries, controller).map((metric) => metric.capacityPixels))
      .toEqual([494_791, 329_861]);
    controller.portRuns = [{ id: "mixed", portNumber: 1, cabinetIds: [a.id, b.id], color: "red" }];
    expect(calculatePortMetrics(project, libraries, controller)[0].capacityPixels).toBe(329_861);
  });

  it("respects MX device totals at high frame rates and applies margin once", () => {
    const { cabinet, controller, sender } = fixture("novastar-mx30");
    controller.mode.bitDepth = 10;
    expect(calculateControllerCapacity(sender, controller, [cabinet]).totalCapacityPixels).toBe(4_800_000);
    controller.mode.frameRate = 120;
    controller.mode.safetyMarginPercent = 10;
    const capacity = calculateControllerCapacity(sender, controller, [cabinet]);
    expect(capacity.totalCapacityPixels).toBe(2_160_000);
    expect(capacity.portCapacityPixels).toBe(Math.floor(950_000_000 / 32 / 120 * 0.9));
  });

  it("splits narrow COEX areas using the same conservative load as manual wiring", () => {
    const { project, libraries, cabinet, controller } = fixture();
    cabinet.pixelWidth = 128;
    cabinet.pixelHeight = 64;
    project.cabinets = createCabinetGrid(project.screens[0], cabinet, { rows: 1, columns: 42, rotation: 90 });
    const result = createAutoWiring(project.screens[0], project.cabinets, controller, libraries);
    expect(result.runs).toHaveLength(2);
    expect(result.runs.flatMap((run) => run.cabinetIds)).toHaveLength(42);
    controller.portRuns = result.runs;
    const metrics = calculatePortMetrics(project, libraries, controller);
    expect(metrics.every((metric) => metric.valid)).toBe(true);
    expect(metrics[0].pixels).toBe(40 * 64 * 128);
    expect(metrics[0].loadingPixels).toBe(40 * 128 * 128);
    expect(metrics[0].virtualPixels).toBe(metrics[0].pixels);
  });

  it("splits before exceeding the receiving-card chain limit", () => {
    const { project, libraries, cabinet, controller, sender } = fixture();
    sender.loading!.maxReceivingCardsPerPort = 2;
    project.cabinets = createCabinetGrid(project.screens[0], cabinet, { rows: 1, columns: 5, rotation: 0 });
    const result = createAutoWiring(project.screens[0], project.cabinets, controller, libraries);
    expect(result.runs.map((run) => run.cabinetIds.length)).toEqual([2, 2, 1]);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("rejects invalid frame rate %s without producing infinite capacities", (rate) => {
    const { sender, controller } = fixture();
    controller.mode.frameRate = rate;
    expect(calculateControllerCapacity(sender, controller)).toMatchObject({ valid: false, portCapacityPixels: 0, totalCapacityPixels: 0 });
  });

  it("flags unsupported modes and makes a model change choose supported settings", () => {
    const { sender, controller } = fixture("novastar-vx1000");
    controller.mode.bitDepth = 12;
    controller.mode.hdr = true;
    expect(calculateControllerCapacity(sender, controller).valid).toBe(false);
    controller.mode = supportedControllerMode(sender, controller.mode);
    expect(controller.mode).toMatchObject({ bitDepth: 8, hdr: false });
    expect(calculateControllerCapacity(sender, controller).valid).toBe(true);
  });

  it("detects duplicate main/backup ports and cabinet assignments", () => {
    const { project, libraries, cabinet, controller } = fixture();
    project.cabinets = createCabinetGrid(project.screens[0], cabinet, { rows: 1, columns: 1, rotation: 0 });
    controller.mode.redundancy = true;
    controller.portRuns = [
      { id: "a", portNumber: 1, backupPortNumber: 2, cabinetIds: [project.cabinets[0].id], color: "red" },
      { id: "b", portNumber: 2, cabinetIds: [project.cabinets[0].id], color: "blue" },
    ];
    const metrics = calculatePortMetrics(project, libraries, controller);
    expect(metrics.every((metric) => !metric.valid)).toBe(true);
    expect(controllerDiagnostics(project, libraries, controller).join(" ")).toContain("Backup P-2");
  });

  it("detects the device total and output span even if individual ports fit", () => {
    const { project, libraries, cabinet, controller, sender } = fixture();
    project.cabinets = createCabinetGrid(project.screens[0], cabinet, { rows: 1, columns: 2, rotation: 0 });
    sender.totalCapacityPixels = 20_000;
    sender.maxWidthPixels = 200;
    controller.portRuns = project.cabinets.map((item, index) => ({ id: String(index), portNumber: index + 1, cabinetIds: [item.id], color: "red" }));
    const diagnostics = controllerDiagnostics(project, libraries, controller).join(" ");
    expect(diagnostics).toContain("carico totale");
    expect(diagnostics).toContain("ingombro");
    expect(controllerCabinetModels(project, libraries)).toEqual([cabinet]);
  });

  it("loads real MSD sending-card profiles as NovaLCT devices", () => {
    const { project, libraries, cabinet, controller, sender } = fixture("novastar-msd300", "A8s-N");
    expect(sender).toMatchObject({ family: "MSD", ethernetPorts: 2, totalCapacityPixels: 1_300_000 });
    project.cabinets = createCabinetGrid(project.screens[0], cabinet, { rows: 2, columns: 2, rotation: 0 }).slice(0, 3);
    controller.portRuns = [{ id: "l", portNumber: 1, cabinetIds: project.cabinets.map((item) => item.id), color: "red" }];
    expect(calculatePortMetrics(project, libraries, controller)[0]).toMatchObject({ virtualTailApplied: true, virtualPixels: 128 * 128 });
  });
});

describe("receiving-card specifications", () => {
  it("recognizes aliases without conflating hardware variants", () => {
    expect(findReceivingCard("Nova A5S+")?.id).toBe("novastar-a5s-plus");
    expect(findReceivingCard("NovaStar A8s-N")?.id).toBe("novastar-a8s-n");
    expect(findReceivingCard("A8s")?.id).toBe("novastar-a8s");
    expect(findReceivingCard("A8s Pro")?.id).toBe("novastar-a8s-pro");
    expect(findReceivingCard("A8s-N-unknown")).toBeUndefined();
  });

  it("uses the A8s-N COEX 10-bit resolution exception", () => {
    const { cabinet, sender, controller } = fixture("novastar-mx30", "A8s-N");
    cabinet.pixelWidth = 512;
    cabinet.pixelHeight = 384;
    controller.mode.bitDepth = 10;
    expect(validateReceivingCard(cabinet, sender, controller).errors).toEqual([]);
    const legacy = DEFAULT_LIBRARIES.controllers.find((item) => item.id === "novastar-mctrl4k")!;
    expect(validateReceivingCard(cabinet, legacy, controller).errors.join(" ")).toContain("512×256");
  });

  it("uses A10s Pro V2.0.0's 12-bit limit rather than its older 512x256 limit", () => {
    const { cabinet, sender, controller } = fixture();
    cabinet.pixelWidth = 512;
    cabinet.pixelHeight = 384;
    controller.mode.bitDepth = 12;
    expect(validateReceivingCard(cabinet, sender, controller).errors).toEqual([]);
    cabinet.pixelHeight = 385;
    expect(validateReceivingCard(cabinet, sender, controller).errors).toHaveLength(1);
  });

  it("uses conservative IC defaults silently and still reports high frame rates", () => {
    const { cabinet, sender, controller } = fixture("novastar-mx30", "A8s-N");
    delete cabinet.receivingCardDriver;
    controller.mode.frameRate = 120;
    const result = validateReceivingCard(cabinet, sender, controller);
    expect(result).toEqual(validateReceivingCard({ ...cabinet, receivingCardDriver: "common" }, sender, controller));
    expect(result.warnings.join(" ")).not.toContain("IC non specificato");
    expect(result.warnings.join(" ")).toContain("60 Hz");
  });

  it("refuses auto-wiring a receiving card outside the sender compatibility list", () => {
    const { project, libraries, cabinet, controller } = fixture("novastar-mx30", "MRV412-N");
    project.cabinets = createCabinetGrid(project.screens[0], cabinet, { rows: 1, columns: 1, rotation: 0 });
    expect(createAutoWiring(project.screens[0], project.cabinets, controller, libraries).runs).toEqual([]);
    expect(createAutoWiring(project.screens[0], project.cabinets, controller, libraries).warnings.join(" ")).toContain("non inclusa");
  });

  it("never silently drops cabinets whose library model is missing", () => {
    const { project, libraries, cabinet, controller } = fixture();
    project.cabinets = createCabinetGrid(project.screens[0], cabinet, { rows: 1, columns: 2, rotation: 0 });
    project.cabinets[1].modelId = "missing";
    expect(createAutoWiring(project.screens[0], project.cabinets, controller, libraries).runs).toEqual([]);
  });
});

describe("library and RCFG compatibility", () => {
  it("migrates old built-in specifications while preserving custom values and order", () => {
    const stored = structuredClone(DEFAULT_LIBRARIES);
    const mx = stored.controllers.find((item) => item.id === "novastar-mx30")!;
    Object.assign(mx, LEGACY_CONTROLLER_DEFAULTS[mx.id]);
    // Rebuild the old complete capabilities (the migration constants contain patches).
    mx.capabilities = { ...DEFAULT_LIBRARIES.controllers.find((item) => item.id === mx.id)!.capabilities,
      ...LEGACY_CONTROLLER_DEFAULTS[mx.id].capabilities };
    delete mx.specificationRevision;
    delete mx.loading;
    mx.name = "My MX30";
    mx.maxWidthPixels = 12_000;
    const before = JSON.stringify(stored);
    const merged = mergeBundledLibraryAdditions(DEFAULT_LIBRARIES, stored);
    const updated = merged.controllers.find((item) => item.id === mx.id)!;
    expect(updated).toMatchObject({ name: "My MX30", maxWidthPixels: 12_000, maxHeightPixels: 16_384 });
    expect(updated.capabilities.bitDepths).toEqual([8, 10]);
    expect(updated.capabilities.threeD).toBe(false);
    expect(updated.loading?.protocol).toBe("coex-1g");
    expect(mergeBundledLibraryAdditions(DEFAULT_LIBRARIES, merged)).toEqual(merged);
    expect(JSON.stringify(stored)).toBe(before);
  });

  it("keeps new loading rules when reading an older-format controller CSV", () => {
    const result = parseLibraryCsv("type;id;name;family;ethernet_ports\nsending_card;novastar-mx30;Custom name;MX/COEX;10", DEFAULT_LIBRARIES);
    expect(result.libraries.controllers[0].loading?.optimized10BitPixelsPerSecond).toBe(950_000_000 / 32);
  });

  it("accepts an optional verified IC driver type from a cabinet CSV", () => {
    const result = parseLibraryCsv("type;id;name;receiving_card;receiving_driver\ncabinet;x;Test;A8s-N;pwm", DEFAULT_LIBRARIES);
    expect(result.libraries.cabinets[0].receivingCardDriver).toBe("pwm");
  });

  it("selects the NovaStar XML in a ZIP instead of the first unrelated XML", () => {
    const bytes = zipSync({ "metadata.xml": strToU8("<Metadata/>"),
      "receiver.xml": strToU8("<ScanBoardProperty><Width>128</Width><Height>256</Height></ScanBoardProperty>") });
    expect(parseRcfgFile("test.rcfgx", bytes)).toMatchObject({ pixelWidth: 128, pixelHeight: 256 });
  });

  it("reads UTF-16 NovaStar XML and rejects fractional resolutions", () => {
    const xml = "<ScanBoardProperty><Width>128</Width><Height>256</Height></ScanBoardProperty>";
    const bytes = new Uint8Array(2 + xml.length * 2);
    bytes.set([0xff, 0xfe]);
    for (let index = 0; index < xml.length; index++) bytes[2 + index * 2] = xml.charCodeAt(index);
    expect(parseRcfgFile("utf16.rcfg", bytes)).toMatchObject({ pixelWidth: 128, pixelHeight: 256 });
    expect(() => parseRcfgFile("invalid.rcfg", strToU8(xml.replace("128", "128.5")))).toThrow("Width/Height");
  });
});
