import { describe, it, expect } from "vitest";
import { replaceObjectContent } from "@/services/helpers/objectHelper";

describe("objectHelper", () => {
  describe("replaceObjectContent", () => {
    it("should give the target the content of the source", () => {
      const target = { Title: "before", Note: "removed" };
      replaceObjectContent({ target, source: { Title: "after" } });
      expect(target).toEqual({ Title: "after" });
    });

    it("should keep the target reference", () => {
      const target = { Title: "before" };
      const items = [target];
      replaceObjectContent({ target, source: { Title: "after" } });
      expect(items[0]).toBe(target);
    });
  });
});
