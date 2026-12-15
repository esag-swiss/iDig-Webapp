import { describe, it, expect } from "vitest";
import {
  trenchCampaign,
  sortCampaignsNewestFirst,
  removeTrenchFromItems,
  itemsOfTrenches,
} from "@/services/helpers/trenchHelper";
import { itemBuilder } from "@/tests/builders/itemBuilder";

describe("trenchHelper", () => {
  describe("trenchCampaign", () => {
    it("should keep the first five characters of the trench name", () => {
      expect(trenchCampaign("AMA24_S22C")).toBe("AMA24");
    });

    it("should return an empty string when the trench name is missing", () => {
      expect(trenchCampaign(null)).toBe("");
    });
  });

  describe("sortCampaignsNewestFirst", () => {
    it("should sort campaigns in reverse alphabetical order", () => {
      expect(sortCampaignsNewestFirst(["AMA22", "AMA24", "AMA23"])).toEqual([
        "AMA24",
        "AMA23",
        "AMA22",
      ]);
    });
  });

  describe("removeTrenchFromItems", () => {
    it("should remove the trench name from each item", () => {
      expect(
        removeTrenchFromItems([itemBuilder().withTrench("T1").build()]),
      ).toEqual([itemBuilder().build()]);
    });

    it("should leave the given items untouched", () => {
      const items = [itemBuilder().withTrench("T1").build()];
      removeTrenchFromItems(items);
      expect(items[0].Trench).toBe("T1");
    });
  });

  describe("itemsOfTrenches", () => {
    it("should gather the items of every trench", () => {
      expect(itemsOfTrenches({ T1: [{ id: 1 }], T2: [{ id: 2 }] })).toEqual([
        { id: 1 },
        { id: 2 },
      ]);
    });

    it("should skip the empty entries of a trench", () => {
      expect(itemsOfTrenches({ T1: [{ id: 1 }, null] })).toEqual([{ id: 1 }]);
    });
  });
});
