import { describe, it, expect, beforeEach } from "vitest";
import { buildExportModel } from "@/services/export/exportModel";
import { normalizeTemplate } from "@/services/export/exportTemplates";
import { toMarkdown } from "@/services/export/markdownExport";

const items = [
  {
    IdentifierUUID: "C1",
    Type: "Context",
    Identifier: "10",
    Title: "Floor",
    RelationIncludesUUID: "A2",
  },
  {
    IdentifierUUID: "A2",
    Type: "Artifact",
    Identifier: "2",
    Title: "Coin | bronze",
    Description: "line 1\nline 2",
  },
  { IdentifierUUID: "A1", Type: "Artifact", Identifier: "11", Title: "" },
];

const context = {
  project: "Amarynthos",
  trenchNames: ["T1", "T2"],
  lang: "en",
  fieldLabels: { Title: "Titre" },
  typePluralLabels: { Context: "Contextes", Artifact: "Objets" },
  typeOrder: ["Artifact", "Context"],
  tableFields: ["Identifier", "Title"],
  itemsByUuid: new Map(items.map((item) => [item.IdentifierUUID, item])),
  date: new Date("2026-10-02T12:00:00Z"),
};

function markdownOf({ items, template, context }) {
  return toMarkdown(
    buildExportModel({
      items,
      template: normalizeTemplate(template),
      context,
    }),
  );
}

describe("markdownExport", () => {
  describe("toMarkdown", () => {
    describe("when the template is a listing", () => {
      let markdown;

      beforeEach(() => {
        markdown = markdownOf({
          items,
          template: { layout: "listing" },
          context,
        });
      });

      it("should start with the title of the document", () => {
        expect(markdown).toContain("# Amarynthos – T1, T2");
      });

      it("should write one section per type with its count", () => {
        expect(markdown).toContain("## Objets (2)");
      });

      it("should write the header of the table", () => {
        expect(markdown).toContain("| Identifier | Titre |\n| --- | --- |");
      });

      it("should escape the pipes of the cells", () => {
        expect(markdown).toContain("| 2 | Coin \\| bronze |");
      });
    });

    describe("when the template is a catalogue", () => {
      let markdown;

      beforeEach(() => {
        markdown = markdownOf({
          items,
          template: {
            layout: "catalogue",
            fieldsMode: "custom",
            fields: ["Description"],
          },
          context,
        });
      });

      it("should write one heading per item", () => {
        expect(markdown).toContain("### 2 – Coin \\| bronze");
      });

      it("should write the line breaks of a value as <br>", () => {
        expect(markdown).toContain("- **Description** : line 1<br>line 2");
      });
    });

    it("should write no heading when the record title is empty", () => {
      expect(
        markdownOf({
          items: [items[0]],
          template: {
            layout: "record",
            fieldsMode: "custom",
            itemTitle: "",
            fields: ["{Context.Title}"],
          },
          context,
        }),
      ).not.toContain("###");
    });

    it("should keep the spaces outside the style markers of a notice", () => {
      expect(
        markdownOf({
          items: [
            {
              IdentifierUUID: "A1",
              Type: "Artifact",
              Identifier: "2",
              Title: "Coin",
            },
          ],
          template: {
            id: "n",
            layout: "notice",
            notice: "**FK{Identifier}** – {Title}",
          },
          context: { lang: "en" },
        }),
      ).toContain("**FK2** – Coin");
    });

    describe("when a notice lists children", () => {
      // Context 10 includes Artifact 1, which includes Sample S1; Artifact 2
      // only says it belongs to 10.
      const related = [
        {
          IdentifierUUID: "C10",
          Type: "Context",
          Identifier: "10",
          RelationIncludesUUID: "A1",
        },
        {
          IdentifierUUID: "A1",
          Type: "Artifact",
          Identifier: "10-1",
          Title: "Coupe",
          RelationIncludesUUID: "S1",
        },
        {
          IdentifierUUID: "A2",
          Type: "Artifact",
          Identifier: "10-2",
          Title: "Clou",
          RelationBelongsToUUID: "C10",
        },
        {
          IdentifierUUID: "S1",
          Type: "Sample",
          Identifier: "S1",
          Title: "Charbon",
        },
      ];
      let markdown;

      beforeEach(() => {
        markdown = markdownOf({
          items: [related[0]],
          template: {
            layout: "notice",
            fieldsMode: "custom",
            fields: [
              "**{Context.Identifier}**",
              {
                text: "{Context.Includes.Artifact}",
                useTemplate: "Notices objets",
              },
              {
                text: "{Context.Includes.Artifact}",
                useTemplate: "Tableau objets",
              },
            ],
          },
          context: {
            lang: "fr",
            typePluralLabels: { Artifact: "Objets" },
            itemsByUuid: new Map(
              related.map((item) => [item.IdentifierUUID, item]),
            ),
            templates: [
              normalizeTemplate({
                name: "Notices objets",
                layout: "notice",
                fieldsMode: "custom",
                fields: [
                  "*{Artifact.Identifier}*, {Artifact.Title} ({Context.Identifier}).",
                  {
                    text: "{Artifact.Includes.Sample}",
                    useTemplate: "Liste échantillons",
                  },
                ],
              }),
              normalizeTemplate({
                name: "Liste échantillons",
                layout: "notice",
                fieldsMode: "custom",
                fields: ["{Sample.Identifier} ({Sample.Title})"],
              }),
              normalizeTemplate({
                name: "Tableau objets",
                layout: "table",
                fieldsMode: "custom",
                fields: ["Artifact.Identifier", "Artifact.Title"],
              }),
            ],
          },
        });
      });

      it("should label the list with the plural of the child type", () => {
        expect(markdown).toContain("Objets : ");
      });

      it("should write each child notice as a list item", () => {
        expect(markdown).toContain("- *10-1*, Coupe (10).");
      });

      it("should indent the children of a child", () => {
        expect(markdown).toContain("  - S1 (Charbon)");
      });

      it("should write the rows of a child table as list items", () => {
        expect(markdown).toContain("- 10-2 · Clou");
      });
    });

    it("should write a gallery as images followed by their caption", () => {
      const gallery = [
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
          RelationAttachments: "n=coupe-face.jpg\nd=abc",
        },
      ];
      expect(
        markdownOf({
          items: [gallery[0]],
          template: {
            layout: "gallery",
            fieldsMode: "custom",
            fields: ["**{Artifact.Identifier}**", "{Artifact.Title}"],
          },
          context: {
            ...context,
            itemsByUuid: new Map(
              gallery.map((item) => [item.IdentifierUUID, item]),
            ),
          },
        }),
      ).toContain("![1](coupe-face.jpg)\n\n**10-1**<br>Coupe");
    });
  });
});
