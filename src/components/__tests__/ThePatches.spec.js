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

function mountComponent({ onError } = {}) {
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
  dataStore.syncPatches = [conflict];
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
          expect.objectContaining(localItemA.withNote("server note").build()),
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

        expect(sentSurveys()).toContainEqual(
          expect.objectContaining(localItemA.build()),
        );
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
