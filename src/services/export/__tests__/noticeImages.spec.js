import { describe, it, expect, beforeEach } from "vitest";
import {
  galleryPerRow,
  imageSizeCm,
  imagesResolver,
} from "@/services/export/noticeImages";

function photo({ uuid, rating, title, name = `${uuid}.jpg` }) {
  return {
    IdentifierUUID: uuid,
    Type: "Image",
    Identifier: uuid,
    Title: title,
    Rating: rating,
    Trench: "T1",
    RelationAttachments: `n=${name}\nd=sum-${uuid}`,
  };
}

const images = [
  photo({ uuid: "P3", rating: "", title: "Sans rang" }),
  photo({ uuid: "P2", rating: "2", title: "Profil" }),
  photo({ uuid: "P1", rating: "1", title: "Face" }),
  photo({ uuid: "P4", rating: "1", title: "" }),
  photo({ uuid: "PH", rating: "1", title: "Plan", name: "plan.wld" }),
];
const item = {
  IdentifierUUID: "A1",
  Type: "Artifact",
  Identifier: "12",
  RelationIncludesUUID: "P3\nP2\nP1\nP4\nPH\nX9",
};
const context = {
  itemsByUuid: new Map(
    [item, ...images].map((linked) => [linked.IdentifierUUID, linked]),
  ),
};

function fieldText({ item, field }) {
  return String(item[field] ?? "");
}

function allImages({ item, context, options = {} }) {
  return imagesResolver({ item, context, options, fieldText })("images");
}

describe("noticeImages", () => {
  describe("imagesResolver", () => {
    it("should order the images by rank, 1 first, unranked last, and skip the files that are not images", () => {
      expect(allImages({ item, context }).map((image) => image.uuid)).toEqual([
        "P1",
        "P4",
        "P2",
        "P3",
      ]);
    });

    it("should describe each image with its file, checksum, trench and caption", () => {
      expect(allImages({ item, context })[0]).toMatchObject({
        name: "P1.jpg",
        checksum: "sum-P1",
        trench: "T1",
        caption: "Face",
      });
    });

    it("should keep only the ranks up to maxRank and write the caption", () => {
      expect(
        allImages({
          item,
          context,
          options: { maxRank: 1, caption: "{Title} ({Identifier})" },
        }).map((image) => image.caption),
      ).toEqual(["Face (P1)", "(P4)"]);
    });

    it("should read {Prefix.Field} from the item, whatever the prefix", () => {
      expect(
        allImages({
          item,
          context,
          options: {
            caption: "{Title} – {Artifact.Identifier}[ ({Objet.Missing})]",
          },
        })[0].caption,
      ).toBe("Face – 12");
    });

    it("should keep the bold and italic written in the caption", () => {
      expect(
        allImages({
          item,
          context,
          options: { caption: "**{Artifact.Identifier}** *{Title}*" },
        })[0].captionRuns,
      ).toEqual([
        { text: "12", bold: true, italic: false },
        { text: " ", bold: false, italic: false },
        { text: "Face", bold: false, italic: true },
      ]);
    });

    it("should give only the preferred image for {image}", () => {
      expect(
        imagesResolver({ item, context, options: {}, fieldText })("image").map(
          (image) => image.uuid,
        ),
      ).toEqual(["P1"]);
    });

    describe("when the Image belongs to the item", () => {
      const linked = [
        { IdentifierUUID: "C1", Type: "Context", Identifier: "10" },
        {
          IdentifierUUID: "I1",
          Type: "Image",
          Identifier: "1",
          RelationBelongsToUUID: "C1",
          RelationAttachments: "n=coupe.jpg\nd=abc",
        },
      ];
      let found;

      beforeEach(() => {
        found = allImages({
          item: linked[0],
          context: {
            itemsByUuid: new Map(
              linked.map((entry) => [entry.IdentifierUUID, entry]),
            ),
          },
        });
      });

      it("should find it through the inverse relation", () => {
        expect(found.map((image) => image.name)).toEqual(["coupe.jpg"]);
      });
    });
  });

  describe("imageSizeCm", () => {
    const landscape = { width: 1200, height: 800 };

    it("should fit the page width when there is no maximum height", () => {
      expect(
        imageSizeCm({
          pixels: landscape,
          options: { width: "full", maxHeight: 0 },
          pageWidth: 16,
        }),
      ).toEqual({ width: 16, height: 16 * (800 / 1200) });
    });

    it("should shrink to the maximum height", () => {
      expect(
        imageSizeCm({
          pixels: landscape,
          options: { width: "full", maxHeight: 8 },
          pageWidth: 16,
        }),
      ).toEqual({ width: 12, height: 8 });
    });

    it("should fit half the page width, minus the gap", () => {
      expect(
        imageSizeCm({
          pixels: landscape,
          options: { width: "half", maxHeight: 0 },
          pageWidth: 16,
        }).width,
      ).toBeCloseTo(7.8);
    });

    describe("when a drawing was scanned at 300 dpi", () => {
      let size;

      beforeEach(() => {
        size = imageSizeCm({
          pixels: { width: 600, height: 300, originalWidth: 1181 },
          options: { width: "original", maxHeight: 2 },
          pageWidth: 16,
        });
      });

      it("should keep the width of its scale", () => {
        expect(size.width).toBeCloseTo(10, 1);
      });

      it("should keep its proportions", () => {
        expect(size.height).toBeCloseTo(5, 1);
      });
    });
  });

  describe("galleryPerRow", () => {
    it("should round the number of thumbnails per row", () => {
      expect(galleryPerRow({ perRow: "3.4" })).toBe(3);
    });

    it("should keep at least one thumbnail per row", () => {
      expect(galleryPerRow({ perRow: -2 })).toBe(1);
    });

    it("should fall back to the default when the setting is missing", () => {
      expect(galleryPerRow(undefined)).toBe(4);
    });
  });
});
