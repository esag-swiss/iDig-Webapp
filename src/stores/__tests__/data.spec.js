import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";

vi.mock("quasar", () => ({ Notify: { create: vi.fn() } }));
vi.mock("@/services/ApiClient", () => ({
  apiFetchIdigTrenchesNames: vi.fn(),
  apiFetchPreferences: vi.fn(),
  apiFetchSurvey: vi.fn(),
  apiFetchTrenchVersion: vi.fn(),
}));
vi.mock("@/services/indexedDbManager", () => ({
  openDB: vi.fn(async () => ({})),
  readDataInIndexedDB: vi.fn(),
  storeDataInIndexedDB: vi.fn(),
}));

import { apiFetchSurvey, apiFetchTrenchVersion } from "@/services/ApiClient";
import {
  readDataInIndexedDB,
  storeDataInIndexedDB,
} from "@/services/indexedDbManager";
import { lsLoadCheckedTrenchesVersion } from "@/services/localStorageManager";
import { useDataStore } from "@/stores/data";

describe("data", () => {
  let dataStore;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem(
      "lsLocalTrenchesVersion",
      JSON.stringify({ T1: "v1" }),
    );
    setActivePinia(createPinia());
    dataStore = useDataStore();
  });

  describe("addCheckedTrenchesData", () => {
    async function checkTrench() {
      dataStore.addCheckedTrenchesData(["T1"]);
      await flushPromises();
    }

    beforeEach(() => {
      vi.spyOn(console, "error").mockImplementation(() => {});
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    describe("when the browser has the server version of the trench", () => {
      beforeEach(async () => {
        apiFetchTrenchVersion.mockResolvedValue({ data: [{ version: "v1" }] });
        readDataInIndexedDB.mockResolvedValue(
          JSON.stringify([{ IdentifierUUID: "B", Trench: "T1" }]),
        );
        await checkTrench();
      });

      it("should load the items saved in the browser", () => {
        expect(dataStore.checkedTrenchesData.T1).toEqual([
          { IdentifierUUID: "B", Trench: "T1" },
        ]);
      });

      it("should not download the trench", () => {
        expect(apiFetchSurvey).not.toHaveBeenCalled();
      });
    });

    describe("when the server has a newer version of the trench", () => {
      beforeEach(() => {
        apiFetchTrenchVersion.mockResolvedValue({ data: [{ version: "v2" }] });
        apiFetchSurvey.mockResolvedValue({
          data: { version: "v2", surveys: [{ IdentifierUUID: "B" }] },
        });
      });

      afterEach(() => {
        storeDataInIndexedDB.mockReset();
      });

      describe("when the download is saved", () => {
        beforeEach(async () => {
          await checkTrench();
        });

        it("should load the downloaded items with their trench name", () => {
          expect(dataStore.checkedTrenchesData.T1).toEqual([
            { IdentifierUUID: "B", Trench: "T1" },
          ]);
        });

        it("should record the new trench version in the store", () => {
          expect(dataStore.checkedTrenchesVersion.T1).toBe("v2");
        });

        it("should record the new trench version in the browser", () => {
          expect(lsLoadCheckedTrenchesVersion().T1).toBe("v2");
        });

        it("should save the downloaded items in the browser", () => {
          expect(storeDataInIndexedDB).toHaveBeenCalledWith({}, "T1", [
            { IdentifierUUID: "B", Trench: "T1" },
          ]);
        });
      });

      it("should save the items before the new trench version", async () => {
        let versionWhenItemsAreSaved;
        storeDataInIndexedDB.mockImplementation(async () => {
          versionWhenItemsAreSaved = lsLoadCheckedTrenchesVersion().T1;
        });

        await checkTrench();

        expect(versionWhenItemsAreSaved).toBe("v1");
      });

      it("should keep the previous version if the browser closes while the items are saved", async () => {
        storeDataInIndexedDB.mockReturnValue(new Promise(() => {}));

        await checkTrench();

        expect(lsLoadCheckedTrenchesVersion().T1).toBe("v1");
      });

      it("should keep the previous version if the items cannot be saved", async () => {
        storeDataInIndexedDB.mockRejectedValue(new Error("QuotaExceededError"));

        await checkTrench();

        expect(lsLoadCheckedTrenchesVersion().T1).toBe("v1");
      });
    });

    describe("when the trench has never been pushed to the server", () => {
      it("should download the trench", async () => {
        apiFetchTrenchVersion.mockResolvedValue({ data: [] });
        apiFetchSurvey.mockResolvedValue({
          data: { version: "v1", surveys: [] },
        });

        await checkTrench();

        expect(apiFetchSurvey).toHaveBeenCalledWith("T1");
      });
    });

    describe("when the downloaded trench has no items", () => {
      beforeEach(async () => {
        apiFetchTrenchVersion.mockResolvedValue({ data: [{ version: "v2" }] });
        apiFetchSurvey.mockResolvedValue({ data: { version: "v2" } });
        await checkTrench();
      });

      it("should not load any item", () => {
        expect(dataStore.checkedTrenchesData.T1).toBeUndefined();
      });

      it("should record the new trench version", () => {
        expect(lsLoadCheckedTrenchesVersion().T1).toBe("v2");
      });
    });

    describe("when the server sends an empty answer", () => {
      beforeEach(async () => {
        apiFetchTrenchVersion.mockResolvedValue({ data: [{ version: "v2" }] });
        apiFetchSurvey.mockResolvedValue(undefined);
        await checkTrench();
      });

      it("should keep the previous trench version", () => {
        expect(lsLoadCheckedTrenchesVersion().T1).toBe("v1");
      });

      it("should not save anything in the browser", () => {
        expect(storeDataInIndexedDB).not.toHaveBeenCalled();
      });
    });

    describe("when the download fails", () => {
      beforeEach(async () => {
        apiFetchTrenchVersion.mockResolvedValue({ data: [{ version: "v2" }] });
        apiFetchSurvey.mockRejectedValue(new Error("Network Error"));
        await checkTrench();
      });

      it("should keep the previous trench version", () => {
        expect(lsLoadCheckedTrenchesVersion().T1).toBe("v1");
      });

      it("should report the error in the console", () => {
        expect(console.error).toHaveBeenCalledWith(
          expect.stringContaining("Network Error"),
        );
      });
    });

    describe("when the version check fails", () => {
      beforeEach(async () => {
        apiFetchTrenchVersion.mockRejectedValue(new Error("Network Error"));
        await checkTrench();
      });

      it("should not download the trench", () => {
        expect(apiFetchSurvey).not.toHaveBeenCalled();
      });

      it("should report the error in the console", () => {
        expect(console.error).toHaveBeenCalledWith(
          expect.stringContaining("Network Error"),
        );
      });
    });
  });

  describe("UpdateSyncTrenchData", () => {
    beforeEach(async () => {
      await dataStore.UpdateSyncTrenchData("T1", [{ IdentifierUUID: "B" }]);
    });

    it("should load the items with their trench name", () => {
      expect(dataStore.checkedTrenchesData.T1).toEqual([
        { IdentifierUUID: "B", Trench: "T1" },
      ]);
    });

    it("should save the items in the browser", () => {
      expect(storeDataInIndexedDB).toHaveBeenCalledWith({}, "T1", [
        { IdentifierUUID: "B", Trench: "T1" },
      ]);
    });
  });

  describe("keepResolvedConflicts", () => {
    let storedItem;

    beforeEach(() => {
      storedItem = { IdentifierUUID: "A", Title: "local", Trench: "T1" };
      dataStore.checkedTrenchesData.T1 = [storedItem];
      dataStore.checkedTrenchesData.T1.push({
        IdentifierUUID: "D",
        Trench: "T1",
      });
      dataStore.keepResolvedConflicts({
        trenchName: "T1",
        conflicts: [
          { id: "A", item: { IdentifierUUID: "A", Title: "merged" } },
          {
            id: "N",
            item: { IdentifierUUID: "N", Title: "created on the server" },
          },
          { id: "D", item: null },
        ],
      });
    });

    it("should update the stored item in place", () => {
      expect(storedItem).toEqual({
        IdentifierUUID: "A",
        Title: "merged",
        Trench: "T1",
      });
    });

    it("should add the items the trench does not have yet", () => {
      expect(dataStore.checkedTrenchesData.T1[1]).toEqual({
        IdentifierUUID: "N",
        Title: "created on the server",
        Trench: "T1",
      });
    });

    it("should remove the items resolved as deleted", () => {
      expect(
        dataStore.checkedTrenchesData.T1.map(
          ({ IdentifierUUID }) => IdentifierUUID,
        ),
      ).toEqual(["A", "N"]);
    });

    it("should not save the unsynced items in the browser", () => {
      expect(storeDataInIndexedDB).not.toHaveBeenCalled();
    });
  });
});
