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

import { Notify, Quasar } from "quasar";
import { apiPushTrench } from "@/services/ApiClient";
import { storeDataInIndexedDB } from "@/services/indexedDbManager";
import { lsLoadCheckedTrenchesVersion } from "@/services/localStorageManager";
import ThePatches from "@/components/ThePatches.vue";
import { useDataStore } from "@/stores/data";
import { itemBuilder } from "@/tests/builders/itemBuilder";
import { patchBuilder } from "@/tests/builders/patchBuilder";
import { pushAnswerBuilder } from "@/tests/builders/pushAnswerBuilder";

const itemA = itemBuilder().withIdentifier("SU-1").withNote("before");
const itemB = itemBuilder()
  .withIdentifierUUID("B")
  .withIdentifier("SU-2")
  .withTitle("untouched");
const localItemA = itemA.withTitle("local title");
const conflict = patchBuilder()
  .withOld(itemA.build())
  .withNew(itemA.withNote("server note").build())
  .build();
const okAnswer = pushAnswerBuilder().withStatus("ok").withoutVersion();
const clearTheItem = vi.fn();

function mountComponent({ syncPatches = [conflict], onError } = {}) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const dataStore = useDataStore(pinia);
  dataStore.projectPreferencesTypes = [];
  dataStore.syncTrench = "T1";
  dataStore.syncNewVersion = "v2";
  dataStore.checkedTrenchesVersion.T1 = "v1";
  dataStore.checkedTrenchesData.T1 = [
    localItemA.withTrench("T1").build(),
    itemB.withTrench("T1").build(),
  ];
  dataStore.syncPatches = syncPatches;
  // Mounted like in TheTable, which removes ThePatches once the conflicts are closed.
  const wrapper = mount(
    {
      components: { ThePatches },
      computed: {
        syncPatches: () => dataStore.syncPatches,
      },
      methods: { clearTheItem },
      template:
        '<ThePatches v-if="syncPatches" @clear-the-item="clearTheItem" />',
    },
    {
      global: {
        config: { errorHandler: onError },
        mocks: { $t: (key) => key },
        plugins: [pinia, Quasar],
        stubs: { "q-tooltip": true },
      },
    },
  );
  return { dataStore, wrapper };
}

