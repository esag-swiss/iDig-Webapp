import { beforeEach, describe, expect, it } from "vitest";

import {
  lsLoadCheckedTrenchesVersion,
  lsStoreCheckedTrenchVersion,
} from "@/services/localStorageManager";

describe("localStorageManager", () => {
  describe("lsStoreCheckedTrenchVersion", () => {
    beforeEach(() => {
      localStorage.setItem(
        "lsLocalTrenchesVersion",
        JSON.stringify({ T1: "v1", T2: "v1" }),
      );
      lsStoreCheckedTrenchVersion({ trenchName: "T1", version: "v2" });
    });

    it("should record the trench version", () => {
      expect(lsLoadCheckedTrenchesVersion().T1).toBe("v2");
    });

    it("should keep the versions of the other trenches", () => {
      expect(lsLoadCheckedTrenchesVersion().T2).toBe("v1");
    });
  });
});
