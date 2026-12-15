import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setActivePinia, createPinia } from "pinia";

vi.mock("quasar", () => ({ Notify: { create: vi.fn() } }));
vi.mock("@/services/ApiClient", () => ({
  apiPushTrench: vi.fn(),
  apiUploadAttachment: vi.fn(),
}));
vi.mock("@/services/indexedDbManager", () => ({
  openDB: vi.fn(async () => ({})),
  readDataInIndexedDB: vi.fn(),
  getPendingAttachment: vi.fn(),
  deletePendingAttachment: vi.fn(),
  storeDataInIndexedDB: vi.fn(),
}));

import { Notify } from "quasar";
import { apiPushTrench, apiUploadAttachment } from "@/services/ApiClient";
import {
  deletePendingAttachment,
  getPendingAttachment,
  readDataInIndexedDB,
  storeDataInIndexedDB,
} from "@/services/indexedDbManager";
import { lsLoadCheckedTrenchesVersion } from "@/services/localStorageManager";
import { pushSurvey } from "@/services/pushSurveyService";
import { useDataStore } from "@/stores/data";
import { itemBuilder } from "@/tests/builders/itemBuilder";
import { patchBuilder } from "@/tests/builders/patchBuilder";
import { pushAnswerBuilder } from "@/tests/builders/pushAnswerBuilder";

const archived = {
  IdentifierUUID: "A",
  Identifier: "FK1",
  RightsStatus: "Archived",
  Title: "old",
  Trench: "T1",
};

function push(surveys) {
  return pushSurvey({
    trenchName: "T1",
    trenchVersion: "v1",
    trenchSurvey: surveys,
    projectPreferencesBase64: "",
  });
}

describe("pushSurvey and archived items", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    readDataInIndexedDB.mockResolvedValue(JSON.stringify([archived]));
  });

  it("does not send a push that modifies an archived item", async () => {
    expect(await push([{ ...archived, Title: "new" }])).toBeNull();

    expect(apiPushTrench).not.toHaveBeenCalled();
    expect(Notify.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "negative",
        message: expect.stringContaining("FK1"),
      }),
    );
  });

  it("pushes when archived items are untouched", async () => {
    apiPushTrench.mockResolvedValue({ data: { status: "ok", version: "v1" } });

    await push([archived, { IdentifierUUID: "B", Title: "new", Trench: "T1" }]);

    expect(apiPushTrench).toHaveBeenCalledTimes(1);
    expect(apiPushTrench.mock.calls[0][2][0]).not.toHaveProperty("Trench");
  });

  it("reports archived items rejected by the server", async () => {
    // e.g. archived on the server by someone else since the last sync
    readDataInIndexedDB.mockResolvedValue(null);
    apiPushTrench.mockRejectedValue({
      response: { status: 409, data: { archived: ["A"] } },
    });

    expect(await push([{ ...archived, Title: "new" }])).toBeNull();
    expect(Notify.create).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("FK1") }),
    );
  });
});

