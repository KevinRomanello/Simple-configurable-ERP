import { makeCell } from "../../core/export/table";

// Excel for the registry (docs/anagrafiche.md, §11): the sheets of a file read as rows, then as CSV (the import of
// the server takes CSV), and the records of a view written as a sheet. exceljs is loaded only when asked.

const csvCell = (text: string) => (/[",\n\r;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);

/** A cell as the sheet shows it: dates as YYYY-MM-DD, links and rich texts as their text, formulas as their result. */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  // a cell formatted as a date with something that is not one is an invalid Date: it is left empty, not the whole file refused
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  if (typeof value !== "object") return String(value);
  if ("richText" in value) return (value.richText as { text: string }[]).map((t) => t.text).join("");
  if ("text" in value) return cellText(value.text);
  if ("result" in value) return cellText(value.result);
  return "";
}

/** Every sheet of an Excel file, as rows of texts. */
export async function sheetsOf(file: File): Promise<{ name: string; rows: string[][] }[]> {
  const module = await import("exceljs");
  const ExcelJS = module.default ?? module;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  return workbook.worksheets.map((sheet) => {
    const rows: string[][] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      for (let col = 1; col <= sheet.columnCount; col++) cells.push(cellText(row.getCell(col).value).trim());
      rows.push(cells);
    });
    return { name: sheet.name, rows };
  });
}

/** The rows of a CSV text (quotes, doubled quotes and line breaks inside quotes). The site takes only types from the engine, which has its own. */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") row.push(cell.trim()), (cell = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell.trim()), rows.push(row), (row = []), (cell = "");
    } else cell += c;
  }
  if (cell !== "" || row.length) row.push(cell.trim()), rows.push(row);
  return rows;
}

/** The rows from the one that names the columns: the first with two cells or more (a title above the table is skipped). */
export function fromHeader(rows: string[][]): string[][] {
  const at = rows.findIndex((r) => r.filter((c) => c !== "").length >= 2);
  return at < 0 ? [] : rows.slice(at);
}

/** Rows as CSV, with the header given (`null` leaves the column out). */
export function mappedCsv(rows: string[][], header: (string | null)[]): string {
  const keep = header.flatMap((name, i) => (name ? [i] : []));
  return [keep.map((i) => header[i]!), ...rows.slice(1).filter((r) => r.some((c) => c !== "")).map((r) => keep.map((i) => r[i] ?? ""))]
    .map((r) => r.map(csvCell).join(","))
    .join("\n");
}

/** The first sheet of an Excel file as CSV text, from the row that names the columns. */
export async function sheetAsCsv(file: File): Promise<string> {
  const rows = fromHeader((await sheetsOf(file))[0]?.rows ?? []);
  return rows.length ? mappedCsv(rows, rows[0]!) : "";
}

/**
 * An Excel file of records: the names of the fields in the first row, a row per record, numbers and dates as
 * real ones. The same file comes back in through the import (the first row names the fields).
 */
export async function recordsAsXlsx(title: string, columns: { name: string; numeric: boolean }[], rows: string[][]): Promise<Blob> {
  const module = await import("exceljs");
  const ExcelJS = module.default ?? module;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "E-Agle TRT";
  const sheet = workbook.addWorksheet(title.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Records");
  sheet.addRow(columns.map((c) => c.name)).font = { bold: true };
  for (const row of rows) {
    const added = sheet.addRow(row.map((text, i) => makeCell(text, { numeric: columns[i]?.numeric }).value ?? text));
    row.forEach((text, i) => {
      const format = makeCell(text, { numeric: columns[i]?.numeric }).format;
      if (format) added.getCell(i + 1).numFmt = format;
    });
  }
  columns.forEach((c, i) => (sheet.getColumn(i + 1).width = Math.min(48, Math.max(10, c.name.length + 2, ...rows.map((r) => (r[i] ?? "").length + 2)))));
  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
