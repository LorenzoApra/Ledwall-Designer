import type { ControllerModel } from "../domain/types";

/** Fields corrected after v1.0.4. Only unchanged shipped values are migrated. */
export const LEGACY_CONTROLLER_DEFAULTS: Record<string, Omit<Partial<ControllerModel>, "capabilities"> & {
  capabilities?: Partial<ControllerModel["capabilities"]>;
}> = {
  "novastar-vx1000": {
    "sourceUrl": "https://www.novastar.tech/product/detail.html?catid=3&id=35",
    "capabilities": {
      "hdr": true,
      "threeD": false,
      "bitDepths": [
        8,
        10,
        12
      ]
    }
  },
  "novastar-mctrl660-pro": {
    "maxHeightPixels": 2560,
    "bandwidthPixelsPerSecondHighBit": 19200000,
    "sourceUrl": "https://www.novastar.tech/wp-content/uploads/2019/06/MCTRL660-PRO-Independent-Controller-Specifications-V1.3.0.pdf"
  },
  "novastar-mx30": {
    "maxHeightPixels": 8192,
    "bandwidthPixelsPerSecond8Bit": 39583350,
    "bandwidthPixelsPerSecondHighBit": 19791650,
    "sourceUrl": "https://www.novastar.tech/product/detail.html?catid=2&id=49",
    "capabilities": {
      "threeD": true,
      "bitDepths": [
        8,
        10,
        12
      ],
      "frameRates": [
        24,
        25,
        30,
        48,
        50,
        60,
        100,
        120
      ]
    }
  },
  "novastar-mx40-pro": {
    "bandwidthPixelsPerSecond8Bit": 39583320,
    "bandwidthPixelsPerSecondHighBit": 19791660,
    "sourceUrl": "https://oss.novastar.tech/uploads/2025/10/MX40-Pro-LED-Display-Controller-Specifications-V1.5.0.pdf",
    "capabilities": {
      "frameRates": [
        50,
        60
      ]
    }
  }
};
