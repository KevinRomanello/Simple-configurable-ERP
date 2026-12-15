// Amounts are formatted by hand from integer cents instead of with Intl.NumberFormat: how Intl
// groups digits ("1220,00" or "1.220,00") depends on the engine's version, and a column of
// amounts must look the same everywhere.

const NBSP = " ";

/** "1220000" -> "1.220.000". */
const group = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/** Cents as euros ("1.220,00 €"). `blankZero` hides zeros, like the number format of the old sheet. */
export function money(cents: number | null | undefined, blankZero = false): string {
  if (cents == null || (blankZero && cents === 0)) return "";
  const abs = Math.abs(cents);
  const units = group(String(Math.floor(abs / 100)));
  return `${cents < 0 ? "-" : ""}${units},${String(abs % 100).padStart(2, "0")}${NBSP}€`;
}

/**
 * A unit price in ten-thousandths of a euro: at least two decimals, as many more as it needs
 * ("22,45 €", "0,085 €", "0,0119 €"). Unit prices of small things are not worth whole cents.
 */
export function moneyE4(e4: number | null | undefined): string {
  if (e4 == null) return "";
  const abs = Math.abs(e4);
  const decimals = String(abs % 10_000).padStart(4, "0").replace(/0+$/, "").padEnd(2, "0");
  return `${e4 < 0 ? "-" : ""}${group(String(Math.floor(abs / 10_000)))},${decimals}${NBSP}€`;
}

/** A quantity in thousandths with the decimals it needs ("2", "2,5", "1.200", "0,125"). */
export function quantity(milli: number | null | undefined): string {
  if (milli == null) return "";
  const abs = Math.abs(milli);
  const decimals = String(abs % 1000).padStart(3, "0").replace(/0+$/, "");
  return `${milli < 0 ? "-" : ""}${group(String(Math.floor(abs / 1000)))}${decimals ? `,${decimals}` : ""}`;
}

/** How long something has been waiting; a day still to come (bought for a date ahead) is not a wait below zero. */
export const waitingText = (days: number): string => (days < 0 ? `in ${-days} d` : `${days} d`);

/** Whole euros, for chart axes ("1.220 €"). */
/** A file size as people read it: "340 KB", "1.2 MB". */
export function fileSize(bytes: number): string {
  if (bytes < 1_000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${Math.round(bytes / 1_000)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export function moneyShort(euros: number): string {
  const rounded = Math.round(euros);
  return `${rounded < 0 ? "-" : ""}${group(String(Math.abs(rounded)))}${NBSP}€`;
}

/** A decimal string from the API ("1234.50") as euros, without going through floating point. */
export function moneyFromDecimal(amount: string | null | undefined): string {
  if (amount == null) return "";
  const [whole = "0", fraction = ""] = amount.replace("-", "").split(".");
  const cents = Number(whole) * 100 + Number(`${fraction}00`.slice(0, 2));
  return money(amount.startsWith("-") ? -cents : cents);
}

const percent = new Intl.NumberFormat("it-IT", { style: "percent", maximumFractionDigits: 2 });

export const ratio = (value: number | null) => (value === null ? "" : percent.format(value));

/** 2026-11-20 -> 20/11/26, the format of the old sheet. */
export function date(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y?.slice(2)}`;
}

/** An instant as local time: 20/11/26 14:05. */
export function dateTime(iso: string): string {
  const moment = new Date(iso);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(moment.getDate())}/${two(moment.getMonth() + 1)}/${String(moment.getFullYear()).slice(2)} ${two(moment.getHours())}:${two(moment.getMinutes())}`;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** 2026-11 -> nov 2026. The whole year: "nov 26" reads as the 26th of November. */
export function month(key: string): string {
  const [y, m] = key.split("-");
  return `${MONTHS[Number(m) - 1]} ${y}`;
}

/** "2026-10-15" (a bank date) shown as a month, as the old sheet did. */
export const monthOfDate = (iso: string | null) => (iso ? month(iso.slice(0, 7)) : "");

/** "4.5" from 4500 thousandths, "0.0045" from 45 ten-thousandths: the exact number, as it is typed. */
export function decimalText(scaled: number, digits: number): string {
  const text = String(Math.abs(scaled)).padStart(digits + 1, "0");
  const fraction = text.slice(-digits).replace(/0+$/, "");
  return `${scaled < 0 ? "-" : ""}${text.slice(0, -digits)}${fraction ? `.${fraction}` : ""}`;
}
