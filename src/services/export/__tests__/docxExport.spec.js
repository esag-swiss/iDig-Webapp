// @vitest-environment node
import { describe, it, expect, beforeAll } from "vitest";
import JSZip from "jszip";
import { buildExportModel } from "@/services/export/exportModel";
import { normalizeTemplate } from "@/services/export/exportTemplates";
import { toDocx } from "@/services/export/docxExport";

const model = {
  title: "Amarynthos – T1",
  date: "02/10/2026",
  count: 3,
  layout: "record",
  skipEmpty: true,
  groups: [
    {
      key: "Artifact",
      label: "Objets",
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

const readableImage = {
  data: new Uint8Array([1, 2, 3]),
  width: 400,
  height: 300,
};

async function unzip(blob) {
  return JSZip.loadAsync(await blob.arrayBuffer());
}

async function documentXml(blob) {
  return (await unzip(blob)).file("word/document.xml").async("string");
}

describe("docxExport", () => {
  describe("toDocx", () => {
    describe("when the template sets the formatting", () => {
      let xml;
      let stylesXml;

      beforeAll(async () => {
        const zip = await unzip(
          await toDocx({
            model,
            template: normalizeTemplate({
              layout: "catalogue",
              docx: {
                orientation: "landscape",
                font: "Georgia",
                pageBreak: "item",
              },
            }),
          }),
        );
        xml = await zip.file("word/document.xml").async("string");
        stylesXml = await zip.file("word/styles.xml").async("string");
      });

      it("should write the title of the document", () => {
        expect(xml).toContain("Amarynthos – T1");
      });

      it("should write every item", () => {
        expect(xml).toContain("FK2");
      });

      it("should use the orientation of the template", () => {
        expect(xml).toContain('w:orient="landscape"');
      });

      it("should break the page before each item", () => {
        expect(xml).toContain("<w:pageBreakBefore/>");
      });

      it("should use the font of the template", () => {
        expect(stylesXml).toContain("Georgia");
      });
    });

    describe("when the template is a notice", () => {
      let xml;

      beforeAll(async () => {
        xml = await documentXml(
          await toDocx({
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
          }),
        );
      });

      it("should keep the bold of the notice", () => {
        expect(xml).toMatch(/<w:b\/>[\s\S]*Cat\. 1/);
      });

      it("should write the rest of the notice", () => {
        expect(xml).toContain(" – Vase");
      });
    });

    describe("when the notice holds images", () => {
      const image = {
        uuid: "UUID-1",
        name: "photo.jpg",
        checksum: "c",
        trench: "T1",
        caption: "Vue de face",
        captionRuns: [
          { text: "Vue", bold: true, italic: false },
          { text: " de face", bold: false, italic: true },
        ],
      };
      const progress = [];
      let zip;
      let xml;

      beforeAll(async () => {
        zip = await unzip(
          await toDocx({
            model: {
              ...model,
              layout: "notice",
              groups: [
                {
                  ...model.groups[0],
                  items: [
                    {
                      heading: "FK1",
                      values: [],
                      notice: [
                        { text: "Cat. 1", bold: true, italic: false },
                        {
                          images: [
                            image,
                            { ...image, uuid: "UUID-2", name: "heic.heic" },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            template: normalizeTemplate({ layout: "notice" }),
            options: {
              loadImage: async (loaded) => new Blob([loaded.name]),
              prepareImage: async ({ blob }) =>
                (await blob.text()).endsWith(".heic") ? null : readableImage,
              onProgress: ({ done, total }) =>
                progress.push(`${done}/${total}`),
            },
          }),
        );
        xml = await zip.file("word/document.xml").async("string");
      });

      it("should embed the photos", () => {
        expect(
          Object.keys(zip.files).some((file) => file.startsWith("word/media/")),
        ).toBe(true);
      });

      it("should write the UUID of each photo", () => {
        expect(xml).toContain("iDig UUID UUID-1");
      });

      it("should keep the bold of the caption", () => {
        expect(xml).toContain(">Vue<");
      });

      it("should keep the italic of the caption", () => {
        expect(xml).toContain("> de face<");
      });

      it("should flag the photos that cannot be read", () => {
        expect(xml).toContain("[heic.heic]");
      });

      it("should report the progress photo by photo", () => {
        expect(progress).toEqual(["1/2", "2/2"]);
      });
    });

    describe.each(["record", "table"])(
      "when the free texts of a %s hold styles and images",
      (layout) => {
        let xml;

        beforeAll(async () => {
          const image = {
            uuid: "UUID-3",
            name: "dessin.png",
            checksum: "c",
            trench: "T1",
            caption: "",
            captionRuns: [],
          };
          xml = await documentXml(
            await toDocx({
              model: {
                ...model,
                layout,
                groups: [
                  {
                    key: "Artifact",
                    label: "Objets",
                    columns: [
                      { field: "Identifier", label: "Identifier" },
                      { text: "{Artifact.image}", label: "Photo" },
                      { text: "**{bd}** cm", label: "Dimensions" },
                    ],
                    items: [
                      {
                        heading: "FK1",
                        values: ["FK1", "dessin.png", "12 cm"],
                        cells: [
                          null,
                          [{ images: [image] }],
                          [
                            { text: "12", bold: true, italic: false },
                            { text: " cm", bold: false, italic: false },
                          ],
                        ],
                      },
                    ],
                  },
                ],
              },
              template: normalizeTemplate({ layout }),
              options: {
                loadImage: async () => new Blob(["x"]),
                prepareImage: async () => readableImage,
              },
            }),
          );
        });

        it("should put the image in its cell", () => {
          expect(xml).toContain("iDig UUID UUID-3");
        });

        it("should keep the bold of the text", () => {
          expect(xml).toMatch(/<w:b\/>[\s\S]*?>12</);
        });

        it("should write the rest of the text", () => {
          expect(xml).toContain("> cm<");
        });
      },
    );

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
      let xml;

      beforeAll(async () => {
        const template = normalizeTemplate({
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
        });
        const childModel = buildExportModel({
          items: [related[0]],
          template,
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
                  "*{Artifact.Identifier}*, {Artifact.Title}.",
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
        xml = await documentXml(await toDocx({ model: childModel, template }));
      });

      it("should write the child notices as a bulleted list", () => {
        expect(xml).toContain("<w:numPr>");
      });

      it("should write the children of a child", () => {
        expect(xml).toContain(">S1 (Charbon)<");
      });

      it("should write a child table as one Word table", () => {
        expect(xml.match(/<w:tbl>/g) ?? []).toHaveLength(1);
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
      ];
      let xml;

      beforeAll(async () => {
        const gallery = normalizeTemplate({
          layout: "gallery",
          fieldsMode: "custom",
          fields: ["**{Artifact.Identifier}**", "{Artifact.Title}"],
          images: { perRow: 3 },
        });
        const galleryModel = buildExportModel({
          items: all.slice(0, 2),
          template: gallery,
          context: {
            lang: "fr",
            itemsByUuid: new Map(
              all.map((item) => [item.IdentifierUUID, item]),
            ),
          },
        });
        xml = await documentXml(
          await toDocx({
            model: galleryModel,
            template: gallery,
            options: {
              loadImage: async (image) => new Blob([image.name]),
              prepareImage: async () => readableImage,
            },
          }),
        );
      });

      it("should embed the preferred image of each item", () => {
        expect(xml).toContain("iDig UUID I1");
      });

      it("should leave out the other images", () => {
        expect(xml).not.toContain("coupe-profil");
      });

      it("should lay out as many columns as thumbnails per row", () => {
        expect(xml.match(/<w:gridCol /g) ?? []).toHaveLength(3);
      });

      it("should keep the place of an item without image", () => {
        expect(xml).toContain(">10-2<");
      });
    });
  });
});
