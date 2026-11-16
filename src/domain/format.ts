import { numberLocale } from "../i18n";

export function formatInt(value: number): string {
  return new Intl.NumberFormat(numberLocale(), { maximumFractionDigits: 0 }).format(value);
}

export function formatDecimal(value: number): string {
  return new Intl.NumberFormat(numberLocale(), { maximumFractionDigits: 1 }).format(value);
}

export function formatPower(valueW: number): string {
  return valueW >= 1000
    ? `${new Intl.NumberFormat(numberLocale(), { maximumFractionDigits: 2 }).format(valueW / 1000)} kW`
    : `${formatInt(valueW)} W`;
}
