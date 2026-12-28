// Use ExcelJS's browser entry for XLSX workbooks, without Node streaming or S3.
declare module 'exceljs/dist/exceljs.min.js' {
  const browser: Pick<typeof import('exceljs'), 'Workbook'>;
  export default browser;
}
