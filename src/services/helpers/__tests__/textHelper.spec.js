import { describe, expect, it } from "vitest";

import { escapeHtml } from "@/services/helpers/textHelper";

describe("textHelper", () => {
  describe("escapeHtml", () => {
    it("should escape the HTML special characters", () => {
      expect(escapeHtml(`<b title="a">d'A & B</b>`)).toBe(
        "&lt;b title=&quot;a&quot;&gt;d&#39;A &amp; B&lt;/b&gt;",
      );
    });

    it("should return an empty text when there is no value", () => {
      expect(escapeHtml(undefined)).toBe("");
    });
  });
});
