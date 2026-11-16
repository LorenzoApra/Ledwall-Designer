import type { ReceivingCardModel, ReceivingCardResolution } from "../domain/types";

const size = (width: number, height: number): ReceivingCardResolution => ({ width, height });
const armor = {
  family: "Armor" as const,
  coexSupported: true,
  coexOptimized10Bit: false,
  hdr: false,
};
const mrv = { ...armor, family: "MRV" as const, coexSupported: false };

/** Sources and assumptions are recorded in docs/NOVASTAR.md. */
export const NOVASTAR_RECEIVING_CARDS: ReceivingCardModel[] = [
  {
    ...armor, id: "novastar-a5s-plus", name: "A5s Plus", aliases: ["A5s+"],
    resolutions: {
      pwm: { 8: size(512, 384), 10: size(256, 384), 12: size(256, 384) },
      common: { 8: size(384, 384), 10: size(192, 384), 12: size(192, 384) },
    },
    sourceUrl: "https://oss.novastar.tech/uploads/2025/05/A5s-Plus-Receiving-Card-Specifications-V1.4.1.pdf",
    sourceRevision: "V1.4.1",
  },
  {
    ...armor, id: "novastar-a7s-plus", name: "A7s Plus", aliases: ["A7s+"],
    resolutions: { pwm: { 8: size(512, 512) }, common: { 8: size(512, 384) } },
    sourceUrl: "https://oss.novastar.tech/uploads/2025/05/A7s-Plus-Receiving-Card-Specifications-V1.2.5.pdf",
    sourceRevision: "V1.2.5",
  },
  {
    ...armor, id: "novastar-a8s-n", name: "A8s-N", aliases: [], hdr: true,
    resolutions: {
      pwm: { 8: size(512, 384), 10: size(512, 256), 12: size(512, 256) },
      common: { 8: size(384, 384), 10: size(384, 256), 12: size(384, 256) },
    },
    coex10BitResolutions: { pwm: size(512, 384), common: size(384, 384) },
    sourceUrl: "https://oss.novastar.tech/uploads/2025/05/A8s-N-Receiving-Card-Specifications-V1.4.2.pdf",
    sourceRevision: "V1.4.2",
  },
  {
    ...armor, id: "novastar-a8s", name: "A8s", aliases: [], hdr: true,
    resolutions: { pwm: { 8: size(512, 256) } },
    sourceUrl: "https://visualeds.com/wp-content/uploads/2021/10/A8s-Receiving-Card-Specifications-V2.1.1.pdf",
    sourceRevision: "V2.1.1 (NovaStar document, distributor archive)",
  },
  {
    ...armor, id: "novastar-a8s-pro", name: "A8s Pro", aliases: [], hdr: true,
    coexOptimized10Bit: true,
    resolutions: { pwm: { 8: size(512, 512) } },
    sourceUrl: "https://oss.novastar.tech/uploads/2024/01/A8s-Pro-Receiving-Card-Specifications-V1.1.2.pdf",
    sourceRevision: "V1.1.2; optimized port transport confirmed by MX V1.5.1",
  },
  {
    ...armor, id: "novastar-a10s-plus-n", name: "A10s Plus-N", aliases: ["A10s+-N"], hdr: true,
    coexSupported: false,
    resolutions: { pwm: { 8: size(512, 512), 10: size(512, 384), 12: size(512, 384) } },
    sourceUrl: "https://oss.novastar.tech/uploads/2025/05/A10s-Plus-N-Receiving-Card-Specifications-V1.1.5.pdf",
    sourceRevision: "V1.1.5",
  },
  {
    ...armor, id: "novastar-a10s-pro", name: "A10s Pro", aliases: [], hdr: true,
    coexOptimized10Bit: true,
    resolutions: { pwm: { 8: size(512, 512), 10: size(512, 384), 12: size(512, 384) } },
    coex10BitResolutions: { pwm: size(512, 512) },
    sourceUrl: "https://en-website001.oss-us-east-1.aliyuncs.com/Specification/A10s%20Pro%20Receiving%20Card%20Specifications-V2.0.0.pdf",
    sourceRevision: "V2.0.0",
  },
  {
    ...mrv, id: "novastar-mrv412-n", name: "MRV412-N", aliases: [],
    resolutions: { pwm: { 8: size(512, 512) }, common: { 8: size(512, 384) } },
    sourceUrl: "https://oss.novastar.tech/uploads/2025/05/MRV412-N-Receiving-Card-Specifications-V1.0.3.pdf",
    sourceRevision: "V1.0.3",
  },
  {
    ...mrv, id: "novastar-mrv416-n", name: "MRV416-N", aliases: [],
    resolutions: { pwm: { 8: size(512, 512) }, common: { 8: size(512, 384) } },
    sourceUrl: "https://oss.novastar.tech/uploads/2025/05/MRV416-N-Receiving-Card-Specifications-V1.0.3.pdf",
    sourceRevision: "V1.0.3",
  },
  {
    ...mrv, id: "novastar-mrv532", name: "MRV532", aliases: [],
    // COEX resolutions in its datasheet do not imply compatibility with every MX.
    resolutions: {
      pwm: { 8: size(512, 512), 10: size(512, 384), 12: size(512, 384) },
      common: { 8: size(512, 384), 10: size(256, 384), 12: size(256, 384) },
    },
    sourceUrl: "https://oss.novastar.tech/uploads/2024/10/MRV532-Receiving-Card-Specifications-V1.1.1-1.pdf",
    sourceRevision: "V1.1.1",
  },
];
