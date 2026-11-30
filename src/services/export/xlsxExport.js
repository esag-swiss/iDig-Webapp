import { cellText } from "@/services/export/exportModel";

const MAX_SHEET_NAME = 31;
const MIN_COLUMN_WIDTH = 8;
const MAX_COLUMN_WIDTH = 60;
const XLSX_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function cleanSheetName(label) {
  return (
    String(label || "Items")
      .replace(/[[\]:*?/\\]/g, " ")
      .trim()
      .slice(0, MAX_SHEET_NAME) || "Items"
  );
}

// Excel forbids []:*?/\ in sheet names, limits them to 31 characters and
// requires them to be unique case-insensitively.
function sheetName({ label, usedNames }) {
  const base = cleanSheetName(label);
  let name = base;
  for (let i = 2; usedNames.has(name.toLowerCase()); i++) {
    const suffix = ` (${i})`;
    name = base.slice(0, MAX_SHEET_NAME - suffix.length) + suffix;
  }
  usedNames.add(name.toLowerCase());
  return name;
}

function argb(hexColor) {
  return (
    "FF" +
    String(hexColor || "#26A69A")
      .replace("#", "")
      .toUpperCase()
  );
}

function sheetColumns({ model, group }) {
  if (model.layout === "gallery") {
    return {
      columns: [...group.columns, { field: "__image", label: "Image" }],
      rows: group.items.map((item) => [...item.values, item.thumb?.name ?? ""]),
    };
  }
  if (model.layout === "notice") {
    return {
      columns: [...group.columns, { field: "__notice", label: "Notice" }],
      rows: group.items.map((item) => [
        ...item.values,
        cellText(item.notice ?? []),
      ]),
    };
  }
  return {
    columns: group.columns,
    rows: group.items.map((item) => item.values),
  };
}

function longestLine(value) {
  return Math.max(
    ...String(value)
      .split("\n")
      .map((line) => line.length),
  );
}

function columnWidth({ column, index, rows }) {
  const longest = Math.max(
    column.label.length,
    ...rows.map((values) => longestLine(values[index])),
  );
  return Math.min(Math.max(longest + 2, MIN_COLUMN_WIDTH), MAX_COLUMN_WIDTH);
}

function styleSheet({ sheet, columnCount, accentColor }) {
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: argb(accentColor) },
  };
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber > 1) {
      row.alignment = { vertical: "top", wrapText: true };
    }
  });
  if (columnCount > 0) {
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: columnCount },
    };
  }
}

// Always a table, one row per item, whatever the template layout: a
// spreadsheet is meant to be filtered and sorted. A notice adds a "Notice"
// column, a gallery an "Image" column with the file name.
async function toXlsx({ model, template }) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "iDig webapp";
  workbook.title = model.title;
  workbook.created = new Date();

  const usedNames = new Set();
  model.groups.forEach((group) => {
    const sheet = workbook.addWorksheet(
      sheetName({ label: group.label, usedNames }),
      { views: [{ state: "frozen", ySplit: 1 }] },
    );
    const { columns, rows } = sheetColumns({ model, group });
    sheet.columns = columns.map((column, index) => ({
      header: column.label,
      key: column.field,
      width: columnWidth({ column, index, rows }),
    }));
    rows.forEach((values) => sheet.addRow(values));
    styleSheet({
      sheet,
      columnCount: columns.length,
      accentColor: template.docx?.accentColor,
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], { type: XLSX_TYPE });
}

export { toXlsx };
