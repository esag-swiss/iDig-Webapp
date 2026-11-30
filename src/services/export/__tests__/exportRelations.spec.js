import { describe, it, expect } from "vitest";
import {
  relatedItems,
  relationOptions,
} from "@/services/export/exportRelations";

// Context 10 includes Artifact 1; Artifact 2 only says it belongs to 10.
const items = [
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
  },
  {
    IdentifierUUID: "A2",
    Type: "Artifact",
    Identifier: "10-2",
    RelationBelongsToUUID: "C10",
  },
];
const context = {
  itemsByUuid: new Map(items.map((item) => [item.IdentifierUUID, item])),
};

function identifiers(list) {
  return list.map((item) => item.Identifier);
}

describe("exportRelations", () => {
  describe("relatedItems", () => {
    it("should find the items linked both ways, in identifier order", () => {
      expect(
        identifiers(
          relatedItems({
            item: items[0],
            relation: "Includes",
            type: "Artifact",
            context,
          }),
        ),
      ).toEqual(["10-1", "10-2"]);
    });

    it("should find the parent through the inverse relation", () => {
      expect(
        identifiers(
          relatedItems({
            item: items[1],
            relation: "BelongsTo",
            type: "Context",
            context,
          }),
        ),
      ).toEqual(["10"]);
    });
  });

  describe("relationOptions", () => {
    it("should list the relations and child types of the items", () => {
      expect(
        relationOptions({ items: [items[0]], context }).map(
          (option) => option.value,
        ),
      ).toEqual(["Includes.Artifact"]);
    });
  });
});
