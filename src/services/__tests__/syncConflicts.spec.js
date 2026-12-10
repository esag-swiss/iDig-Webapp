import { describe, expect, it } from "vitest";
import { changedFields, resolveConflict } from "@/services/syncConflicts";

const old = { IdentifierUUID: "A", Title: "before", Note: "before" };
const server = { IdentifierUUID: "A", Title: "before", Note: "server note" };
const local = {
  IdentifierUUID: "A",
  Title: "local title",
  Note: "before",
  Trench: "T1",
};

describe("syncConflicts", () => {
  describe("changedFields", () => {
    it("should list the fields that differ between the versions", () => {
      expect(changedFields({ old, server, local })).toEqual(["Title", "Note"]);
    });

    it("should ignore the trench name", () => {
      expect(changedFields({ old, server: old, local })).toEqual(["Title"]);
    });

    it("should list every field of an item created on the server", () => {
      expect(changedFields({ old: null, server, local: undefined })).toEqual([
        "IdentifierUUID",
        "Title",
        "Note",
      ]);
    });

    it("should list every field of an item deleted on the server", () => {
      expect(changedFields({ old, server: null, local: old })).toEqual([
        "IdentifierUUID",
        "Title",
        "Note",
      ]);
    });
  });

  describe("resolveConflict", () => {
    describe("when the server version is chosen", () => {
      it("should return the server item", () => {
        expect(
          resolveConflict({
            patch: { old, new: server, local },
            choice: "server",
          }),
        ).toBe(server);
      });

      it("should return no item when it was deleted on the server", () => {
        expect(
          resolveConflict({
            patch: { old, new: null, local },
            choice: "server",
          }),
        ).toBeNull();
      });
    });

    describe("when the local version is chosen", () => {
      it("should return the local item", () => {
        expect(
          resolveConflict({
            patch: { old, new: server, local },
            choice: "local",
          }),
        ).toBe(local);
      });

      it("should return no item when it does not exist locally", () => {
        expect(
          resolveConflict({
            patch: { old: null, new: server },
            choice: "local",
          }),
        ).toBeNull();
      });
    });

    describe("when the merged version is chosen", () => {
      function merge(patch) {
        return resolveConflict({ patch, choice: "merged" });
      }

      it("should keep the server changes and the local changes", () => {
        expect(merge({ old, new: server, local })).toEqual({
          ...server,
          Title: "local title",
          Trench: "T1",
        });
      });

      it("should return the server item when it was created on the server", () => {
        expect(merge({ old: null, new: server })).toBe(server);
      });

      it("should return the server item when it was deleted locally", () => {
        expect(merge({ old, new: server })).toBe(server);
      });

      it("should return no item when it was deleted on the server and not changed locally", () => {
        expect(
          merge({ old, new: null, local: { ...old, Trench: "T1" } }),
        ).toBeNull();
      });

      it("should keep the local item when it was deleted on the server but changed locally", () => {
        expect(merge({ old, new: null, local })).toBe(local);
      });

      it("should return no item when it was deleted on both sides", () => {
        expect(merge({ old, new: null })).toBeNull();
      });
    });

    it("should return the server item when no choice is made", () => {
      expect(resolveConflict({ patch: { old, new: server, local } })).toBe(
        server,
      );
    });
  });
});
