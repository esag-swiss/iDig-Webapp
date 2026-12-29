<template>
  <div class="q-pa-xs">
    <q-btn-dropdown
      v-if="isLoaded"
      size="0.8em"
      rounded
      :outline="!isLoaded"
      size:xs
      color="secondary"
    >
      <template #label>
        <div class="q-pl-md">{{ $t("app.preferences") }}</div>
      </template>

      <q-item
        v-if="isLoaded"
        v-close-popup
        clickable
        @click="importPreferences"
      >
        <q-item-section avatar>
          <q-icon name="file_upload" color="secondary" />
        </q-item-section>
        <q-item-section>
          <q-item-label>{{ $t("app.upload local pref") }}</q-item-label>
        </q-item-section>
      </q-item>
      <q-item
        v-if="isLoaded"
        v-close-popup
        clickable
        @click="exportPreferences"
      >
        <q-item-section avatar>
          <q-icon name="file_download" color="secondary" />
        </q-item-section>
        <q-item-section>
          <q-item-label>{{ $t("app.download pref") }}</q-item-label>
        </q-item-section>
      </q-item>
      <q-item v-if="isLoaded">
        <q-item-section avatar>
          <q-icon name="file_upload" color="secondary" />
        </q-item-section>
        <q-item-section>
          <q-item-label>{{ $t("app.upload pref from trench") }}</q-item-label>
        </q-item-section>
        <q-item-section>
          <q-btn-dropdown>
            <q-list dense>
              <q-item
                v-for="trenchName in projectTrenchesNames"
                :key="trenchName"
                v-close-popup
                clickable
                @click="importTrenchPreferences(trenchName)"
              >
                <q-item-section>
                  <q-item-label>{{ trenchName }}</q-item-label>
                </q-item-section>
              </q-item>
            </q-list>
          </q-btn-dropdown>
        </q-item-section>
      </q-item>
    </q-btn-dropdown>
  </div>
</template>

<script>
import { mapActions, mapState } from "pinia";
import { useAppStore } from "@/stores/app";
import { useDataStore } from "@/stores/data";
import { lsStoreProjectsPreferencesBase64 } from "@/services/localStorageManager";
import { Notify } from "quasar";

export default {
  computed: {
    ...mapState(useAppStore, ["isLoaded"]),
    ...mapState(useDataStore, [
      "projectPreferencesBase64",
      "projectTrenchesNames",
    ]),
  },
  methods: {
    ...mapActions(useDataStore, [
      "setProjectPreferencesCrs",
      "setProjectPreferencesTypes",
      "setProjectPreferencesFields",
      "setProjectPreferencesBase64",
      "fetchAndLoadPreferences",
    ]),
    importPreferences() {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "application/json";
      input.onchange = (e) => {
        const file = e.target.files[0];
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const base64 = btoa(unescape(encodeURIComponent(reader.result)));

            // 1 Store locally preferences in case of pushing trenches
            this.setProjectPreferencesBase64(base64);
            // 2 Store preferences also in localStorage for next session
            lsStoreProjectsPreferencesBase64(base64);

            // 3 Parse the JSON to extract and aplly preferences
            let preferences = "";
            try {
              // Attempt to parse the JSON, handling potential formatting issues
              const original = reader.result;
              const cleaned = original.replace(/,\s*(?=[}\]])/g, "");
              if (original !== cleaned) {
                console.warn(
                  " Removed trailing commas from JSON input to ensure valid format.",
                );
              }
              preferences = JSON.parse(cleaned);
            } catch (e) {
              console.error("Error parsing preferences JSON:", e);
            }

            this.setProjectPreferencesCrs(preferences.crs || "EPSG:4326");
            this.setProjectPreferencesTypes(preferences.types || []);
            this.setProjectPreferencesFields(preferences.fields || []);
          } catch (err) {
            console.error("Invalid JSON file");
          }
        };
        reader.readAsText(file);
      };
      input.click();
    },
    exportPreferences() {
      if (!this.projectPreferencesBase64) {
        return;
      }

      const binary = window.atob(this.projectPreferencesBase64);
      const bytes = Uint8Array.from(binary, (character) =>
        character.charCodeAt(0),
      );
      const url = URL.createObjectURL(
        new Blob([bytes], { type: "application/json;charset=utf-8" }),
      );
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "preferences.json";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    },
    async importTrenchPreferences(trench) {
      await this.fetchAndLoadPreferences(trench);
      try {
        await this.fetchAndLoadPreferences(trench);
        let message = `${this.$t("app.preferencesLoaded")} : ${trench}`;
        Notify.create({
          type: "positive",
          message,
          html: true,
          timeout: 10000,
        });
      } catch (e) {
        console.error(e);
        this.setIsLoaded(false);
      }
    },
  },
};
</script>
