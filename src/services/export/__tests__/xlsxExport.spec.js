// @vitest-environment node
import { describe, it, expect, beforeAll } from "vitest";
import ExcelJS from "exceljs";
import { buildExportModel } from "@/services/export/exportModel";
import { normalizeTemplate } from "@/services/export/exportTemplates";
import { toXlsx } from "@/services/export/xlsxExport";

const model = {
  title: "Amarynthos – T1",
  date: "02/10/2026",
  count: 3,
  layout: "listing",
  skipEmpty: true,
  groups: [
    {
      key: "Artifact",
      label: "Objets: inventaire [2026]",
      columns: [
        { field: "Identifier", label: "Identifier" },
        { field: "Description", label: "Description" },
      ],
      items: [
        { heading: "FK1", values: ["FK1", "line 1\nline 2"] },
        { heading: "FK2", values: ["FK2", ""] },
      ],
    },
    {
      key: "Context",
      label: "Contextes",
      columns: [{ field: "Identifier", label: "Identifier" }],
      items: [{ heading: "10", values: ["10"] }],
    },
  ],
};

async function workbookOf({ model, template }) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(
    await (await toXlsx({ model, template })).arrayBuffer(),
  );
  return workbook;
}

function rowValues({ sheet, row }) {
  return sheet.getRow(row).values.slice(1);
}

describe("xlsxExport", () => {
  describe("toXlsx", () => {
    describe("when the template is a listing", () => {
      let workbook;

      beforeAll(async () => {
        workbook = await workbookOf({
          model,
          template: normalizeTemplate({ layout: "listing" }),
        });
      });

      it("should write one sheet per type, without the characters Excel forbids", () => {
        expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
          "Objets  inventaire  2026",
          "Contextes",
        ]);
      });

      it("should write a header row", () => {
        expect(rowValues({ sheet: workbook.worksheets[0], row: 1 })).toEqual([
          "Identifier",
          "Description",
        ]);
      });

      it("should keep the line breaks of a value", () => {
        expect(rowValues({ sheet: workbook.worksheets[0], row: 2 })).toEqual([
          "FK1",
          "line 1\nline 2",
        ]);
      });

      it("should write one row per item", () => {
        expect(workbook.worksheets[0].rowCount).toBe(3);
      });
    });

    describe("when two types have the same long label", () => {
      let names;

      beforeAll(async () => {
        const label = "x".repeat(40);
        const workbook = await workbookOf({
          model: {
            ...model,
            groups: model.groups.map((group) => ({ ...group, label })),
          },
          template: normalizeTemplate({ layout: "listing" }),
        });
        names = workbook.worksheets.map((sheet) => sheet.name);
      });

      it("should truncate the sheet name to 31 characters", () => {
        expect(names[0]).toBe("x".repeat(31));
      });

      it("should number the duplicate sheet name", () => {
        expect(names[1]).toBe("x".repeat(27) + " (2)");
      });
    });

    describe("when the template is a notice", () => {
      let sheet;

      beforeAll(async () => {
        const workbook = await workbookOf({
          model: {
            ...model,
            layout: "notice",
            groups: [
              {
                ...model.groups[0],
                items: [
                  {
                    heading: "FK1",
                    values: ["FK1", "Vase"],
                    notice: [
                      { text: "Cat. 1", bold: true, italic: false },
                      { text: " – Vase", bold: false, italic: false },
                    ],
                  },
                ],
              },
            ],
          },
          template: normalizeTemplate({ layout: "notice" }),
        });
        sheet = workbook.worksheets[0];
      });

      it("should add a Notice column", () => {
        expect(rowValues({ sheet, row: 1 })).toEqual([
          "Identifier",
          "Description",
          "Notice",
        ]);
      });

      it("should write the notice as plain text", () => {
        expect(sheet.getRow(2).values[3]).toBe("Cat. 1 – Vase");
      });
    });

    describe("when the template is a gallery", () => {
      let sheet;

      beforeAll(async () => {
        const all = [
          {
            IdentifierUUID: "A1",
            Type: "Artifact",
            Identifier: "10-1",
            Title: "Coupe",
            RelationIncludesUUID: "I1",
          },
          {
            IdentifierUUID: "I1",
            Type: "Image",
            Identifier: "1",
            Title: "Face",
            Rating: "1",
            RelationAttachments: "n=coupe-face.jpg\nd=abc",
          },
        ];
        const gallery = normalizeTemplate({
          layout: "gallery",
          fieldsMode: "custom",
          fields: ["**{Artifact.Identifier}**", "{Artifact.Title}"],
        });
        const workbook = await workbookOf({
          model: buildExportModel({
            items: [all[0]],
            template: gallery,
            context: {
              lang: "fr",
              fieldLabels: { Title: "Titre" },
              itemsByUuid: new Map(
                all.map((item) => [item.IdentifierUUID, item]),
              ),
            },
          }),
          template: gallery,
        });
        sheet = workbook.worksheets[0];
      });

      it("should add an Image column", () => {
        expect(rowValues({ sheet, row: 1 })).toEqual([
          "Identifier",
          "Titre",
          "Image",
        ]);
      });

      it("should write the file name of the preferred image", () => {
        expect(rowValues({ sheet, row: 2 })).toEqual([
          "10-1",
          "Coupe",
          "coupe-face.jpg",
        ]);
      });
    });
  });
});
