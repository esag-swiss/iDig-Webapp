import { beforeEach, describe, expect, it } from "vitest";
import { createPinia, setActivePinia } from "pinia";

import { useAppStore } from "@/stores/app";
import {
  lsLoadProfiles,
  lsLoadCheckedTrenchesVersion,
  lsStoreCheckedTrenchVersion,
  lsStoreConnection,
  withoutPassword,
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

  describe("lsStoreConnection", () => {
    const connected = {
      server: "https://idig.example.org",
      project: "Agora",
      username: "marie",
    };
    const other = { ...connected, project: "Eretria" };

    beforeEach(() => {
      localStorage.setItem("profiles", JSON.stringify([connected, other]));
      setActivePinia(createPinia());
      useAppStore().$patch({ ...connected, password: "secret" });
      lsStoreConnection();
    });

    it("should remember the password in the connected profile", () => {
      expect(lsLoadProfiles()[0].password).toBe("secret");
    });

    it("should leave the other profiles unchanged", () => {
      expect(lsLoadProfiles()[1]).toEqual(other);
    });
  });

  describe("withoutPassword", () => {
    it("should keep everything but the password", () => {
      const profile = {
        profile: "Marie",
        server: "https://idig.example.org",
        project: "Agora",
        username: "marie",
        lang: "fr",
      };
      expect(withoutPassword({ ...profile, password: "secret" })).toEqual(
        profile,
      );
    });
  });
});
