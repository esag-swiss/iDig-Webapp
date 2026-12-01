import { describe, it, expect, beforeEach } from "vitest";
import {
  buildExportModel,
  cellText,
  exportFileName,
  formatValue,
  recordRows,
  resolveField,
} from "@/services/export/exportModel";
import { normalizeTemplate } from "@/services/export/exportTemplates";
import { runsToText } from "@/services/export/noticeTemplate";

const items = [
  {
    IdentifierUUID: "C1",
    Type: "Context",
    Identifier: "10",
    Title: "Floor",
    DateEarliest: "2024-07-23T08:00:00Z",
    RelationIncludesUUID: "A2",
    CoverageSerialized: "0x1p+0",
    RightsSidelined: "0",
    Trench: "T1",
  },
  {
    IdentifierUUID: "A2",
    Type: "Artifact",
    Identifier: "2",
    Title: "Coin | bronze",
    Description: "line 1\nline 2",
    RightsLocked: "1",
  },
  { IdentifierUUID: "A1", Type: "Artifact", Identifier: "11", Title: "" },
];

const context = {
  project: "Amarynthos",
  trenchNames: ["T1", "T2"],
  lang: "en",
  fieldLabels: { Title: "Titre" },
  typeLabels: { Context: "Contexte", Artifact: "Objet" },
  typePluralLabels: { Context: "Contextes", Artifact: "Objets" },
  typeOrder: ["Artifact", "Context"],
  tableFields: ["Identifier", "Title"],
  itemsByUuid: new Map(items.map((item) => [item.IdentifierUUID, item])),
  date: new Date("2026-10-02T12:00:00Z"),
};

function contextWith(list) {
  return {
    ...context,
    itemsByUuid: new Map(list.map((item) => [item.IdentifierUUID, item])),
  };
}

function firstGroup({ items, template, context }) {
  return buildExportModel({
    items,
    template: normalizeTemplate(template),
    context,
  }).groups[0];
}

