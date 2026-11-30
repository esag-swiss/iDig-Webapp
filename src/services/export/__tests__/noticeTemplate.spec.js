import { describe, it, expect, beforeEach } from "vitest";
import {
  generateNotice,
  migrateNotice,
  noticeFields,
  parseNotice,
  qualifyFields,
  renderNotice,
  runsToText,
} from "@/services/export/noticeTemplate";

const notice =
  "**Cat. {CatalogNumber}**[ (*Pl. {PlateNumber}*)], {Ceram_Form}, {Ceram_Painter}. *{Trench}*, FK{Identifier}.";

const full = {
  CatalogNumber: "12",
  PlateNumber: "3",
  Ceram_Form: "Cratère",
  Ceram_Painter: "Peintre de Berlin",
  Trench: "T1",
  Identifier: "145",
};

function renderedText({ source, item }) {
  return runsToText(
    renderNotice({ source, value: (field) => item[field] ?? "" }).runs,
  );
}

describe("noticeTemplate", () => {
  describe("renderNotice", () => {
    it("should write everything when all fields are filled", () => {
      expect(renderedText({ source: notice, item: full })).toBe(
        "Cat. 12 (Pl. 3), Cratère, Peintre de Berlin. T1, FK145.",
      );
    });

    it("should drop a bracketed group with an empty field", () => {
      expect(
        renderedText({ source: notice, item: { ...full, PlateNumber: "" } }),
      ).toBe("Cat. 12, Cratère, Peintre de Berlin. T1, FK145.");
    });

    it("should drop an empty field with the text just before it", () => {
      expect(
        renderedText({ source: notice, item: { ...full, Ceram_Painter: "" } }),
      ).toBe("Cat. 12 (Pl. 3), Cratère. T1, FK145.");
    });

    it("should drop the separator after an empty field in the middle", () => {
      expect(
        renderedText({ source: notice, item: { ...full, Ceram_Form: "" } }),
      ).toBe("Cat. 12 (Pl. 3), Peintre de Berlin. T1, FK145.");
    });

    it("should keep line breaks", () => {
      expect(
        renderedText({ source: "{A}.\n{B}.", item: { A: "x", B: "y" } }),
      ).toBe("x.\ny.");
    });

    it("should drop a line break before an empty field", () => {
      expect(renderedText({ source: "{A}.\n{B}.", item: { A: "x" } })).toBe(
        "x.",
      );
    });

    it("should not double a full stop already ending a value", () => {
      expect(
        renderedText({ source: "{A}. {B}.", item: { A: "etc.", B: "n° 3." } }),
      ).toBe("etc. n° 3.");
    });

    it("should keep the full stop after an ellipsis", () => {
      expect(renderedText({ source: "{A}.", item: { A: "voir..." } })).toBe(
        "voir....",
      );
    });

    it("should never start with punctuation and keep the final full stop", () => {
      expect(renderedText({ source: notice, item: { Trench: "T2" } })).toBe(
        "T2.",
      );
    });

    it("should write nothing when every field is empty", () => {
      expect(renderedText({ source: notice, item: {} })).toBe("");
    });

    it("should keep the style of the template, never the one of the values", () => {
      expect(
        renderNotice({ source: "**{Title}** *x*", value: () => "a *b* c" })
          .runs,
      ).toEqual([
        { text: "a *b* c", bold: true, italic: false },
        { text: " ", bold: false, italic: false },
        { text: "x", bold: false, italic: true },
      ]);
    });

    it("should report the hidden pieces and their empty fields", () => {
      const { pieces } = renderNotice({
        source: notice,
        value: (field) => (field === "PlateNumber" ? "" : (full[field] ?? "")),
      });
      expect(pieces.find((piece) => !piece.shown)).toMatchObject({
        text: "[ (Pl. {PlateNumber})]",
        emptyFields: ["PlateNumber"],
      });
    });

    describe("when the notice comes from an Excel formula", () => {
      const ceramic =
        "[Cat. 000 (pl. ###) ]{Ceram_Form} {Ceram_Type} {Ceram_Tech}, {Ceram_Painter}. {Trench}, FK{Identifier}, {InventoryNumber}. [Dm. bord {Ceram_Diam_bd} cm ; ][ht. {Ceram_Height} cm ; ][ép. panse {Ceram_Thickness} cm][ ; {Ceram_Volume} dl]. {Ceram_Segment}. {Ceram_Décor}. Analyse : {Ceram_Analysis_Microresidues}. {Ceram_Parallel}.";
      const item = {
        Ceram_Form: "Coupe",
        Ceram_Tech: "à figures rouges",
        Trench: "T3",
        Identifier: "1203",
        InventoryNumber: "INV 55",
        Ceram_Thickness: "0,4",
        Ceram_Décor: "Palmettes",
      };

      it("should keep the fixed opening and the accented field names, and drop the empty parts", () => {
        expect(renderedText({ source: ceramic, item })).toBe(
          "Cat. 000 (pl. ###) Coupe à figures rouges. T3, FK1203, INV 55. ép. panse 0,4 cm. Palmettes.",
        );
      });

      it("should drop the measures with their full stop when there is none", () => {
        expect(
          renderedText({
            source: ceramic,
            item: { ...item, Ceram_Thickness: "" },
          }),
        ).toBe(
          "Cat. 000 (pl. ###) Coupe à figures rouges. T3, FK1203, INV 55. Palmettes.",
        );
      });
    });

    describe("when the notice holds images", () => {
      const source = "**{Identifier}**{image}. Vues : {images}";
      const images = (token) =>
        token === "image" ? [{ uuid: "P1" }] : [{ uuid: "P1" }, { uuid: "P2" }];
      let runs;

      beforeEach(() => {
        ({ runs } = renderNotice({
          source,
          value: (field) => ({ Identifier: "12" })[field] ?? "",
          images,
        }));
      });

      it("should put {image} in a run of its own", () => {
        expect(runs[1].images.map((image) => image.uuid)).toEqual(["P1"]);
      });

      it("should put {images} in a run of its own", () => {
        expect(runs[3].images).toHaveLength(2);
      });

      it("should keep the text around the images", () => {
        expect(runsToText(runs)).toBe("12. Vues : ");
      });
    });

    it("should drop the text before an image that is missing", () => {
      expect(
        renderedText({
          source: "**{Identifier}**{image}. Vues : {images}",
          item: { Identifier: "12" },
        }),
      ).toBe("12");
    });

    it("should accept {Type.image} for the images", () => {
      expect(
        renderNotice({
          source: "A[, {Artifact.image}]",
          value: () => "",
          images: (token) => (token === "image" ? [{ uuid: "1" }] : []),
        }).runs,
      ).toEqual([
        { text: "A, ", bold: false, italic: false },
        { images: [{ uuid: "1" }] },
      ]);
    });
  });

  describe("parseNotice", () => {
    it("should keep underscores in field names and escaped characters", () => {
      expect(parseNotice("\\[{Ceram_Form_2}\\] \\*")).toEqual([
        { type: "text", text: "[", bold: false, italic: false },
        { type: "field", field: "Ceram_Form_2", bold: false, italic: false },
        { type: "text", text: "] *", bold: false, italic: false },
      ]);
    });
  });

  describe("noticeFields", () => {
    it("should list the fields in order", () => {
      expect(noticeFields(notice)).toEqual([
        "CatalogNumber",
        "PlateNumber",
        "Ceram_Form",
        "Ceram_Painter",
        "Trench",
        "Identifier",
      ]);
    });

    it("should read a field whose name holds a space", () => {
      expect(
        noticeFields("{Context.Sediment Description} and {Width (cm)}"),
      ).toEqual(["Context.Sediment Description", "Width (cm)"]);
    });

    it("should not take a padded name for a field", () => {
      expect(noticeFields("{ Title }")).toEqual([]);
    });
  });

  describe("migrateNotice", () => {
    it("should turn the blocks of the first version into free text", () => {
      expect(
        migrateNotice(["**{Identifier}**", { separator: " – " }, "{Title}"]),
      ).toBe("[**{Identifier}**] – [{Title}]");
    });

    it("should keep a notice that is already free text", () => {
      expect(migrateNotice("{Title}")).toBe("{Title}");
    });

    it("should give the default notice when there is none", () => {
      expect(migrateNotice(undefined)).toContain("{Identifier}");
    });
  });

  describe("qualifyFields", () => {
    it("should add the type to the fields written without one", () => {
      expect(
        qualifyFields({
          source: "{Identifier}{Title} \\{x} {Context.Title} {image}",
          type: "Artifact",
        }),
      ).toBe(
        "{Artifact.Identifier}{Artifact.Title} \\{x} {Context.Title} {Artifact.image}",
      );
    });

    it("should leave the fields as they are without a type", () => {
      expect(qualifyFields({ source: "{Title}", type: "" })).toBe("{Title}");
    });
  });

  describe("generateNotice", () => {
    it("should make a starting text from a list of fields", () => {
      expect(
        generateNotice([
          { field: "Identifier", label: "N°" },
          { field: "Title", label: "Titre *" },
        ]),
      ).toBe("N° : {Identifier}; Titre \\* : {Title}.");
    });
  });
});
