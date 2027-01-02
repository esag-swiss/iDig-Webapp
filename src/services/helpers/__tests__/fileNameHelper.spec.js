import { describe, expect, it } from "vitest";

import { toSafeFileName } from "@/services/helpers/fileNameHelper";

describe("fileNameHelper", () => {
  describe("toSafeFileName", () => {
    it("should keep letters, accents and spaces", () => {
      expect(toSafeFileName("Équipe Érétrie 2")).toBe("Équipe Érétrie 2");
    });

    it("should replace the characters a file name cannot hold", () => {
      expect(toSafeFileName('A/B: "test"?')).toBe("A-B- -test-");
    });
  });
});
