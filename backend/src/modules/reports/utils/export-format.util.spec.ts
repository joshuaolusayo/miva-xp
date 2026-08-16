import { toCsv, toXlsx } from './export-format.util';
import ExcelJS from 'exceljs';

describe('export-format util', () => {
  const report = {
    columns: ['Name', 'Note'],
    rows: [
      ['Chinedu', 'plain'],
      ['Amina', 'has, comma'],
      ['Olu', 'has "quote" and \n newline'],
      [42, null],
    ],
  };

  it('emits RFC 4180 CSV (quoted delimiters, doubled quotes, CRLF, trailing newline)', () => {
    const csv = toCsv(report);
    expect(csv).toBe(
      'Name,Note\r\nChinedu,plain\r\nAmina,"has, comma"\r\nOlu,"has ""quote"" and \n newline"\r\n42,\r\n',
    );
  });

  it('produces a parseable XLSX with a bold header row and all cells intact', async () => {
    const buffer = await toXlsx(report);
    expect(buffer.length).toBeGreaterThan(0);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as never);
    const sheet = workbook.worksheets[0];
    expect(sheet.getRow(1).getCell(1).value).toBe('Name');
    expect(sheet.getRow(1).font.bold).toBe(true);
    expect(sheet.getRow(3).getCell(2).value).toBe('has, comma');
    expect(sheet.getRow(5).getCell(1).value).toBe(42);
    expect(sheet.getRow(5).getCell(2).value).toBe('');
  });
});