describe("pushSurveyService", () => {
  describe("pushSurvey", () => {
    let dataStore;
    let item;

    beforeEach(() => {
      setActivePinia(createPinia());
      vi.clearAllMocks();
      readDataInIndexedDB.mockResolvedValue(null);
      localStorage.clear();
      dataStore = useDataStore();
      dataStore.checkedTrenchesData.T1 = [
        itemBuilder().withTitle("edited").withTrench("T1").build(),
      ];
      item = dataStore.checkedTrenchesData.T1[0];
    });

    describe("when the server saves the push", () => {
      let answer;

      beforeEach(async () => {
        apiPushTrench.mockResolvedValue(pushAnswerBuilder().build());
        answer = await push(dataStore.checkedTrenchesData.T1);
      });

      it("should send the items without their trench name", () => {
        expect(apiPushTrench.mock.calls[0][2]).toEqual([
          itemBuilder().withTitle("edited").build(),
        ]);
      });

      it("should send the trench version the items come from", () => {
        expect(apiPushTrench.mock.calls[0][1]).toBe("v1");
      });

      it("should record the new trench version in the store", () => {
        expect(dataStore.checkedTrenchesVersion.T1).toBe("v2");
      });

      it("should record the new trench version in the browser", () => {
        expect(lsLoadCheckedTrenchesVersion().T1).toBe("v2");
      });

      it("should return the server answer", () => {
        expect(answer).toEqual(pushAnswerBuilder().build());
      });

      it("should keep the store items edited by the item form", () => {
        expect(dataStore.checkedTrenchesData.T1[0]).toBe(item);
      });

      it("should remember the pushed surveys as the last synced state", () => {
        expect(storeDataInIndexedDB).toHaveBeenCalledWith({}, "T1", [
          itemBuilder().withTitle("edited").withTrench("T1").build(),
        ]);
      });

      it("should tell that the changes are saved", () => {
        expect(Notify.create).toHaveBeenCalledWith(
          expect.objectContaining({ type: "positive" }),
        );
      });
    });

    describe("when the trench is saved in the browser after a push", () => {
      beforeEach(() => {
        dataStore.checkedTrenchesVersion.T1 = "v1";
        localStorage.setItem(
          "lsLocalTrenchesVersion",
          JSON.stringify({ T1: "v1" }),
        );
        apiPushTrench.mockResolvedValue(pushAnswerBuilder().build());
      });

      afterEach(() => {
        storeDataInIndexedDB.mockReset();
      });

      it("should save the items before the new trench version", async () => {
        let versionWhenItemsAreSaved;
        storeDataInIndexedDB.mockImplementation(async () => {
          versionWhenItemsAreSaved = lsLoadCheckedTrenchesVersion().T1;
        });

        await push(dataStore.checkedTrenchesData.T1);

        expect(versionWhenItemsAreSaved).toBe("v1");
      });

      it("should keep the previous version if the browser closes while the items are saved", async () => {
        storeDataInIndexedDB.mockReturnValue(new Promise(() => {}));

        push(dataStore.checkedTrenchesData.T1);
        await vi.waitFor(() => expect(storeDataInIndexedDB).toHaveBeenCalled());

        expect(lsLoadCheckedTrenchesVersion().T1).toBe("v1");
      });

      it("should keep the previous version if the items cannot be saved", async () => {
        storeDataInIndexedDB.mockRejectedValue(new Error("QuotaExceededError"));

        await push(dataStore.checkedTrenchesData.T1).catch(() => {});

        expect(lsLoadCheckedTrenchesVersion().T1).toBe("v1");
      });
    });

    describe("when a pushed item has attachments", () => {
      it("should forget the attachments waiting to be sent", async () => {
        item.RelationAttachments = "n=photo.jpg\nd=abc";
        apiPushTrench.mockResolvedValue(pushAnswerBuilder().build());

        await push(dataStore.checkedTrenchesData.T1);

        expect(deletePendingAttachment).toHaveBeenCalledWith({}, "photo.jpg");
      });
    });

    describe("when the server misses an attachment", () => {
      const missingAnswer = pushAnswerBuilder()
        .withStatus("missing")
        .withoutVersion()
        .withMissing(["photo.jpg"])
        .build();

      beforeEach(() => {
        item.RelationAttachments = "n=photo.jpg\nd=abc";
        getPendingAttachment.mockResolvedValue({ blob: "photo bytes" });
      });

      afterEach(() => {
        apiPushTrench.mockReset();
        getPendingAttachment.mockReset();
      });

      describe("when the attachment is in the browser", () => {
        beforeEach(async () => {
          apiPushTrench
            .mockResolvedValueOnce(missingAnswer)
            .mockResolvedValueOnce(pushAnswerBuilder().build());
          await push(dataStore.checkedTrenchesData.T1);
        });

        it("should upload the attachment", () => {
          expect(apiUploadAttachment).toHaveBeenCalledWith(
            "T1",
            "photo.jpg",
            "abc",
            "photo bytes",
          );
        });

        it("should push the items again", () => {
          expect(apiPushTrench).toHaveBeenCalledTimes(2);
        });
      });

      describe("when the server still misses the same attachment", () => {
        beforeEach(async () => {
          apiPushTrench.mockResolvedValue(missingAnswer);
          await push(dataStore.checkedTrenchesData.T1);
        });

        it("should stop pushing", () => {
          expect(apiPushTrench).toHaveBeenCalledTimes(2);
        });

        it("should tell that the attachments could not be sent", () => {
          expect(Notify.create).toHaveBeenCalledWith(
            expect.objectContaining({ type: "negative" }),
          );
        });

        it("should keep the previous trench version", () => {
          expect(dataStore.checkedTrenchesVersion.T1).toBeUndefined();
        });
      });

      describe("when the attachment is not in the browser", () => {
        beforeEach(async () => {
          getPendingAttachment.mockResolvedValue(undefined);
          apiPushTrench.mockResolvedValue(missingAnswer);
          await push(dataStore.checkedTrenchesData.T1);
        });

        it("should not push the items again", () => {
          expect(apiPushTrench).toHaveBeenCalledTimes(1);
        });

        it("should tell which attachment is missing", () => {
          expect(Notify.create).toHaveBeenCalledWith(
            expect.objectContaining({
              type: "negative",
              message: expect.stringContaining("photo.jpg"),
            }),
          );
        });
      });
    });

    describe("when the server has a newer version of the trench", () => {
      const updates = [patchBuilder().build()];

      beforeEach(async () => {
        apiPushTrench.mockResolvedValue(
          pushAnswerBuilder()
            .withStatus("pull")
            .withVersion("v3")
            .withUpdates(updates)
            .build(),
        );
        await push(dataStore.checkedTrenchesData.T1);
      });

      it("should keep the conflicts to solve", () => {
        expect(dataStore.syncPatches).toEqual(updates);
      });

      it("should keep the trench in conflict", () => {
        expect(dataStore.syncTrench).toBe("T1");
      });

      it("should keep the server version to push against", () => {
        expect(dataStore.syncNewVersion).toBe("v3");
      });

      it("should warn that the server has a newer version", () => {
        expect(Notify.create).toHaveBeenCalledWith(
          expect.objectContaining({ type: "warning" }),
        );
      });

      it("should not save the items in the browser", () => {
        expect(storeDataInIndexedDB).not.toHaveBeenCalled();
      });
    });

    describe("when the server cannot be reached", () => {
      it("should let the error through", async () => {
        apiPushTrench.mockRejectedValue(new Error("Network Error"));

        await expect(push(dataStore.checkedTrenchesData.T1)).rejects.toThrow(
          "Network Error",
        );
      });
    });

    describe("when an item changes while the push is prepared", () => {
      it("should remember as synced exactly what it sent", async () => {
        item.Extra = { value: "before" };
        readDataInIndexedDB.mockImplementation(async () => {
          item.Extra.value = "typed during the push";
          return null;
        });
        apiPushTrench.mockResolvedValue(pushAnswerBuilder().build());

        await push(dataStore.checkedTrenchesData.T1);

        expect(storeDataInIndexedDB.mock.calls[0][2][0].Extra).toEqual(
          apiPushTrench.mock.calls[0][2][0].Extra,
        );
      });
    });

    describe("when the server receives no change", () => {
      it("should warn that nothing was saved", async () => {
        apiPushTrench.mockResolvedValue(
          pushAnswerBuilder().withStatus("ok").withVersion("v1").build(),
        );

        await push(dataStore.checkedTrenchesData.T1);

        expect(Notify.create).toHaveBeenCalledWith(
          expect.objectContaining({ type: "warning" }),
        );
      });
    });

    describe("when the account cannot write to the trench", () => {
      it("should tell that nothing was saved", async () => {
        apiPushTrench.mockResolvedValue(
          pushAnswerBuilder().withStatus("forbidden").withVersion("v1").build(),
        );

        await push(dataStore.checkedTrenchesData.T1);

        expect(Notify.create).toHaveBeenCalledWith(
          expect.objectContaining({ type: "negative" }),
        );
      });
    });
  });
});
