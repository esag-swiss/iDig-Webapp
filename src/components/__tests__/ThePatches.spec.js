import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";

vi.mock("quasar", async (importOriginal) => ({
  ...(await importOriginal()),
  Notify: { create: vi.fn() },
}));
vi.mock("@/services/ApiClient", () => ({ apiPushTrench: vi.fn() }));
vi.mock("@/services/indexedDbManager", () => ({
  openDB: vi.fn(async () => ({})),
  readDataInIndexedDB: vi.fn(),
  storeDataInIndexedDB: vi.fn(),
}));

import { Notify } from "quasar";
import { apiPushTrench } from "@/services/ApiClient";
import { storeDataInIndexedDB } from "@/services/indexedDbManager";
import { lsLoadCheckedTrenchesVersion } from "@/services/localStorageManager";
import ThePatches from "@/components/ThePatches.vue";
import { useDataStore } from "@/stores/data";

const conflict = {
  id: "A",
  old: { IdentifierUUID: "A", Title: "before", Note: "before" },
  new: { IdentifierUUID: "A", Title: "before", Note: "server note" },
};

function mountComponent() {
  const pinia = createPinia();
  setActivePinia(pinia);
  const dataStore = useDataStore(pinia);
  dataStore.projectPreferencesTypes = [];
  dataStore.syncTrench = "T1";
  dataStore.syncNewVersion = "v2";
  dataStore.checkedTrenchesVersion.T1 = "v1";
  dataStore.checkedTrenchesData.T1 = [
    { IdentifierUUID: "A", Title: "local title", Note: "before", Trench: "T1" },
    { IdentifierUUID: "B", Title: "untouched", Trench: "T1" },
  ];
  dataStore.syncPatches = [conflict];
  const wrapper = mount(ThePatches, {
    global: {
      plugins: [pinia],
      stubs: {
        "q-btn": true,
        "q-item": true,
        "q-item-label": true,
        "q-item-section": true,
        "q-list": true,
        "q-option-group": true,
        "q-tooltip": true,
      },
    },
  });
  return { dataStore, wrapper };
}

function sentSurveys() {
  return apiPushTrench.mock.calls[0][2];
}

describe("ThePatches", () => {
  let dataStore;
  let wrapper;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem(
      "lsLocalTrenchesVersion",
      JSON.stringify({ T1: "v1" }),
    );
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn() },
    });
    ({ dataStore, wrapper } = mountComponent());
  });

  describe("syncSurvey", () => {
    async function sync() {
      await wrapper.vm.syncSurvey();
      await flushPromises();
    }

    describe("when the conflicts are merged", () => {
      beforeEach(async () => {
        apiPushTrench.mockResolvedValue({ data: { status: "ok" } });
        await sync();
      });

      it("should push the trench in conflict", () => {
        expect(apiPushTrench.mock.calls[0][0]).toBe("T1");
      });

      it("should push against the server version", () => {
        expect(apiPushTrench.mock.calls[0][1]).toBe("v2");
      });

      it("should send the items without conflict without their trench name", () => {
        expect(sentSurveys()).toContainEqual({
          IdentifierUUID: "B",
          Title: "untouched",
        });
      });

      it("should send the item with both the local and the server changes", () => {
        expect(sentSurveys()).toContainEqual(
          expect.objectContaining({
            IdentifierUUID: "A",
            Note: "server note",
            Title: "local title",
          }),
        );
      });
    });

    describe("when the server version is chosen", () => {
      it("should send the server item", async () => {
        apiPushTrench.mockResolvedValue({ data: { status: "ok" } });
        wrapper.vm.UUIDsWithSelectedOptions.A = "server";

        await sync();

        expect(sentSurveys()).toContainEqual(conflict.new);
      });
    });

    describe("when the local version is chosen", () => {
      it("should send the local item", async () => {
        apiPushTrench.mockResolvedValue({ data: { status: "ok" } });
        wrapper.vm.UUIDsWithSelectedOptions.A = "local";

        await sync();

        expect(sentSurveys()).toContainEqual(
          expect.objectContaining({
            IdentifierUUID: "A",
            Note: "before",
            Title: "local title",
          }),
        );
      });
    });

    describe("when the server saves the push", () => {
      beforeEach(() => {
        apiPushTrench.mockResolvedValue({
          data: { status: "pushed", version: "v3" },
        });
      });

      afterEach(() => {
        storeDataInIndexedDB.mockReset();
      });

      describe("when the items are saved in the browser", () => {
        beforeEach(async () => {
          await sync();
        });

        it("should record the new trench version in the store", () => {
          expect(dataStore.checkedTrenchesVersion.T1).toBe("v3");
        });

        it("should record the new trench version in the browser", () => {
          expect(lsLoadCheckedTrenchesVersion().T1).toBe("v3");
        });

        it("should save the sent items in the browser", () => {
          expect(storeDataInIndexedDB).toHaveBeenCalledWith(
            {},
            "T1",
            expect.arrayContaining([
              { IdentifierUUID: "B", Title: "untouched", Trench: "T1" },
            ]),
          );
        });

        it("should tell that the item is saved", () => {
          expect(Notify.create).toHaveBeenCalledWith(
            expect.objectContaining({ type: "positive" }),
          );
        });

        it("should close the conflicts", () => {
          expect(dataStore.syncPatches).toBe("");
        });

        it("should ask to clear the item", () => {
          expect(wrapper.emitted("clearTheItem")).toHaveLength(1);
        });
      });

      it("should save the items before the new trench version", async () => {
        let versionWhenItemsAreSaved;
        storeDataInIndexedDB.mockImplementation(async () => {
          versionWhenItemsAreSaved = lsLoadCheckedTrenchesVersion().T1;
        });

        await sync();

        expect(versionWhenItemsAreSaved).toBe("v1");
      });

      it("should keep the previous version if the browser closes while the items are saved", async () => {
        storeDataInIndexedDB.mockReturnValue(new Promise(() => {}));

        wrapper.vm.syncSurvey();
        await vi.waitFor(() => expect(storeDataInIndexedDB).toHaveBeenCalled());

        expect(lsLoadCheckedTrenchesVersion().T1).toBe("v1");
      });

      it("should keep the previous version if the items cannot be saved", async () => {
        storeDataInIndexedDB.mockImplementation(async () => {
          throw new Error("QuotaExceededError");
        });

        await sync().catch(() => {});

        expect(lsLoadCheckedTrenchesVersion().T1).toBe("v1");
      });
    });

    describe("when the server has an even newer version", () => {
      const updates = [{ id: "A" }];

      beforeEach(async () => {
        apiPushTrench.mockResolvedValue({ data: { status: "pull", updates } });
        await sync();
      });

      it("should show the new conflicts", () => {
        expect(dataStore.syncPatches).toEqual(updates);
      });

      it("should warn that the server has a newer version", () => {
        expect(Notify.create).toHaveBeenCalledWith(
          expect.objectContaining({ type: "warning" }),
        );
      });

      it("should keep the previous trench version", () => {
        expect(lsLoadCheckedTrenchesVersion().T1).toBe("v1");
      });
    });

    describe("when the server refuses the push", () => {
      beforeEach(async () => {
        apiPushTrench.mockResolvedValue({ data: { status: "forbidden" } });
        await sync();
      });

      it("should show the server answer", () => {
        expect(Notify.create).toHaveBeenCalledWith(
          expect.objectContaining({
            type: "warning",
            message: expect.stringContaining("forbidden"),
          }),
        );
      });

      it("should keep the conflicts open", () => {
        expect(dataStore.syncPatches).toEqual([conflict]);
      });
    });
  });
});
