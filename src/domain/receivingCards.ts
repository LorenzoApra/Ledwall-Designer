import { NOVASTAR_RECEIVING_CARDS } from "../data/novastarReceivingCards";
import type { CabinetModel, ControllerInstance, ControllerMode, ControllerModel, ReceivingCardModel } from "./types";

export function supportedControllerMode(model: ControllerModel, mode: ControllerMode): ControllerMode {
  return {
    ...mode,
    bitDepth: model.capabilities.bitDepths.includes(mode.bitDepth) ? mode.bitDepth : model.capabilities.bitDepths[0] ?? 8,
    frameRate: model.capabilities.frameRates.includes(mode.frameRate) ? mode.frameRate : model.capabilities.frameRates[0] ?? 60,
    hdr: mode.hdr && model.capabilities.hdr,
    threeD: mode.threeD && model.capabilities.threeD,
    lowLatency: mode.lowLatency && model.capabilities.lowLatency && !(model.loading && mode.threeD),
    redundancy: mode.redundancy && (model.capabilities.portBackup || model.capabilities.controllerBackup),
  };
}

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/^\s*(?:novastar|nova)\s*/, "")
    .replace(/\+/g, "plus").replace(/[\s_-]/g, "");
}

const cardsByName = new Map(NOVASTAR_RECEIVING_CARDS.flatMap((card) =>
  [card.id, card.name, ...card.aliases].map((name) => [normalizeName(name), card] as const),
));

/** Exact aliases only: A8s, A8s-N and A8s Pro must never resolve to each other. */
export function findReceivingCard(name?: string): ReceivingCardModel | undefined {
  return name ? cardsByName.get(normalizeName(name)) : undefined;
}

export function effectiveBitDepth(controller: ControllerInstance) {
  return controller.mode.hdr && controller.mode.bitDepth === 8 ? 10 : controller.mode.bitDepth;
}

export function supportsOptimizedCoex10Bit(cabinets: CabinetModel[]): boolean {
  return cabinets.length > 0 && cabinets.every((cabinet) =>
    findReceivingCard(cabinet.receivingCard)?.coexOptimized10Bit === true,
  );
}

export function validateReceivingCard(
  cabinet: CabinetModel, sender: ControllerModel, controller: ControllerInstance,
): { warnings: string[]; errors: string[] } {
  const warnings: string[] = [];
  const errors: string[] = [];
  const card = findReceivingCard(cabinet.receivingCard);
  const label = `${cabinet.name} / ${cabinet.receivingCard || "receiving card"}`;
  if (!card) {
    warnings.push(`${label}: ${cabinet.receivingCard ? "modello non riconosciuto" : "modello non specificato"}; limiti receiving non verificati.`);
    return { warnings, errors };
  }
  const coex = sender.loading?.protocol === "coex-1g";
  if (coex && !card.coexSupported) {
    errors.push(`${label}: receiving card non inclusa nell'elenco compatibile del controller ${sender.name}.`);
  }
  if (controller.mode.hdr && !card.hdr) errors.push(`${label}: HDR non supportato dal profilo receiving.`);
  const bitDepth = effectiveBitDepth(controller);
  // When unspecified, prefer the conservative common-IC profile if documented.
  const driver = cabinet.receivingCardDriver ?? (card.resolutions.common ? "common" : "pwm");
  const resolution = (coex && bitDepth === 10 ? card.coex10BitResolutions?.[driver] : undefined)
    ?? card.resolutions[driver]?.[bitDepth];
  if (!cabinet.receivingCardDriver) {
    warnings.push(`${label}: IC non specificato; riferimento ${driver === "pwm" ? "PWM (da confermare)" : "common, conservativo"}.`);
  }
  if (!resolution) {
    warnings.push(`${label}: limiti receiving a ${bitDepth} bit con IC ${driver} non documentati nel profilo.`);
  } else if (cabinet.pixelWidth > resolution.width || cabinet.pixelHeight > resolution.height) {
    errors.push(`${label}: ${cabinet.pixelWidth}×${cabinet.pixelHeight} px supera il riferimento receiving ${resolution.width}×${resolution.height} px a 60 Hz (${bitDepth} bit, ${driver}).`);
  }
  if (controller.mode.frameRate > 60) {
    warnings.push(`${label}: limiti receiving documentati a 60 Hz; verificare IC, scan e firmware a ${controller.mode.frameRate} Hz.`);
  }
  return { warnings, errors };
}
