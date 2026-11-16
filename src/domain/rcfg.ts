import { unzipSync } from "fflate";

export interface RcfgCabinetData {
  fileName: string;
  pixelWidth: number;
  pixelHeight: number;
  modulePixelWidth?: number;
  modulePixelHeight?: number;
  scan?: string;
  receivingCard?: string;
}

export function parseRcfgFile(fileName: string, bytes: Uint8Array): RcfgCabinetData {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const entries = unzipSync(bytes);
    const xmlEntries = Object.entries(entries).filter(([name]) => name.toLowerCase().endsWith(".xml"));
    for (const [, xmlBytes] of xmlEntries) {
      const xml = decodeXml(xmlBytes);
      if (/<ScanBoardProperty[\s>]/i.test(xml)) return parseRcfgXml(fileName, xml);
    }
    throw new Error("Il pacchetto RCFGX non contiene un file XML leggibile.");
  }
  return parseRcfgXml(fileName, decodeXml(bytes));
}

function decodeXml(bytes: Uint8Array): string {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le"
    : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  return new TextDecoder(encoding).decode(bytes);
}

export function parseRcfgXml(fileName: string, xml: string): RcfgCabinetData {
  if (!/<ScanBoardProperty[\s>]/i.test(xml)) {
    throw new Error("Il file RCFG/RCFGX non contiene XML NovaStar valido.");
  }
  // Nei file NovaStar i primi Width/Height appartengono alla ScanBoardProperty;
  // eventuali valori omonimi di CabinetInfo compaiono più avanti e non sono
  // dati fisici affidabili.
  const pixelWidth = optionalNumber(tagText(xml, "Width"));
  const pixelHeight = optionalNumber(tagText(xml, "Height"));
  if (!pixelWidth || !pixelHeight) {
    throw new Error("Risoluzione cabinet Width/Height non trovata nel file NovaStar.");
  }
  const moduleXml = tagText(xml, "StandardLedModuleProp");
  const versionXml = tagText(xml, "ConfigFileVersion");
  const rawScan = tagText(moduleXml, "ScanType");
  return {
    fileName,
    pixelWidth,
    pixelHeight,
    modulePixelWidth: optionalNumber(tagText(moduleXml, "ModulePixelCols")),
    modulePixelHeight: optionalNumber(tagText(moduleXml, "ModulePixelRows")),
    scan: rawScan ? normalizeScan(rawScan) : undefined,
    receivingCard: tagText(versionXml, "ScanBoardName") || undefined,
  };
}

function tagText(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return match?.[1]?.trim() ?? "";
}

function optionalNumber(value?: string): number | undefined {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function normalizeScan(value: string): string {
  const match = value.match(/(?:Scan[_-]?)?(\d+)/i);
  return match ? `1/${Number(match[1])}` : value;
}