describe("exportModel", () => {
  describe("formatValue", () => {
    it("should write a date in the day/month/year format", () => {
      expect(
        formatValue({ field: "DateEarliest", item: items[0], context }),
      ).toBe("23/07/2024");
    });

    it("should write a true boolean as a check mark", () => {
      expect(
        formatValue({ field: "RightsLocked", item: items[1], context }),
      ).toBe("✓");
    });

    it("should write the label of the type", () => {
      expect(formatValue({ field: "Type", item: items[0], context })).toBe(
        "Contexte",
      );
    });

    it("should write a link with the type and identifier of the linked item", () => {
      expect(
        formatValue({ field: "RelationIncludesUUID", item: items[0], context }),
      ).toBe("Objet 2");
    });

    it("should write nothing for a missing field", () => {
      expect(formatValue({ field: "Missing", item: items[0], context })).toBe(
        "",
      );
    });
  });

  describe("resolveField", () => {
    it("should read a field written with the type of the item", () => {
      expect(
        resolveField({ field: "Context.Title", chain: [items[0]], context }),
      ).toBe("Floor");
    });

    it("should read a field written without a type", () => {
      expect(resolveField({ field: "Title", chain: [items[0]], context })).toBe(
        "Floor",
      );
    });

    it("should read the exported item when the type is not in the chain", () => {
      expect(
        resolveField({ field: "Artifact.Title", chain: [items[0]], context }),
      ).toBe("Floor");
    });

    describe("when the field is a relation", () => {
      const related = [
        {
          IdentifierUUID: "C10",
          Type: "Context",
          Identifier: "10",
          RelationIncludesUUID: "A1",
        },
        { IdentifierUUID: "C11", Type: "Context", Identifier: "11" },
        { IdentifierUUID: "A1", Type: "Artifact", Identifier: "10-1" },
        {
          IdentifierUUID: "A2",
          Type: "Artifact",
          Identifier: "10-2",
          RelationBelongsToUUID: "C10",
        },
      ];
      const relatedContext = contextWith(related);

      it("should give the identifiers of the related items", () => {
        expect(
          resolveField({
            field: "Context.Includes.Artifact",
            chain: [related[0]],
            context: relatedContext,
          }),
        ).toBe("10-1, 10-2");
      });

      it("should give nothing when no item is related", () => {
        expect(
          resolveField({
            field: "Context.Includes.Artifact",
            chain: [related[1]],
            context: relatedContext,
          }),
        ).toBe("");
      });
    });
  });

  describe("cellText", () => {
    it("should join the texts of the runs", () => {
      expect(
        cellText([
          { text: "10", bold: true, italic: false },
          { text: " – Floor", bold: false, italic: false },
        ]),
      ).toBe("10 – Floor");
    });
  });

  describe("buildExportModel", () => {
    describe("when the template is a listing", () => {
      let model;

      beforeEach(() => {
        model = buildExportModel({
          items,
          template: normalizeTemplate({ layout: "listing" }),
          context,
        });
      });

      it("should title the document with the project and the trenches", () => {
        expect(model.title).toBe("Amarynthos – T1, T2");
      });

      it("should group the items by type in the order of the preferences", () => {
        expect(model.groups.map((group) => group.label)).toEqual([
          "Objets",
          "Contextes",
        ]);
      });

      it("should sort the items naturally", () => {
        expect(model.groups[0].items.map((item) => item.values[0])).toEqual([
          "2",
          "11",
        ]);
      });

      it("should use the visible fields with their labels as columns", () => {
        expect(model.groups[0].columns).toEqual([
          { field: "Identifier", label: "Identifier" },
          { field: "Title", label: "Titre" },
        ]);
      });
    });

    describe("when the template exports every filled field", () => {
      let model;
      let contextFields;

      beforeEach(() => {
        model = buildExportModel({
          items,
          template: normalizeTemplate({
            layout: "catalogue",
            fieldsMode: "all",
          }),
          context,
        });
        contextFields = model.groups[1].columns.map((column) => column.field);
      });

      it("should keep the relations", () => {
        expect(contextFields).toContain("RelationIncludesUUID");
      });

      it.each(["IdentifierUUID", "CoverageSerialized", "Trench"])(
        "should leave out the technical field %s",
        (field) => {
          expect(contextFields).not.toContain(field);
        },
      );

      it("should leave out a false boolean, shown as empty", () => {
        expect(contextFields).not.toContain("RightsSidelined");
      });

      it("should use the Identifier as the heading of an item without title", () => {
        expect(model.groups[0].items[1].heading).toBe("11");
      });
    });

    it("should use the custom field list in its order", () => {
      expect(
        firstGroup({
          items,
          template: { fieldsMode: "custom", fields: ["Title", "Type"] },
          context,
        }).columns.map((column) => column.field),
      ).toEqual(["Title", "Type"]);
    });

    describe("when a table has custom columns with labels and free texts", () => {
      let artifacts;

      beforeEach(() => {
        artifacts = firstGroup({
          items,
          template: {
            layout: "table",
            fieldsMode: "custom",
            fields: [
              "Identifier",
              { label: "", text: "{Artifact.Title}" },
              { label: "Desc.", text: "**{Artifact.Identifier}**[ – {Title}]" },
            ],
            skipEmpty: false,
          },
          context,
        });
      });

      it("should label a single field with its own label and keep the given labels", () => {
        expect(artifacts.columns.map((column) => column.label)).toEqual([
          "Identifier",
          "Titre",
          "Desc.",
        ]);
      });

      it("should write the free texts as plain values", () => {
        expect(artifacts.items[0].values).toEqual([
          "2",
          "Coin | bronze",
          "2 – Coin | bronze",
        ]);
      });

      it("should give no styled cell to a single field", () => {
        expect(artifacts.items[0].cells[1]).toBeNull();
      });

      it("should keep the styles of a free text in its cell", () => {
        expect(artifacts.items[1].cells[2]).toEqual([
          { text: "11", bold: true, italic: false },
        ]);
      });
    });

    describe("when a table has an empty column", () => {
      let contexts;

      beforeEach(() => {
        contexts = firstGroup({
          items: [items[0]],
          template: {
            layout: "table",
            fieldsMode: "custom",
            fields: ["Identifier", "Description"],
          },
          context,
        });
      });

      it("should leave the column out", () => {
        expect(contexts.columns.map((column) => column.field)).toEqual([
          "Identifier",
        ]);
      });

      it("should leave its values out", () => {
        expect(contexts.items[0].values).toEqual(["10"]);
      });
    });

    it("should write a notice from the fields of the mode", () => {
      expect(
        firstGroup({
          items: [items[0]],
          template: { layout: "notice", fieldsMode: "visible" },
          context,
        }).items[0].notice,
      ).toEqual([
        { text: "Identifier : 10; Titre : Floor.", bold: false, italic: false },
      ]);
    });

    describe("when a notice of the first versions is exported", () => {
      let group;

      beforeEach(() => {
        group = firstGroup({
          items: [
            {
              IdentifierUUID: "A1",
              Type: "Artifact",
              Identifier: "2",
              Title: "Coin",
            },
            {
              IdentifierUUID: "A2",
              Type: "Artifact",
              Identifier: "1",
              Title: "",
            },
          ],
          template: {
            id: "n",
            layout: "notice",
            notice: "**FK{Identifier}** – {Title}",
          },
          context: { lang: "en" },
        });
      });

      it("should build one notice per item, in sort order", () => {
        expect(group.items.map((item) => runsToText(item.notice))).toEqual([
          "FK1",
          "FK2 – Coin",
        ]);
      });

      it("should keep the fields of the notice as columns", () => {
        expect(group.columns.map((column) => column.field)).toEqual([
          "Identifier",
          "Title",
        ]);
      });
    });

    describe("when a custom notice has several entries", () => {
      let coin;
      let untitled;

      beforeEach(() => {
        [coin, untitled] = firstGroup({
          items: items.slice(1),
          template: {
            layout: "notice",
            fieldsMode: "custom",
            fields: [
              { label: "", text: "**{Artifact.Identifier}**" },
              { label: "ignored", text: "{Artifact.Title}" },
              "Identifier",
            ],
          },
          context,
        }).items;
      });

      it("should write one line per entry", () => {
        expect(coin.notice).toEqual([
          { text: "2", bold: true, italic: false },
          { text: "\nCoin | bronze\n2", bold: false, italic: false },
        ]);
      });

      it("should drop the empty entries", () => {
        expect(untitled.notice).toEqual([
          { text: "11", bold: true, italic: false },
          { text: "\n11", bold: false, italic: false },
        ]);
      });
    });

    describe("when the visible or filled fields include images", () => {
      const withImage = [
        {
          IdentifierUUID: "A9",
          Type: "Artifact",
          Identifier: "9",
          Title: "Vase",
          RelationIncludesUUID: "I1",
        },
        {
          IdentifierUUID: "I1",
          Type: "Image",
          Identifier: "1",
          Title: "Face",
          RelationAttachments: "n=vase.jpg\nd=abc",
        },
      ];
      const imageContext = { ...contextWith(withImage), imagesLabel: "Photos" };

      function imageTable(position) {
        return firstGroup({
          items: [withImage[0]],
          template: {
            layout: "table",
            fieldsMode: "visible",
            images: { include: "image", position },
          },
          context: imageContext,
        });
      }

      it("should add an image column at the end of a table", () => {
        expect(imageTable("end").columns.map((column) => column.label)).toEqual(
          ["Identifier", "Titre", "Photos"],
        );
      });

      it("should write the file name as the value of the image column", () => {
        expect(imageTable("end").items[0].values[2]).toBe("vase.jpg");
      });

      it("should put the image in the cell of the image column", () => {
        expect(imageTable("end").items[0].cells[2][0].images[0].name).toBe(
          "vase.jpg",
        );
      });

      it("should add the image column first when asked", () => {
        expect(imageTable("start").columns[0].label).toBe("Photos");
      });

      describe("when the template is a generated notice", () => {
        let runs;

        beforeEach(() => {
          runs = firstGroup({
            items: [withImage[0]],
            template: {
              layout: "notice",
              fieldsMode: "visible",
              images: { include: "images" },
            },
            context: imageContext,
          }).items[0].notice;
        });

        it("should write the fields first", () => {
          expect(runs[0].text).toBe("Identifier : 9; Titre : Vase.");
        });

        it("should add the images after the fields", () => {
          expect(runs[1].images).toHaveLength(1);
        });
      });
    });

    describe("when a field name holds a space", () => {
      const spaced = [
        {
          IdentifierUUID: "C9",
          Type: "Context",
          Identifier: "9",
          "Sediment Description": "Brown silt",
        },
      ];

      it("should read the field", () => {
        expect(
          firstGroup({
            items: spaced,
            template: {
              layout: "record",
              fieldsMode: "custom",
              itemTitle: "{Identifier}",
              fields: ["Silt: {Context.Sediment Description}"],
            },
            context: contextWith(spaced),
          }).items[0].values,
        ).toEqual(["Silt: Brown silt"]);
      });

      it("should write no heading when the record title is empty", () => {
        expect(
          firstGroup({
            items: spaced,
            template: {
              layout: "record",
              fieldsMode: "custom",
              itemTitle: "",
              fields: ["{Context.Sediment Description}"],
            },
            context: contextWith(spaced),
          }).items[0].heading,
        ).toBe("");
      });
    });

    describe("when the record has a title", () => {
      function heading(itemTitle) {
        return firstGroup({
          items: [items[2]],
          template: { layout: "record", itemTitle },
          context,
        }).items[0].heading;
      }

      it.each(["-", "Objet"])(
        "should keep the text without fields %s as it is",
        (itemTitle) => {
          expect(heading(itemTitle)).toBe(itemTitle);
        },
      );

      it.each(["{Identifier} – {Title}", "{Title} – {Identifier}"])(
        "should drop the separators of the empty fields in %s",
        (itemTitle) => {
          expect(heading(itemTitle)).toBe("11");
        },
      );

      it("should fall back to the Identifier when every field is empty", () => {
        expect(heading("{Title}")).toBe("11");
      });

      it("should write no heading for an empty title", () => {
        expect(heading("")).toBe("");
      });

      describe("when the title is styled", () => {
        let row;

        beforeEach(() => {
          row = firstGroup({
            items: [items[0]],
            template: {
              layout: "record",
              itemTitle: "**{Identifier}** *{Title}*",
            },
            context,
          }).items[0];
        });

        it("should write the heading as plain text", () => {
          expect(row.heading).toBe("10 Floor");
        });

        it("should keep the bold and italic in the heading runs", () => {
          expect(row.headingRuns).toEqual([
            { text: "10", bold: true, italic: false },
            { text: " ", bold: false, italic: false },
            { text: "Floor", bold: false, italic: true },
          ]);
        });
      });

      it("should keep the bold of a title without fields", () => {
        expect(
          firstGroup({
            items: [items[0]],
            template: { layout: "record", itemTitle: "**Objet**" },
            context,
          }).items[0].headingRuns,
        ).toEqual([{ text: "Objet", bold: true, italic: false }]);
      });
    });

    describe("when a field lists children written with another template", () => {
      // Context 10 includes Artifact 1; Artifact 2 only says it belongs to
      // 10. Artifact 1 includes Sample S1.
      const related = [
        {
          IdentifierUUID: "C10",
          Type: "Context",
          Identifier: "10",
          Title: "Remblai",
          RelationIncludesUUID: "A1",
        },
        {
          IdentifierUUID: "C11",
          Type: "Context",
          Identifier: "11",
          Title: "Sol",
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
      const contexts = related.slice(0, 2);
      const childContext = {
        lang: "fr",
        typePluralLabels: { Artifact: "Objets", Sample: "Échantillons" },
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
          normalizeTemplate({
            name: "Boucle",
            layout: "notice",
            fieldsMode: "custom",
            fields: [
              "{Context.Identifier}",
              { text: "{Context.Includes.Artifact}", useTemplate: "Boucle" },
            ],
          }),
        ],
      };

      describe("when the children are notices on several levels", () => {
        let remblai;
        let sol;
        let coupe;
        let clou;

        beforeEach(() => {
          [remblai, sol] = firstGroup({
            items: contexts,
            template: {
              name: "Notices contextes",
              layout: "notice",
              fieldsMode: "custom",
              fields: [
                "**{Context.Identifier}** – {Context.Title}.",
                {
                  label: "Mobilier",
                  text: "{Context.Includes.Artifact}",
                  useTemplate: "Notices objets",
                },
              ],
            },
            context: childContext,
          }).items;
          [coupe, clou] = remblai.notice[4].children.groups[0].items;
        });

        it("should put the label of the entry before the children", () => {
          expect(
            remblai.notice.map((run) => run.text ?? Object.keys(run)[0]),
          ).toEqual([
            "10",
            " – Remblai.",
            "paragraph",
            "Mobilier : ",
            "children",
          ]);
        });

        it("should write the children with the layout of their template", () => {
          expect(remblai.notice[4].children.layout).toBe("notice");
        });

        it("should read the fields of the parent in a child", () => {
          expect(runsToText(coupe.notice.slice(0, 3))).toBe(
            "10-1, Coupe (10).",
          );
        });

        it("should nest the children of a child", () => {
          expect(
            coupe.notice[coupe.notice.length - 1].children.groups[0].items,
          ).toHaveLength(1);
        });

        it("should write no list for a child without children", () => {
          expect(clou.notice.some((run) => run.children)).toBe(false);
        });

        it("should write neither the label nor the list for a parent without children", () => {
          expect(cellText(sol.notice)).toBe("11 – Sol.");
        });
      });

      describe("when the children are a table in a record line", () => {
        let group;

        beforeEach(() => {
          group = firstGroup({
            items: contexts,
            template: {
              layout: "record",
              fieldsMode: "custom",
              fields: [
                "Context.Identifier",
                {
                  text: "{Context.Includes.Artifact}",
                  useTemplate: "Tableau objets",
                },
              ],
            },
            context: childContext,
          });
        });

        it("should label the line with the plural of the child type", () => {
          expect(group.columns[1].label).toBe("Objets");
        });

        it("should write the children as plain text in the values", () => {
          expect(group.items[0].values[1]).toBe("10-1 – Coupe; 10-2 – Clou");
        });

        it("should keep the children model in the cell", () => {
          expect(group.items[0].cells[1][0].children.layout).toBe("table");
        });

        it("should write nothing for a parent without children", () => {
          expect(group.items[1].values[1]).toBe("");
        });
      });

      it("should stop a template that calls itself", () => {
        expect(
          cellText(
            buildExportModel({
              items: [related[0]],
              template: childContext.templates.find(
                (template) => template.name === "Boucle",
              ),
              context: childContext,
            }).groups[0].items[0].notice,
          ),
        ).toBe("10\n10-1, 10-2");
      });
    });

    describe("when the template is a gallery", () => {
      const all = [
        {
          IdentifierUUID: "A1",
          Type: "Artifact",
          Identifier: "10-1",
          Title: "Coupe",
          RelationIncludesUUID: "I2\nI1",
          RelationBelongsToUUID: "C1",
        },
        {
          IdentifierUUID: "A2",
          Type: "Artifact",
          Identifier: "10-2",
          Title: "",
        },
        {
          IdentifierUUID: "I1",
          Type: "Image",
          Identifier: "1",
          Title: "Face",
          Rating: "1",
          RelationAttachments: "n=coupe-face.jpg\nd=abc",
        },
        {
          IdentifierUUID: "I2",
          Type: "Image",
          Identifier: "2",
          Title: "Profil",
          Rating: "2",
          RelationAttachments: "n=coupe-profil.jpg\nd=def",
        },
        {
          IdentifierUUID: "C1",
          Type: "Context",
          Identifier: "10",
          RelationIncludesUUID: "A1",
        },
      ];
      const artifacts = all.slice(0, 2);
      const galleryContext = {
        ...contextWith(all),
        lang: "fr",
        typePluralLabels: { Artifact: "Objets" },
      };
      const gallery = normalizeTemplate({
        name: "Galerie objets",
        layout: "gallery",
        fieldsMode: "custom",
        fields: ["**{Artifact.Identifier}**", "{Artifact.Title}"],
        images: { perRow: 3 },
      });

      describe("when the fields are custom", () => {
        let first;
        let second;

        beforeEach(() => {
          [first, second] = buildExportModel({
            items: artifacts,
            template: gallery,
            context: galleryContext,
          }).groups[0].items;
        });

        it("should give each item its preferred image", () => {
          expect(first.thumb.name).toBe("coupe-face.jpg");
        });

        it("should write the caption one entry per line", () => {
          expect(cellText(first.caption)).toBe("10-1\nCoupe");
        });

        it("should keep the styles of the caption", () => {
          expect(first.caption[0]).toMatchObject({ text: "10-1", bold: true });
        });

        it("should keep the place of an item without image", () => {
          expect(second.thumb).toBeNull();
        });

        it("should caption an item without title with its number", () => {
          expect(cellText(second.caption)).toBe("10-2");
        });
      });

      describe("when the fields are the visible ones", () => {
        let group;

        beforeEach(() => {
          group = firstGroup({
            items: artifacts,
            template: {
              layout: "gallery",
              fieldsMode: "visible",
              images: { include: "images" },
            },
            context: {
              ...galleryContext,
              tableFields: ["Identifier", "Title"],
            },
          });
        });

        it("should never add the image as a column", () => {
          expect(group.columns.map((column) => column.field)).toEqual([
            "Identifier",
            "Title",
          ]);
        });

        it("should write the values without labels", () => {
          expect(cellText(group.items[0].caption)).toBe("10-1\nCoupe");
        });
      });

      describe("when a visible column name holds a dot", () => {
        let row;

        beforeEach(() => {
          row = firstGroup({
            items: [
              {
                IdentifierUUID: "A9",
                Type: "Artifact",
                Identifier: "9",
                Title: "Coupe",
                "Inv. No": "55",
                Material: "Fer",
                Period: "",
                Weight: "12",
              },
            ],
            template: { layout: "gallery", fieldsMode: "visible" },
            context: {
              ...galleryContext,
              tableFields: [
                "Identifier",
                "Title",
                "Inv. No",
                "Material",
                "Period",
                "Weight",
              ],
            },
          }).items[0];
        });

        it("should show every filled visible column in the caption", () => {
          expect(cellText(row.caption)).toBe("9\nCoupe\n55\nFer\n12");
        });

        it("should read the value of the column", () => {
          expect(row.values[2]).toBe("55");
        });
      });

      describe("when the gallery is the template of children", () => {
        let children;

        beforeEach(() => {
          const parent = normalizeTemplate({
            name: "Notices contextes",
            layout: "notice",
            fieldsMode: "custom",
            fields: [
              "{Context.Identifier}",
              {
                text: "{Context.Includes.Artifact}",
                useTemplate: "Galerie objets",
              },
            ],
          });
          children = buildExportModel({
            items: [all[4]],
            template: parent,
            context: { ...galleryContext, templates: [parent, gallery] },
          }).groups[0].items[0].notice.find((run) => run.children).children;
        });

        it("should keep the gallery layout", () => {
          expect(children.layout).toBe("gallery");
        });

        it("should give the children their preferred image", () => {
          expect(children.groups[0].items[0].thumb.name).toBe("coupe-face.jpg");
        });
      });

      it("should give the images of a record their caption", () => {
        const row = firstGroup({
          items: [artifacts[0]],
          template: {
            layout: "record",
            fieldsMode: "filled",
            images: { include: "images" },
          },
          context: galleryContext,
        }).items[0];
        expect(
          row.cells
            .filter(Boolean)
            .flat()[0]
            .images.map((image) => image.caption),
        ).toEqual(["Face", "Profil"]);
      });
    });
  });

  describe("recordRows", () => {
    it("should drop the empty values when asked", () => {
      const group = firstGroup({
        items,
        template: { fieldsMode: "custom", fields: ["Title", "Type"] },
        context,
      });
      expect(
        recordRows({ group, item: group.items[1], skipEmpty: true }),
      ).toEqual([{ label: "Type", value: "Objet", runs: null }]);
    });
  });

  describe("exportFileName", () => {
    it("should replace the characters a file name cannot hold", () => {
      const model = buildExportModel({
        items,
        template: normalizeTemplate({ layout: "listing" }),
        context: { ...context, project: "A/B" },
      });
      expect(exportFileName({ model, extension: "docx" })).toBe(
        "A-B – T1, T2.docx",
      );
    });
  });
});
