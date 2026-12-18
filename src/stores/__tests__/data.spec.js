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
import { itemBuilder } from "@/tests/builders/itemBuilder";
import { surveyAnswerBuilder } from "@/tests/builders/surveyAnswerBuilder";
import { trenchVersionAnswerBuilder } from "@/tests/builders/trenchVersionAnswerBuilder";

const item = itemBuilder().build();
const itemInTrench = itemBuilder().withTrench("T1").build();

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
        apiFetchTrenchVersion.mockResolvedValue(
          trenchVersionAnswerBuilder().withVersions(["v1"]).build(),
        );
        readDataInIndexedDB.mockResolvedValue(JSON.stringify([itemInTrench]));
        await checkTrench();
      });

      it("should load the items saved in the browser", () => {
        expect(dataStore.checkedTrenchesData.T1).toEqual([itemInTrench]);
      });

      it("should not download the trench", () => {
        expect(apiFetchSurvey).not.toHaveBeenCalled();
      });
    });

    describe("when the server has a newer version of the trench", () => {
      beforeEach(() => {
        apiFetchTrenchVersion.mockResolvedValue(
          trenchVersionAnswerBuilder().withVersions(["v2"]).build(),
        );
        apiFetchSurvey.mockResolvedValue(
          surveyAnswerBuilder().withVersion("v2").withSurveys([item]).build(),
        );
      });

      afterEach(() => {
        storeDataInIndexedDB.mockReset();
      });

      describe("when the download is saved", () => {
        beforeEach(async () => {
          await checkTrench();
        });

        it("should load the downloaded items with their trench name", () => {
          expect(dataStore.checkedTrenchesData.T1).toEqual([itemInTrench]);
        });

        it("should record the new trench version in the store", () => {
          expect(dataStore.checkedTrenchesVersion.T1).toBe("v2");
        });

        it("should record the new trench version in the browser", () => {
          expect(lsLoadCheckedTrenchesVersion().T1).toBe("v2");
        });

        it("should save the downloaded items in the browser", () => {
          expect(storeDataInIndexedDB).toHaveBeenCalledWith({}, "T1", [
            itemInTrench,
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
        apiFetchTrenchVersion.mockResolvedValue(
          trenchVersionAnswerBuilder().withVersions([]).build(),
        );
        apiFetchSurvey.mockResolvedValue(
          surveyAnswerBuilder().withVersion("v1").build(),
        );

        await checkTrench();

        expect(apiFetchSurvey).toHaveBeenCalledWith("T1");
      });
    });

    describe("when the downloaded trench has no items", () => {
      beforeEach(async () => {
        apiFetchTrenchVersion.mockResolvedValue(
          trenchVersionAnswerBuilder().withVersions(["v2"]).build(),
        );
        apiFetchSurvey.mockResolvedValue(
          surveyAnswerBuilder().withVersion("v2").withoutSurveys().build(),
        );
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
        apiFetchTrenchVersion.mockResolvedValue(
          trenchVersionAnswerBuilder().withVersions(["v2"]).build(),
        );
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
        apiFetchTrenchVersion.mockResolvedValue(
          trenchVersionAnswerBuilder().withVersions(["v2"]).build(),
        );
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
      await dataStore.UpdateSyncTrenchData("T1", [item]);
    });

    it("should load the items with their trench name", () => {
      expect(dataStore.checkedTrenchesData.T1).toEqual([itemInTrench]);
    });

    it("should save the items in the browser", () => {
      expect(storeDataInIndexedDB).toHaveBeenCalledWith({}, "T1", [
        itemInTrench,
      ]);
    });
  });
});
