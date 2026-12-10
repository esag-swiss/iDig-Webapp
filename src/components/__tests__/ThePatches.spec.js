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

function mountComponent({ syncPatches = [conflict], renderList = false } = {}) {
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
  dataStore.syncPatches = syncPatches;
  const wrapper = mount(ThePatches, {
    global: {
      plugins: [pinia],
      stubs: {
        "q-btn": true,
        "q-item": true,
        "q-item-label": true,
        "q-item-section": true,
        "q-list": renderList ? { template: "<div><slot /></div>" } : true,
        "q-option-group": true,
        "q-tooltip": true,
      },
    },
  });
  return { dataStore, wrapper };
}

const localItemsWithoutTrench = [
  { IdentifierUUID: "A", Title: "local title", Note: "before" },
  { IdentifierUUID: "B", Title: "untouched" },
];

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

    describe.each(["server", "local", "merged"])(
      "when the %s version is sent",
      (choice) => {
        it("should not send the trench name", async () => {
          apiPushTrench.mockResolvedValue({ data: { status: "ok" } });
          wrapper.vm.UUIDsWithSelectedOptions.A = choice;

          await sync();

          expect(sentSurveys().filter((survey) => "Trench" in survey)).toEqual(
            [],
          );
        });
      },
    );

    describe("when an item was created on the server", () => {
      const createdOnServer = {
        id: "N",
        old: null,
        new: { IdentifierUUID: "N", Title: "created on the server" },
      };

      beforeEach(() => {
        ({ dataStore, wrapper } = mountComponent({
          syncPatches: [createdOnServer],
        }));
        apiPushTrench.mockResolvedValue({ data: { status: "ok" } });
      });

      it.each(["server", "merged"])(
        "should send the server item when the %s version is chosen",
        async (choice) => {
          wrapper.vm.UUIDsWithSelectedOptions.N = choice;

          await sync();

          expect(sentSurveys()).toContainEqual(createdOnServer.new);
        },
      );

      it("should not send the item when the local version is chosen", async () => {
        wrapper.vm.UUIDsWithSelectedOptions.N = "local";

        await sync();

        expect(sentSurveys()).toEqual(localItemsWithoutTrench);
      });
    });

    describe("when an item was deleted on the server", () => {
      const deletedOnServer = {
        id: "B",
        old: { IdentifierUUID: "B", Title: "untouched" },
        new: null,
      };

      function sentItemB() {
        return sentSurveys().filter((survey) => survey?.IdentifierUUID === "B");
      }

      beforeEach(() => {
        ({ dataStore, wrapper } = mountComponent({
          syncPatches: [deletedOnServer],
        }));
        apiPushTrench.mockResolvedValue({ data: { status: "ok" } });
      });

      it("should keep the item in the conflicts so the choice can be changed", () => {
        ({ wrapper } = mountComponent({
          syncPatches: [deletedOnServer],
          renderList: true,
        }));

        expect(wrapper.findAll("q-item-stub")).toHaveLength(1);
      });

      it.each(["server", "merged"])(
        "should not send the item when the %s version is chosen",
        async (choice) => {
          wrapper.vm.UUIDsWithSelectedOptions.B = choice;

          await sync();

          expect(sentItemB()).toEqual([]);
        },
      );

      it("should send the local item when the local version is chosen", async () => {
        wrapper.vm.UUIDsWithSelectedOptions.B = "local";

        await sync();

        expect(sentItemB()).toEqual([
          { IdentifierUUID: "B", Title: "untouched" },
        ]);
      });

      it("should not send the item again after a pull during the merge", async () => {
        apiPushTrench.mockImplementation(async (trenchName, head) =>
          head === "v3"
            ? { data: { status: "pushed", version: "v4" } }
            : { data: { status: "pull", version: "v3", updates: [] } },
        );

        await sync();
        await sync();

        expect(
          apiPushTrench.mock.calls[1][2].filter(
            (survey) => survey?.IdentifierUUID === "B",
          ),
        ).toEqual([]);
      });
    });

    describe("when an item changed locally was deleted on the server", () => {
      it("should keep the local item when the merged version is chosen", async () => {
        ({ dataStore, wrapper } = mountComponent({
          syncPatches: [{ id: "A", old: conflict.old, new: null }],
        }));
        apiPushTrench.mockResolvedValue({ data: { status: "ok" } });

        await sync();

        expect(sentSurveys()).toContainEqual({
          IdentifierUUID: "A",
          Title: "local title",
          Note: "before",
        });
      });
    });

    describe("when an item deleted locally was changed on the server", () => {
      const changedOnServer = {
        id: "C",
        old: { IdentifierUUID: "C", Title: "before" },
        new: { IdentifierUUID: "C", Title: "changed on the server" },
      };

      function sentItemC() {
        return sentSurveys().filter((survey) => survey?.IdentifierUUID === "C");
      }

      beforeEach(() => {
        ({ dataStore, wrapper } = mountComponent({
          syncPatches: [changedOnServer],
        }));
        apiPushTrench.mockResolvedValue({ data: { status: "ok" } });
      });

      it("should send the server item when the merged version is chosen", async () => {
        await sync();

        expect(sentItemC()).toEqual([changedOnServer.new]);
      });

      it("should not send the item when the local version is chosen", async () => {
        wrapper.vm.UUIDsWithSelectedOptions.C = "local";

        await sync();

        expect(sentSurveys()).toEqual(localItemsWithoutTrench);
      });
    });

    describe("when someone else syncs the trench during the merge", () => {
      const changedBySomeoneElse = {
        id: "B",
        old: { IdentifierUUID: "B", Title: "untouched" },
        new: { IdentifierUUID: "B", Title: "changed by someone else" },
      };

      function serverAtVersion3({ updates }) {
        apiPushTrench.mockImplementation(async (trenchName, head) =>
          head === "v3"
            ? { data: { status: "pushed", version: "v4" } }
            : { data: { status: "pull", version: "v3", updates } },
        );
      }

      function secondPushSurveys() {
        return apiPushTrench.mock.calls[1][2];
      }

      describe("when the other person changed another item", () => {
        beforeEach(async () => {
          serverAtVersion3({ updates: [changedBySomeoneElse] });
          await sync();
          await sync();
        });

        it("should push again against the latest server version", () => {
          expect(apiPushTrench.mock.calls[1][1]).toBe("v3");
        });

        it("should keep the merge already done", () => {
          expect(secondPushSurveys()).toContainEqual(
            expect.objectContaining({
              IdentifierUUID: "A",
              Note: "server note",
              Title: "local title",
            }),
          );
        });

        it("should send the change of the other person", () => {
          expect(secondPushSurveys()).toContainEqual(
            expect.objectContaining({
              IdentifierUUID: "B",
              Title: "changed by someone else",
            }),
          );
        });

        it("should close the conflicts once the server saves the push", () => {
          expect(dataStore.syncPatches).toBe("");
        });

        it("should record the version saved by the server", () => {
          expect(lsLoadCheckedTrenchesVersion().T1).toBe("v4");
        });
      });

      describe("when the other person changed the merged item again", () => {
        beforeEach(async () => {
          serverAtVersion3({
            updates: [
              {
                id: "A",
                old: conflict.new,
                new: {
                  IdentifierUUID: "A",
                  Title: "before",
                  Note: "third note",
                },
              },
            ],
          });
          await sync();
          await sync();
        });

        it("should merge the new change with the merge already done", () => {
          expect(secondPushSurveys()).toContainEqual(
            expect.objectContaining({
              IdentifierUUID: "A",
              Note: "third note",
              Title: "local title",
            }),
          );
        });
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
