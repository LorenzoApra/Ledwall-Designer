import { useId, useState } from "react";
import { numberLocale, readLanguage } from "../i18n";
import { createId } from "../domain/id";
import { parseLibraryCsv } from "../domain/libraryCsv";
import { parseRcfgFile } from "../domain/rcfg";
import { NOVASTAR_RECEIVING_CARDS } from "../data/novastarReceivingCards";
import type { AppLibraries, AccessoryModel, CabinetModel, ControllerModel, FlybarModel } from "../domain/types";
import { DecimalInput, Field, Section, Toggle } from "./Ui";
import { formatInt } from "../domain/format";

interface LibraryPanelProps {
  libraries: AppLibraries;
  onLibrariesChange: (libraries: AppLibraries) => void;
  onResetLibraries: () => void;
}

export function LibraryPanel(props: LibraryPanelProps) {
  const receivingListId = useId();
  const officialLibraryUrl = "https://raw.githubusercontent.com/LorenzoApra/Ledwall-Designer/refs/heads/main/src/data/ledwall-library.csv";
  const { libraries, onLibrariesChange } = props;
  const [kind, setKind] = useState<"cabinet" | "controller" | "flybar" | "accessory">("cabinet");
  const [selectedId, setSelectedId] = useState(libraries.cabinets[0]?.id ?? "");
  const [manufacturerFilter, setManufacturerFilter] = useState("all");
  const [importMessage, setImportMessage] = useState("");
  const [libraryMessage, setLibraryMessage] = useState("");
  const [remoteUpdatedAt, setRemoteUpdatedAt] = useState(() =>
    localStorage.getItem("ledwall-designer:remote-library-updated-at:v1") ?? "",
  );
  const cabinetManufacturers = [...new Set(libraries.cabinets.map((entry) => entry.manufacturer).filter(Boolean))].sort();
  const sourceItems = kind === "cabinet"
    ? libraries.cabinets
    : kind === "flybar"
      ? libraries.flybars
      : kind === "accessory"
        ? libraries.accessories
        : libraries.controllers;
  const manufacturers = kind === "controller"
    ? []
    : [...new Set(sourceItems.map((entry) => entry.manufacturer).filter(Boolean))].sort();
  const items = kind === "controller" || manufacturerFilter === "all"
    ? sourceItems
    : sourceItems.filter((entry) => entry.manufacturer === manufacturerFilter);
  const item = items.find((entry) => entry.id === selectedId) ?? items[0];

  function updateCabinet(patch: Partial<CabinetModel>) {
    if (!item || kind !== "cabinet") return;
    onLibrariesChange({ ...libraries, cabinets: libraries.cabinets.map((entry) => entry.id === item.id ? { ...entry, ...patch } : entry) });
  }
  function updateController(patch: Partial<ControllerModel>) {
    if (!item || kind !== "controller") return;
    onLibrariesChange({ ...libraries, controllers: libraries.controllers.map((entry) => entry.id === item.id ? { ...entry, ...patch } : entry) });
  }
  function updateFlybar(patch: Partial<FlybarModel>) {
    if (!item || kind !== "flybar") return;
    onLibrariesChange({ ...libraries, flybars: libraries.flybars.map((entry) => entry.id === item.id ? { ...entry, ...patch } : entry) });
  }
  function updateAccessory(patch: Partial<AccessoryModel>) {
    if (!item || kind !== "accessory") return;
    onLibrariesChange({ ...libraries, accessories: libraries.accessories.map((entry) => entry.id === item.id ? { ...entry, ...patch } : entry) });
  }
  function addItem() {
    if (kind === "cabinet") {
      const entry: CabinetModel = { id: createId("cabinet-model"), manufacturer: "", name: "Nuovo cabinet", widthMm: 500, heightMm: 500, depthMm: 0, pixelWidth: 128, pixelHeight: 128, pitchMm: 3.9, weightKg: 0, powerMaxW: 0, powerAverageW: 0 };
      onLibrariesChange({ ...libraries, cabinets: [...libraries.cabinets, entry] });
      setSelectedId(entry.id);
    } else if (kind === "controller") {
      const entry: ControllerModel = { id: createId("novastar-model"), manufacturer: "NovaStar", family: "MCTRL", name: "Nuovo controller NovaStar", ethernetPorts: 1, totalCapacityPixels: 650000, maxWidthPixels: 4096, maxHeightPixels: 4096, bandwidthPixelsPerSecond8Bit: 39000000, bandwidthPixelsPerSecondHighBit: 19200000, capabilities: { hdr: false, threeD: false, lowLatency: false, portBackup: true, controllerBackup: true, bitDepths: [8], frameRates: [50, 60] }, sourceUrl: "" };
      onLibrariesChange({ ...libraries, controllers: [...libraries.controllers, entry] });
      setSelectedId(entry.id);
    } else if (kind === "flybar") {
      const entry: FlybarModel = { id: createId("flybar-model"), manufacturer: "", name: "Nuova flybar", widthMm: 500, weightKg: 0, maxLoadKg: 0, supportedModes: ["hanging"] };
      onLibrariesChange({ ...libraries, flybars: [...libraries.flybars, entry] });
      setManufacturerFilter("all");
      setSelectedId(entry.id);
    } else {
      const entry: AccessoryModel = { id: createId("accessory-model"), manufacturer: "", name: "Nuovo accessorio", category: "other", weightKg: 0 };
      onLibrariesChange({ ...libraries, accessories: [...libraries.accessories, entry] });
      setManufacturerFilter("all");
      setSelectedId(entry.id);
    }
  }
  function removeItem() {
    if (!item || sourceItems.length <= 1) return;
    if (kind === "cabinet") onLibrariesChange({ ...libraries, cabinets: libraries.cabinets.filter((entry) => entry.id !== item.id) });
    else if (kind === "controller") onLibrariesChange({ ...libraries, controllers: libraries.controllers.filter((entry) => entry.id !== item.id) });
    else if (kind === "flybar") onLibrariesChange({ ...libraries, flybars: libraries.flybars.filter((entry) => entry.id !== item.id) });
    else onLibrariesChange({ ...libraries, accessories: libraries.accessories.filter((entry) => entry.id !== item.id) });
    setSelectedId(items.find((entry) => entry.id !== item.id)?.id ?? "");
  }

  async function importRcfg(file?: File): Promise<void> {
    if (!file) return;
    try {
      const parsed = parseRcfgFile(file.name, new Uint8Array(await file.arrayBuffer()));
      const lowerName = file.name.toLowerCase();
      const inferredManufacturer = cabinetManufacturers.find((name) => lowerName.includes(name.toLowerCase()));
      const matchingModel = libraries.cabinets.find((entry) =>
        entry.pixelWidth === parsed.pixelWidth &&
        entry.pixelHeight === parsed.pixelHeight &&
        (!inferredManufacturer || entry.manufacturer === inferredManufacturer),
      ) ?? libraries.cabinets.find((entry) =>
        entry.pixelWidth === parsed.pixelWidth && entry.pixelHeight === parsed.pixelHeight,
      );
      const base: CabinetModel = matchingModel
        ? { ...matchingModel }
        : {
            id: "",
            manufacturer: inferredManufacturer ?? "Da definire",
            name: "",
            widthMm: parsed.pixelWidth,
            heightMm: parsed.pixelHeight,
            depthMm: 0,
            pixelWidth: parsed.pixelWidth,
            pixelHeight: parsed.pixelHeight,
            pitchMm: 1,
            weightKg: 0,
            powerMaxW: 0,
            powerAverageW: 0,
          };
      const cleanName = file.name.replace(/\.(?:rcfg|rcfgx|rfcg)$/i, "");
      const entry: CabinetModel = {
        ...base,
        id: createId("cabinet-model"),
        manufacturer: inferredManufacturer ?? base.manufacturer,
        name: cleanName,
        pixelWidth: parsed.pixelWidth,
        pixelHeight: parsed.pixelHeight,
        modulePixelWidth: parsed.modulePixelWidth,
        modulePixelHeight: parsed.modulePixelHeight,
        scan: parsed.scan,
        receivingCard: parsed.receivingCard,
        sourceLabel: `NovaStar RCFG: ${file.name}`,
        notes: [
          base.notes,
          "Importato da configurazione NovaStar. Verificare misure fisiche, pitch, peso e consumi prima dell'uso.",
        ].filter(Boolean).join(" "),
      };
      onLibrariesChange({ ...libraries, cabinets: [...libraries.cabinets, entry] });
      setManufacturerFilter("all");
      setSelectedId(entry.id);
      setImportMessage(
        `Importato ${parsed.pixelWidth}×${parsed.pixelHeight}px${parsed.receivingCard ? ` · ${parsed.receivingCard}` : ""}. Verifica i dati fisici evidenziati nel modello.`,
      );
    } catch (error) {
      setImportMessage(error instanceof Error ? error.message : String(error));
    }
  }

  async function importLibraryCsv(file?: File): Promise<void> {
    if (!file) return;
    try {
      const result = parseLibraryCsv(await file.text(), libraries);
      onLibrariesChange(result.libraries);
      setLibraryMessage(`Libreria importata da ${file.name}: ${formatLibraryCounts(result.counts)}.`);
    } catch (error) {
      setLibraryMessage(error instanceof Error ? error.message : String(error));
    }
  }

  async function updateFromRemoteLibrary(): Promise<void> {
    try {
      const url = new URL(officialLibraryUrl);
      setLibraryMessage("Download della libreria in corso…");
      const downloadUrl = new URL(url);
      downloadUrl.searchParams.set("ledwall_designer_refresh", String(Date.now()));
      const response = await fetch(downloadUrl, { cache: "no-store" });
      if (!response.ok) throw new Error(`Download non riuscito: HTTP ${response.status}.`);
      const result = parseLibraryCsv(await response.text(), libraries);
      onLibrariesChange(result.libraries);
      const updatedAt = new Date().toISOString();
      localStorage.removeItem("ledwall-designer:remote-library-url:v1");
      localStorage.setItem("ledwall-designer:remote-library-updated-at:v1", updatedAt);
      setRemoteUpdatedAt(updatedAt);
      setManufacturerFilter("all");
      setSelectedId(
        kind === "cabinet"
          ? result.libraries.cabinets[0]?.id ?? ""
          : kind === "controller"
            ? result.libraries.controllers[0]?.id ?? ""
            : kind === "flybar"
              ? result.libraries.flybars[0]?.id ?? ""
              : result.libraries.accessories[0]?.id ?? "",
      );
      setLibraryMessage(`Libreria aggiornata: ${formatLibraryCounts(result.counts)}. La copia locale è pronta anche offline.`);
    } catch (error) {
      setLibraryMessage(`Libreria locale invariata. ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return (
    <>
      <Section title="Libreria condivisa">
        <button className="button primary full" onClick={() => void updateFromRemoteLibrary()}>
          Aggiorna dalla rete
        </button>
        <div className="info-strip">
          In uso: {formatLibraryCounts({
            cabinets: libraries.cabinets.length,
            controllers: libraries.controllers.length,
            flybars: libraries.flybars.length,
            accessories: libraries.accessories.length,
          })}
          {remoteUpdatedAt ? ` · ultimo aggiornamento ${new Date(remoteUpdatedAt).toLocaleString(numberLocale())}` : ""}
        </div>
        <Field label="Importa CSV locale" hint="Puoi usare lo stesso file scaricato da GitHub o modificato con Excel.">
          <input type="file" accept=".csv,text/csv" onChange={(event) => {
            void importLibraryCsv(event.target.files?.[0]);
            event.currentTarget.value = "";
          }} />
        </Field>
        {libraryMessage && <div className="info-strip">{libraryMessage}</div>}
      </Section>
      <div className="segmented library-tabs">
        <button className={kind === "cabinet" ? "active" : ""} onClick={() => { setKind("cabinet"); setManufacturerFilter("all"); setSelectedId(libraries.cabinets[0]?.id ?? ""); }}>Cabinet</button>
        <button className={kind === "controller" ? "active" : ""} onClick={() => { setKind("controller"); setManufacturerFilter("all"); setSelectedId(libraries.controllers[0]?.id ?? ""); }}>Sending Card</button>
        <button className={kind === "flybar" || kind === "accessory" ? "active" : ""} onClick={() => { setKind("flybar"); setManufacturerFilter("all"); setSelectedId(libraries.flybars[0]?.id ?? ""); }}>Accessori</button>
      </div>
      {(kind === "flybar" || kind === "accessory") && (
        <Section title="Tipo accessorio">
          <select value={kind} onChange={(event) => {
            const nextKind = event.target.value as "flybar" | "accessory";
            setKind(nextKind);
            setManufacturerFilter("all");
            setSelectedId(nextKind === "flybar" ? libraries.flybars[0]?.id ?? "" : libraries.accessories[0]?.id ?? "");
          }}>
            <option value="flybar">Flybar</option>
            <option value="accessory">Piastre e altri accessori</option>
          </select>
        </Section>
      )}
      <Section title="Modelli" action={<button className="mini-button" onClick={addItem}>+ Nuovo</button>}>
        {kind !== "controller" && (
          <Field label="Produttore">
            <select value={manufacturerFilter} onChange={(event) => {
              const value = event.target.value;
              setManufacturerFilter(value);
              const next = value === "all" ? sourceItems[0] : sourceItems.find((entry) => entry.manufacturer === value);
              setSelectedId(next?.id ?? "");
            }}>
              <option value="all">Tutti i produttori</option>
              {manufacturers.map((manufacturer) => <option key={manufacturer} value={manufacturer}>{manufacturer}</option>)}
            </select>
          </Field>
        )}
        <select value={item?.id ?? ""} onChange={(event) => setSelectedId(event.target.value)}>{items.map((entry) => <option key={entry.id} value={entry.id}>{"manufacturer" in entry ? `${entry.manufacturer} ` : ""}{entry.name}</option>)}</select>
      </Section>
      {kind === "cabinet" && (
        <Section title="Importa configurazione NovaStar">
          <Field label="File RCFG / RCFGX" hint="Importa risoluzione, moduli, scan e receiving card. I dati meccanici restano modificabili.">
            <input type="file" accept=".rcfg,.rcfgx,.rfcg" onChange={(event) => {
              void importRcfg(event.target.files?.[0]);
              event.currentTarget.value = "";
            }} />
          </Field>
          {importMessage && <div className="info-strip">{importMessage}</div>}
        </Section>
      )}
      {kind === "cabinet" && item && (
        <Section title="Dati cabinet">
          {(() => { const cabinet = item as CabinetModel; return <>
            <div className="two-columns"><Field label="Marca"><input value={cabinet.manufacturer} onChange={(e) => updateCabinet({ manufacturer: e.target.value })} /></Field><Field label="Modello"><input value={cabinet.name} onChange={(e) => updateCabinet({ name: e.target.value })} /></Field></div>
            <div className="three-columns"><NumberField label="L mm" value={cabinet.widthMm} onChange={(value) => updateCabinet({ widthMm: value })} /><NumberField label="H mm" value={cabinet.heightMm} onChange={(value) => updateCabinet({ heightMm: value })} /><NumberField label="P mm" value={cabinet.depthMm} onChange={(value) => updateCabinet({ depthMm: value })} /></div>
            <div className="two-columns"><NumberField label="Pixel W" value={cabinet.pixelWidth} onChange={(value) => updateCabinet({ pixelWidth: value })} /><NumberField label="Pixel H" value={cabinet.pixelHeight} onChange={(value) => updateCabinet({ pixelHeight: value })} /></div>
            <div className="two-columns"><NumberField label="Pitch mm" value={cabinet.pitchMm} step="0.1" onChange={(value) => updateCabinet({ pitchMm: value })} /><NumberField label="Peso kg" value={cabinet.weightKg} step="0.1" onChange={(value) => updateCabinet({ weightKg: value })} /></div>
            <div className="two-columns"><NumberField label="W max" value={cabinet.powerMaxW} onChange={(value) => updateCabinet({ powerMaxW: value })} /><NumberField label="W medi" value={cabinet.powerAverageW} onChange={(value) => updateCabinet({ powerAverageW: value })} /></div>
            <Field label="Receiving card"><input list={receivingListId} value={cabinet.receivingCard ?? ""} onChange={(e) => updateCabinet({ receivingCard: e.target.value })} /><datalist id={receivingListId}>{NOVASTAR_RECEIVING_CARDS.map((card) => <option key={card.id} value={`NovaStar ${card.name}`} />)}</datalist></Field>
            <Field label="Driver IC" hint={readLanguage() === "en" ? "Use the cabinet specification. Unknown drivers use a conservative reference." : "Usa la specifica del cabinet. Per IC non specificati viene usato un riferimento conservativo."}>
              <select value={cabinet.receivingCardDriver ?? ""} onChange={(event) => updateCabinet({ receivingCardDriver: event.target.value ? event.target.value as "pwm" | "common" : undefined })}>
                <option value="">{readLanguage() === "en" ? "Not specified" : "Non specificato"}</option><option value="pwm">PWM</option><option value="common">Common IC</option>
              </select>
            </Field>
            <Field label="Note"><textarea rows={3} value={cabinet.notes ?? ""} onChange={(e) => updateCabinet({ notes: e.target.value })} /></Field>
          </>; })()}
        </Section>
      )}
      {kind === "controller" && item && (
        <Section title="Dati Sending Card">
          {(() => { const controller = item as ControllerModel; return <>
            <Field label="Nome"><input value={controller.name} onChange={(e) => updateController({ name: e.target.value })} /></Field>
            <div className="two-columns"><NumberField label="Porte" value={controller.ethernetPorts} onChange={(value) => updateController({ ethernetPorts: value })} /><NumberField label="Pixel totali" value={controller.totalCapacityPixels} onChange={(value) => updateController({ totalCapacityPixels: value })} /></div>
            <div className="two-columns"><NumberField label="Max width" value={controller.maxWidthPixels} onChange={(value) => updateController({ maxWidthPixels: value })} /><NumberField label="Max height" value={controller.maxHeightPixels} onChange={(value) => updateController({ maxHeightPixels: value })} /></div>
            <NumberField label="Pixel/s porta 8 bit" value={controller.bandwidthPixelsPerSecond8Bit} onChange={(value) => updateController({ bandwidthPixelsPerSecond8Bit: value })} />
            <NumberField label="Pixel/s porta 10/12 bit" value={controller.bandwidthPixelsPerSecondHighBit} onChange={(value) => updateController({ bandwidthPixelsPerSecondHighBit: value })} />
            <Field label="Fonte ufficiale"><input value={controller.sourceUrl} onChange={(e) => updateController({ sourceUrl: e.target.value })} /></Field>
          </>; })()}
        </Section>
      )}
      {kind === "flybar" && item && (
        <Section title="Dati flybar">
          {(() => { const flybar = item as FlybarModel; return <>
            <div className="two-columns"><Field label="Produttore"><input value={flybar.manufacturer} onChange={(event) => updateFlybar({ manufacturer: event.target.value })} /></Field><Field label="Modello"><input value={flybar.name} onChange={(event) => updateFlybar({ name: event.target.value })} /></Field></div>
            <div className="three-columns"><NumberField label="Lunghezza mm" value={flybar.widthMm} onChange={(value) => updateFlybar({ widthMm: value })} /><NumberField label="Peso kg" value={flybar.weightKg} step="0.1" onChange={(value) => updateFlybar({ weightKg: value })} /><NumberField label="Portata kg" value={flybar.maxLoadKg} step="0.1" onChange={(value) => updateFlybar({ maxLoadKg: value })} /></div>
            <Toggle label="Installazione sospesa" checked={flybar.supportedModes.includes("hanging")} onChange={(checked) => updateFlybar({ supportedModes: checked ? [...new Set([...flybar.supportedModes, "hanging" as const])] : flybar.supportedModes.filter((mode) => mode !== "hanging") })} />
            <Toggle label="Installazione in appoggio" checked={flybar.supportedModes.includes("ground")} onChange={(checked) => updateFlybar({ supportedModes: checked ? [...new Set([...flybar.supportedModes, "ground" as const])] : flybar.supportedModes.filter((mode) => mode !== "ground") })} />
            <Field label="Note"><textarea rows={4} value={flybar.notes ?? ""} onChange={(event) => updateFlybar({ notes: event.target.value })} /></Field>
          </>; })()}
        </Section>
      )}
      {kind === "accessory" && item && (
        <Section title="Dati accessorio">
          {(() => { const accessory = item as AccessoryModel; return <>
            <div className="two-columns"><Field label="Produttore"><input value={accessory.manufacturer} onChange={(event) => updateAccessory({ manufacturer: event.target.value })} /></Field><Field label="Nome"><input value={accessory.name} onChange={(event) => updateAccessory({ name: event.target.value })} /></Field></div>
            <Field label="Categoria"><select value={accessory.category} onChange={(event) => updateAccessory({ category: event.target.value as AccessoryModel["category"] })}><option value="connector">Connettore</option><option value="plate">Piastra</option><option value="rigging">Rigging</option><option value="other">Altro</option></select></Field>
            <NumberField label="Peso unitario kg" value={accessory.weightKg} step="0.1" onChange={(value) => updateAccessory({ weightKg: value })} />
            <Field label="Note"><textarea rows={4} value={accessory.notes ?? ""} onChange={(event) => updateAccessory({ notes: event.target.value })} /></Field>
          </>; })()}
        </Section>
      )}
      <div className="button-row library-actions"><button className="button danger grow" disabled={sourceItems.length <= 1} onClick={removeItem}>Elimina modello</button><button className="button secondary grow" onClick={props.onResetLibraries}>Ripristina</button></div>
    </>
  );
}

function NumberField({ label, value, onChange, step = "1" }: { label: string; value: number; onChange: (value: number) => void; step?: string }) {
  return (
    <Field label={label}>
      {step === "1"
        ? <input type="number" step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
        : <DecimalInput value={value} onChange={onChange} />}
    </Field>
  );
}

function formatLibraryCounts(counts: { cabinets: number; controllers: number; flybars: number; accessories: number }): string {
  return `${counts.cabinets} cabinet, ${counts.controllers} Sending Card, ${counts.flybars} flybar, ${counts.accessories} altri accessori`;
}
