import { describe, it, expect, beforeEach } from "vitest";
import {
  DEFAULT_TEMPLATES,
  loadTemplates,
  saveTemplates,
  parseTemplatesFile,
  normalizeTemplate,
} from "@/services/export/exportTemplates";

describe("exportTemplates", () => {
  beforeEach(() => localStorage.clear());

  describe("loadTemplates", () => {
    it("should give the default templates when nothing is saved", () => {
      expect(loadTemplates().map((template) => template.id)).toEqual(
        DEFAULT_TEMPLATES.map((template) => template.id),
      );
    });

    it("should give the default templates when the saved value is not JSON", () => {
      localStorage.setItem("exportTemplates", "{not json");
      expect(loadTemplates()).toHaveLength(DEFAULT_TEMPLATES.length);
    });

    describe("when a template was saved without some options", () => {
      let template;

      beforeEach(() => {
        saveTemplates([
          { id: "x", name: "Mine", layout: "catalogue", docx: {} },
        ]);
        [template] = loadTemplates();
      });

      it("should keep its name", () => {
        expect(template.name).toBe("Mine");
      });

      it("should fill the missing Word options", () => {
        expect(template.docx.font).toBe("Calibri");
      });

      it("should fill the missing fields", () => {
        expect(template.fields).toEqual([]);
      });
    });
  });

  describe("parseTemplatesFile", () => {
    describe("when the file holds a template", () => {
      let template;

      beforeEach(() => {
        [template] = parseTemplatesFile(
          JSON.stringify({
            id: "catalogue",
            name: "Shared",
            layout: "listing",
          }),
        );
      });

      it("should keep its name", () => {
        expect(template.name).toBe("Shared");
      });

      it("should give it a new id", () => {
        expect(template.id).not.toBe("catalogue");
      });
    });

    it("should reject a list that holds no template", () => {
      expect(() => parseTemplatesFile("[1, 2]")).toThrow();
    });

    it("should reject a file that is not JSON", () => {
      expect(() => parseTemplatesFile("nope")).toThrow();
    });
  });

  describe("normalizeTemplate", () => {
    it("should turn the catalogue of the first versions into a record of filled fields", () => {
      expect(
        normalizeTemplate({ layout: "catalogue", fieldsMode: "all" }),
      ).toMatchObject({ layout: "record", fieldsMode: "filled" });
    });

    it("should turn the listing of the first versions into a table of visible fields", () => {
      expect(
        normalizeTemplate({ layout: "listing", fieldsMode: "table" }),
      ).toMatchObject({ layout: "table", fieldsMode: "visible" });
    });

    it("should fall back to a table of visible fields for unknown names", () => {
      expect(normalizeTemplate({ layout: "x", fieldsMode: "y" })).toMatchObject(
        { layout: "table", fieldsMode: "visible" },
      );
    });

    describe("when a notice of the first versions has its own text", () => {
      let template;

      beforeEach(() => {
        template = normalizeTemplate({
          layout: "notice",
          fieldsMode: "table",
          notice: "{Title}.",
        });
      });

      it("should move the text to a custom field", () => {
        expect(template).toMatchObject({
          layout: "notice",
          fieldsMode: "custom",
          fields: [{ label: "", text: "{Title}." }],
        });
      });

      it("should drop the old notice key", () => {
        expect(template).not.toHaveProperty("notice");
      });
    });

    describe("when a notice of version 10 has a noticeText", () => {
      let template;

      beforeEach(() => {
        template = normalizeTemplate({
          layout: "notice",
          fieldsMode: "custom",
          noticeText: "{Artifact.Title}",
          fields: [],
        });
      });

      it("should move the text to the fields", () => {
        expect(template.fields).toEqual([
          { label: "", text: "{Artifact.Title}" },
        ]);
      });

      it("should drop the noticeText key", () => {
        expect(template).not.toHaveProperty("noticeText");
      });
    });

    it("should give an empty description by default", () => {
      expect(normalizeTemplate({ layout: "table" }).description).toBe("");
    });

    it("should keep the description of a template", () => {
      expect(
        normalizeTemplate({ layout: "gallery", description: "Planches" })
          .description,
      ).toBe("Planches");
    });

    it("should keep the gallery layout", () => {
      expect(normalizeTemplate({ layout: "gallery" }).layout).toBe("gallery");
    });

    it("should keep the number of thumbnails per row", () => {
      expect(
        normalizeTemplate({ layout: "gallery", images: { perRow: 3 } }).images
          .perRow,
      ).toBe(3);
    });

    it("should put four thumbnails per row by default", () => {
      expect(normalizeTemplate({ layout: "table" }).images.perRow).toBe(4);
    });
  });
});
