import { describe, it, expect } from "vitest";
import { replaceObjectContent } from "@/services/helpers/objectHelper";
import { itemBuilder } from "@/tests/builders/itemBuilder";

describe("objectHelper", () => {
  describe("replaceObjectContent", () => {
    const source = itemBuilder().withTitle("after").build();

    it("should give the target the content of the source", () => {
      const target = itemBuilder().withNote("removed").build();
      replaceObjectContent({ target, source });
      expect(target).toEqual(itemBuilder().withTitle("after").build());
    });

    it("should keep the target reference", () => {
      const target = itemBuilder().build();
      const items = [target];
      replaceObjectContent({ target, source });
      expect(items[0]).toBe(target);
    });
  });
});
