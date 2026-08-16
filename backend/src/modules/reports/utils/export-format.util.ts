import ExcelJS from 'exceljs';

export interface ReportRow {
  columns: string[];
  rows: (string | number | null | undefined)[][];
}

function csvField(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  // RFC 4180 — quote any field containing a delimiter, quote, or line break;
  // double any embedded quotes.
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Deterministic RFC 4180 CSV (CRLF row separator, always a trailing newline). */
export function toCsv({ columns, rows }: ReportRow): string {
  const lines = [columns.map(csvField).join(',')];
  for (const row of rows) lines.push(row.map(csvField).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

/** One worksheet per export, header row bolded. */
export async function toXlsx({ columns, rows }: ReportRow): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Report');
  sheet.addRow(columns.map((c) => String(c)));
  for (const row of rows) {
    sheet.addRow(row.map((v) => (v === null || v === undefined ? '' : v)));
  }
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export function mimeFor(format: 'CSV' | 'XLSX'): string {
  return format === 'CSV'
    ? 'text/csv; charset=utf-8'
    : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
}