const localItemsWithoutTrench = [localItemA.build(), itemB.build()];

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
    function conflictItem(identifier) {
      return wrapper
        .findAll('[data-test="patches-conflict"]')
        .find((item) => item.text().includes(identifier));
    }

    async function chooseVersion({ identifier, version }) {
      await conflictItem(identifier)
        .findAll('[data-test="patches-version"]')
        .find((option) => option.text() === version)
        .trigger("click");
    }

    async function clickUpload() {
      await wrapper.find('[data-test="patches-upload"]').trigger("click");
    }

    async function sync() {
      await clickUpload();
      await flushPromises();
    }

    describe("when the conflicts are merged", () => {
      beforeEach(async () => {
        apiPushTrench.mockResolvedValue(okAnswer.build());
        await sync();
      });

      it("should push the trench in conflict", () => {
        expect(apiPushTrench.mock.calls[0][0]).toBe("T1");
      });

      it("should push against the server version", () => {
        expect(apiPushTrench.mock.calls[0][1]).toBe("v2");
      });

      it("should send the items without conflict without their trench name", () => {
        expect(sentSurveys()).toContainEqual(itemB.build());
      });

      it("should send the item with both the local and the server changes", () => {
        expect(sentSurveys()).toContainEqual(
          localItemA.withNote("server note").build(),
        );
      });
    });

    describe("when the server version is chosen", () => {
      it("should send the server item", async () => {
        apiPushTrench.mockResolvedValue(okAnswer.build());
        await chooseVersion({ identifier: "SU-1", version: "Server" });

        await sync();

        expect(sentSurveys()).toContainEqual(conflict.new);
      });
    });

    describe("when the local version is chosen", () => {
      it("should send the local item", async () => {
        apiPushTrench.mockResolvedValue(okAnswer.build());
        await chooseVersion({ identifier: "SU-1", version: "Local" });

        await sync();

        expect(sentSurveys()).toContainEqual(localItemA.build());
      });
    });

    describe("when the server saves the push", () => {
      beforeEach(() => {
        apiPushTrench.mockResolvedValue(
          pushAnswerBuilder().withVersion("v3").build(),
        );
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
            expect.arrayContaining([itemB.withTrench("T1").build()]),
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
          expect(clearTheItem).toHaveBeenCalledTimes(1);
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

        await clickUpload();
        await vi.waitFor(() => expect(storeDataInIndexedDB).toHaveBeenCalled());

        expect(lsLoadCheckedTrenchesVersion().T1).toBe("v1");
      });

      it("should keep the previous version if the items cannot be saved", async () => {
        storeDataInIndexedDB.mockImplementation(async () => {
          throw new Error("QuotaExceededError");
        });

        ({ wrapper } = mountComponent({ onError: vi.fn() }));

        await sync();

        expect(lsLoadCheckedTrenchesVersion().T1).toBe("v1");
      });
    });

    describe.each(["Server", "Local", "Merged"])(
      "when the %s version is sent",
      (choice) => {
        it("should not send the trench name", async () => {
          apiPushTrench.mockResolvedValue(okAnswer.build());
          await chooseVersion({ identifier: "SU-1", version: choice });

          await sync();

          expect(sentSurveys().filter((survey) => "Trench" in survey)).toEqual(
            [],
          );
        });
      },
    );

    describe("when an item was created on the server", () => {
      const createdOnServer = patchBuilder()
        .withId("N")
        .withNew(
          itemBuilder()
            .withIdentifierUUID("N")
            .withIdentifier("SU-3")
            .withTitle("created on the server")
            .build(),
        )
        .build();

      beforeEach(() => {
        ({ dataStore, wrapper } = mountComponent({
          syncPatches: [createdOnServer],
        }));
        apiPushTrench.mockResolvedValue(okAnswer.build());
      });

      it.each(["Server", "Merged"])(
        "should send the server item when the %s version is chosen",
        async (choice) => {
          await chooseVersion({ identifier: "SU-3", version: choice });

          await sync();

          expect(sentSurveys()).toContainEqual(createdOnServer.new);
        },
      );

      it("should not send the item when the local version is chosen", async () => {
        await chooseVersion({ identifier: "SU-3", version: "Local" });

        await sync();

        expect(sentSurveys()).toEqual(localItemsWithoutTrench);
      });
    });

    describe("when an item was deleted on the server", () => {
      const deletedOnServer = patchBuilder()
        .withId("B")
        .withOld(itemB.build())
        .withNew(null)
        .build();

      function sentItemB() {
        return sentSurveys().filter((survey) => survey?.IdentifierUUID === "B");
      }

      beforeEach(() => {
        ({ dataStore, wrapper } = mountComponent({
          syncPatches: [deletedOnServer],
        }));
        apiPushTrench.mockResolvedValue(okAnswer.build());
      });

      it("should keep the item in the conflicts so the choice can be changed", () => {
        expect(
          conflictItem("SU-2").findAll('[data-test="patches-version"]'),
        ).toHaveLength(3);
      });

      it.each(["Server", "Merged"])(
        "should not send the item when the %s version is chosen",
        async (choice) => {
          await chooseVersion({ identifier: "SU-2", version: choice });

          await sync();

          expect(sentItemB()).toEqual([]);
        },
      );

      it("should send the local item when the local version is chosen", async () => {
        await chooseVersion({ identifier: "SU-2", version: "Local" });

        await sync();

        expect(sentItemB()).toEqual([itemB.build()]);
      });

      it("should not send the item again after a pull during the merge", async () => {
        apiPushTrench.mockImplementation(async (trenchName, head) =>
          head === "v3"
            ? pushAnswerBuilder().withVersion("v4").build()
            : pushAnswerBuilder()
                .withStatus("pull")
                .withVersion("v3")
                .withUpdates([])
                .build(),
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
          syncPatches: [
            patchBuilder().withOld(conflict.old).withNew(null).build(),
          ],
        }));
        apiPushTrench.mockResolvedValue(okAnswer.build());

        await sync();

        expect(sentSurveys()).toContainEqual(localItemA.build());
      });
    });

    describe("when an item deleted locally was changed on the server", () => {
      const itemC = itemBuilder()
        .withIdentifierUUID("C")
        .withIdentifier("SU-4");
      const changedOnServer = patchBuilder()
        .withId("C")
        .withOld(itemC.build())
        .withNew(itemC.withTitle("changed on the server").build())
        .build();

      function sentItemC() {
        return sentSurveys().filter((survey) => survey?.IdentifierUUID === "C");
      }

      beforeEach(() => {
        ({ dataStore, wrapper } = mountComponent({
          syncPatches: [changedOnServer],
        }));
        apiPushTrench.mockResolvedValue(okAnswer.build());
      });

      it("should send the server item when the merged version is chosen", async () => {
        await sync();

        expect(sentItemC()).toEqual([changedOnServer.new]);
      });

      it("should not send the item when the local version is chosen", async () => {
        await chooseVersion({ identifier: "SU-4", version: "Local" });

        await sync();

        expect(sentSurveys()).toEqual(localItemsWithoutTrench);
      });
    });

    describe("when someone else syncs the trench during the merge", () => {
      const changedBySomeoneElse = patchBuilder()
        .withId("B")
        .withOld(itemB.build())
        .withNew(itemB.withTitle("changed by someone else").build())
        .build();

      function serverAtVersion3({ updates }) {
        apiPushTrench.mockImplementation(async (trenchName, head) =>
          head === "v3"
            ? pushAnswerBuilder().withVersion("v4").build()
            : pushAnswerBuilder()
                .withStatus("pull")
                .withVersion("v3")
                .withUpdates(updates)
                .build(),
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
            localItemA.withNote("server note").build(),
          );
        });

        it("should send the change of the other person", () => {
          expect(secondPushSurveys()).toContainEqual(changedBySomeoneElse.new);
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
              patchBuilder()
                .withOld(conflict.new)
                .withNew(itemA.withNote("third note").build())
                .build(),
            ],
          });
          await sync();
          await sync();
        });

        it("should merge the new change with the merge already done", () => {
          expect(secondPushSurveys()).toContainEqual(
            localItemA.withNote("third note").build(),
          );
        });
      });
    });

    describe("when the server has an even newer version", () => {
      const updates = [patchBuilder().withOld(itemA.build()).build()];

      beforeEach(async () => {
        apiPushTrench.mockResolvedValue(
          pushAnswerBuilder()
            .withStatus("pull")
            .withoutVersion()
            .withUpdates(updates)
            .build(),
        );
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
        apiPushTrench.mockResolvedValue(
          pushAnswerBuilder().withStatus("forbidden").withoutVersion().build(),
        );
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
