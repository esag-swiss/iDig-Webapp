import { describe, expect, it } from "vitest";
import { changedFields, resolveConflict } from "@/services/syncConflicts";
import { itemBuilder } from "@/tests/builders/itemBuilder";
import { patchBuilder } from "@/tests/builders/patchBuilder";

const old = itemBuilder().withNote("before").build();
const server = itemBuilder().withNote("server note").build();
const local = itemBuilder()
  .withTitle("local title")
  .withNote("before")
  .withTrench("T1")
  .build();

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
            patch: patchBuilder()
              .withOld(old)
              .withNew(server)
              .withLocal(local)
              .build(),
            choice: "server",
          }),
        ).toBe(server);
      });

      it("should return no item when it was deleted on the server", () => {
        expect(
          resolveConflict({
            patch: patchBuilder()
              .withOld(old)
              .withNew(null)
              .withLocal(local)
              .build(),
            choice: "server",
          }),
        ).toBeNull();
      });
    });

    describe("when the local version is chosen", () => {
      it("should return the local item", () => {
        expect(
          resolveConflict({
            patch: patchBuilder()
              .withOld(old)
              .withNew(server)
              .withLocal(local)
              .build(),
            choice: "local",
          }),
        ).toBe(local);
      });

      it("should return no item when it does not exist locally", () => {
        expect(
          resolveConflict({
            patch: patchBuilder().withNew(server).build(),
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
        expect(
          merge(
            patchBuilder()
              .withOld(old)
              .withNew(server)
              .withLocal(local)
              .build(),
          ),
        ).toEqual({
          ...server,
          Title: "local title",
          Trench: "T1",
        });
      });

      it("should return the server item when it was created on the server", () => {
        expect(merge(patchBuilder().withNew(server).build())).toBe(server);
      });

      it("should return the server item when it was deleted locally", () => {
        expect(merge(patchBuilder().withOld(old).withNew(server).build())).toBe(
          server,
        );
      });

      it("should return no item when it was deleted on the server and not changed locally", () => {
        expect(
          merge(
            patchBuilder()
              .withOld(old)
              .withNew(null)
              .withLocal(
                itemBuilder().withNote("before").withTrench("T1").build(),
              )
              .build(),
          ),
        ).toBeNull();
      });

      it("should keep the local item when it was deleted on the server but changed locally", () => {
        expect(
          merge(
            patchBuilder().withOld(old).withNew(null).withLocal(local).build(),
          ),
        ).toBe(local);
      });

      it("should return no item when it was deleted on both sides", () => {
        expect(
          merge(patchBuilder().withOld(old).withNew(null).build()),
        ).toBeNull();
      });
    });

    it("should return the server item when no choice is made", () => {
      expect(
        resolveConflict({
          patch: patchBuilder()
            .withOld(old)
            .withNew(server)
            .withLocal(local)
            .build(),
        }),
      ).toBe(server);
    });
  });
});
