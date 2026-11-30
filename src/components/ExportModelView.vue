<template>
  <div>
    <div v-for="group in model.groups" :key="group.key">
      <div v-if="!nested" class="preview-group" :style="{ color: accent }">
        {{ group.label }}
      </div>

      <!-- Notice: one paragraph per item (a bulleted list for children) -->
      <component
        :is="nested ? 'ul' : 'div'"
        v-if="model.layout === 'notice'"
        :class="nested ? 'preview-list' : ''"
      >
        <component
          :is="nested ? 'li' : 'div'"
          v-for="(item, row) in group.items"
          :key="row"
          class="preview-notice"
        >
          <ExportModelViewRuns
            :runs="item.notice ?? []"
            :urls="urls"
            :accent="accent"
          />
        </component>
      </component>

      <!-- Table: one row per item -->
      <table v-else-if="model.layout === 'table'" class="preview-table">
        <thead>
          <tr :style="{ background: accent }">
            <th v-for="(column, index) in group.columns" :key="index">
              {{ column.label }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(item, row) in group.items" :key="row">
            <td v-for="(value, index) in item.values" :key="index">
              <ExportModelViewRuns
                :value="value"
                :runs="item.cells[index]"
                :urls="urls"
                :accent="accent"
              />
            </td>
          </tr>
        </tbody>
      </table>

      <!-- Gallery: thumbnails in a grid, their caption below -->
      <div
        v-else-if="model.layout === 'gallery'"
        class="preview-gallery"
        :style="{ '--per-row': perRow }"
      >
        <div v-for="(item, row) in group.items" :key="row" class="preview-cell">
          <!-- Same height for every image, so that the captions stay level -->
          <div class="preview-thumb-box" :style="{ height: thumbHeight }">
            <template v-if="item.thumb">
              <img
                v-if="urls[item.thumb.uuid]"
                :src="urls[item.thumb.uuid]"
                :alt="item.thumb.name"
                :title="item.thumb.name"
                class="preview-thumb"
              />
              <span v-else class="preview-thumb-empty">{{
                item.thumb.name
              }}</span>
            </template>
          </div>
          <ExportModelViewRuns
            :runs="item.caption ?? []"
            :urls="urls"
            :accent="accent"
          />
        </div>
      </div>

      <!-- Record: one sheet per item -->
      <template v-else>
        <div v-for="(item, row) in group.items" :key="row" class="q-mt-xs">
          <div
            v-if="item.heading"
            class="preview-heading"
            :style="{ color: accent }"
          >
            <ExportModelViewRuns
              :runs="item.headingRuns ?? null"
              :value="item.heading"
              :urls="urls"
              :accent="accent"
            />
          </div>
          <table class="preview-table preview-record">
            <tbody>
              <tr
                v-for="(line, index) in recordRows({
                  group,
                  item,
                  skipEmpty: model.skipEmpty,
                })"
                :key="index"
              >
                <th>{{ line.label }}</th>
                <td>
                  <ExportModelViewRuns
                    :value="line.value"
                    :runs="line.runs"
                    :urls="urls"
                    :accent="accent"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed } from "vue";
import ExportModelViewRuns from "@/components/ExportModelViewRuns.vue";
import { recordRows } from "@/services/export/exportModel";
import { galleryPerRow } from "@/services/export/noticeImages";

// An export model drawn in HTML, the children inside their parent.
const props = defineProps({
  model: { type: Object, required: true },
  urls: { type: Object, default: () => ({}) },
  accent: { type: String, default: "#26A69A" },
  nested: { type: Boolean, default: false },
});

const perRow = computed(() => galleryPerRow(props.model.images));

// The maximum height in cm, at the scale of the preview.
const thumbHeight = computed(() => {
  const height = Number(props.model.images?.maxHeight);
  return `${(height > 0 ? Math.min(height, 6) : 5) * 20}px`;
});
</script>

<style scoped>
.preview-group {
  font-size: 1.3em;
  font-weight: 500;
  margin-top: 8px;
}
.preview-heading {
  font-size: 1.1em;
  font-weight: 500;
}
.preview-notice {
  margin-top: 4px;
}
.preview-list {
  margin: 2px 0;
  padding-left: 18px;
}
.preview-table {
  border-collapse: collapse;
  width: 100%;
  margin: 2px 0;
}
.preview-table th,
.preview-table td {
  border: 1px solid #bdbdbd;
  padding: 2px 4px;
  vertical-align: top;
  text-align: left;
}
.preview-table thead th {
  color: white;
}
.preview-record th {
  width: 30%;
}
.preview-gallery {
  display: grid;
  grid-template-columns: repeat(var(--per-row), minmax(0, 1fr));
  gap: 8px;
  margin: 4px 0;
}
.preview-cell {
  text-align: center;
  min-width: 0;
}
.preview-thumb-box {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  margin-bottom: 2px;
}
.preview-thumb {
  display: block;
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}
.preview-thumb-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  background: #eceff1;
  color: #607d8b;
  font-size: 0.85em;
  word-break: break-all;
}
</style>
