<template>
  <div class="ThePatcheswrapper justify-content-center">
    <!--header-->
    <div
      class="sticky-top q-fixed bg-grey-1 q-px-sm full-width row items-center justify-between"
    >
      <div>
        <q-btn
          round
          color="secondary"
          class="q-my-sm"
          icon="undo"
          :size="'sm'"
          @click="setSyncPatches('')"
        /><q-tooltip class="bg-accent">abort uploading</q-tooltip>
      </div>

      {{
        syncPatches.length > 1
          ? syncPatches.length + " conflicts to manage"
          : syncPatches.length + " conflict to manage"
      }}
      <div>
        <q-btn
          round
          color="secondary"
          class="q-my-sm"
          data-test="patches-upload"
          icon="cloud_upload"
          :size="'sm'"
          @click="syncSurvey()"
        />
        <q-tooltip class="bg-accent">upload to iDig server</q-tooltip>
      </div>
    </div>

    <div id="main" class="q-px-sm">
      <q-list separator class="q-px-sm">
        <q-item
          v-for="conflict in resolvedConflicts"
          :key="conflict.id"
          class="q-px-sm"
          data-test="patches-conflict"
        >
          <q-item-section>
            <q-item-label
              ><strong
                >{{ projectPreferencesTypesTranslation[conflict.shown.Type] }}
                {{ conflict.shown.Identifier }}
              </strong></q-item-label
            >
            <q-item-label v-if="!conflict.item" class="q-pl-md">
              {{ $t("app.conflict_item_deleted") }}
            </q-item-label>
            <q-item-label
              v-for="key in keyModified[conflict.id]"
              v-else
              :key="key"
              class="q-pl-md"
            >
              <strong
                >{{
                  projectPreferencesFieldsWithTranslation[key] ?? key
                }}:</strong
              >

              {{ conflict.item[key] }}
            </q-item-label>
          </q-item-section>
          <q-item-section side class="q-px-sm">
            <q-option-group
              v-model="UUIDsWithSelectedOptions[conflict.id]"
              :options="versionOptions"
              inline
              dense
              borderless
            >
              <template #label="option">
                <span data-test="patches-version">{{ option.label }}</span>
              </template>
            </q-option-group>
          </q-item-section>
        </q-item>
      </q-list>
    </div>
  </div>
</template>

<script>
import { mapState, mapActions } from "pinia";
import { Notify } from "quasar";
import { useDataStore } from "@/stores/data";
import { apiPushTrench } from "@/services/ApiClient";
import { lsStoreCheckedTrenchVersion } from "@/services/localStorageManager";
import { removeTrenchFromItems } from "@/services/helpers/trenchHelper";
import { changedFields, resolveConflict } from "@/services/syncConflicts";

export default {
  name: "ThePatches",
  emits: ["clearTheItem"],
  data() {
    return {
      UUIDsWithSelectedOptions: {},
      versionOptions: [
        { label: "Server", value: "server" },
        { label: "Local", value: "local" },
        { label: "Merged", value: "merged" },
      ],
    };
  },
  computed: {
    ...mapState(useDataStore, [
      "syncPatches",
      "syncTrench",
      "syncNewVersion",
      "checkedTrenchesVersion",
      "projectPreferencesFieldsWithTranslation",
      "projectPreferencesTypesTranslation",
      "checkedTrenchesData",
      "projectPreferencesBase64",
    ]),

    UUIDsSyncPatches() {
      return this.syncPatches.map((obj) => obj.id);
    },

    itemsEdited() {
      return this.checkedTrenchesData[this.syncTrench]
        .filter((item) => this.UUIDsSyncPatches.includes(item.IdentifierUUID))
        .map((item) => item);
    },

    totalPatches() {
      return this.syncPatches.map((patche) => {
        const local = this.itemsEdited.find(
          (item) => item.IdentifierUUID === patche.id,
        );
        return { ...patche, local };
      });
    },

    keyModified() {
      const result = {};
      this.totalPatches.forEach((patche) => {
        result[patche.id] = changedFields({
          old: patche.old,
          server: patche.new,
          local: patche.local,
        });
      });
      return result;
    },

    resolvedConflicts() {
      return this.totalPatches.map((patche) => ({
        id: patche.id,
        item: resolveConflict({
          patch: patche,
          choice: this.UUIDsWithSelectedOptions[patche.id],
        }),
        shown: patche.new ?? patche.local ?? patche.old,
      }));
    },

    finalVersionItems() {
      return this.resolvedConflicts
        .map(({ item }) => item)
        .filter((item) => item);
    },
  },

  async mounted() {
    this.selectMergedVersionForEachConflict();
    navigator.clipboard.writeText(JSON.stringify(this.syncPatches)); // Copy to clipboard for debugging
  },

  methods: {
    ...mapActions(useDataStore, [
      "setSyncPatches",
      "setSyncNewVersion",
      "trenchtoSync",
      "UpdateSyncTrenchData",
      "keepResolvedConflicts",
    ]),

    selectMergedVersionForEachConflict() {
      this.syncPatches.forEach((patche) => {
        this.UUIDsWithSelectedOptions[patche.id] = "merged";
      });
    },

    async syncSurvey() {
      const head = this.syncNewVersion;
      const preferences = this.projectPreferencesBase64;
      const resolvedConflicts = this.resolvedConflicts;
      const resolvedItems = removeTrenchFromItems(this.finalVersionItems);

      const surveys = [
        ...this.trenchtoSync(this.syncTrench).filter(
          (item) => !this.UUIDsSyncPatches.includes(item.IdentifierUUID),
        ),
        ...resolvedItems,
      ];
      let resp = await apiPushTrench(
        this.syncTrench,
        head,
        surveys,
        preferences,
      );

      if (resp.data.status === "pushed" || resp.data.status === "ok") {
        this.checkedTrenchesVersion[this.syncTrench] = resp.data.version;
        await this.UpdateSyncTrenchData(this.syncTrench, surveys);
        lsStoreCheckedTrenchVersion({
          trenchName: this.syncTrench,
          version: resp.data.version,
        });

        Notify.create({
          type: "positive",
          message: `The item was saved`,
        });
        this.setSyncPatches("");
        this.$emit("clearTheItem");
      } else if (resp.data.status === "pull") {
        // The resolved conflicts stay local until the server accepts them:
        // the new conflicts are then merged on top of them.
        this.keepResolvedConflicts({
          trenchName: this.syncTrench,
          conflicts: resolvedConflicts,
        });
        this.setSyncNewVersion(resp.data.version);
        this.setSyncPatches(resp.data.updates);
        this.selectMergedVersionForEachConflict();
        Notify.create({
          type: "warning",
          message: `There is a newer version on server`,
        });
      } else {
        Notify.create({
          type: "warning",
          message: `iDig server returned : ${resp.data.status}`,
        });
      }
    },
  },
};
</script>

<style scoped>
.ThePatcheswrapper {
  position: absolute;
  width: 90%;
  height: 90vh;
  overflow-y: auto;
  background: rgb(255, 255, 255);
  z-index: 1034;
  -ms-overflow-style: none; /* Internet Explorer 10+ */
  scrollbar-width: none; /* Firefox */
  border-radius: 12px;
}
.ThePatcheswrapper::-webkit-scrollbar {
  display: none; /* Safari and Chrome */
}
</style>
