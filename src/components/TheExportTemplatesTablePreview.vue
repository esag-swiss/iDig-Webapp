<template>
  <div class="table-preview">
    <div class="text-subtitle2 q-mb-xs">
      {{ $t("app.export_notice_preview") }}
    </div>

    <!-- A page of the Word document, in miniature -->
    <div class="preview-page q-pa-md" :style="{ fontFamily: font }">
      <div class="preview-title q-mb-xs" :style="{ color: accentColor }">
        {{ model.title }}
      </div>
      <div v-if="model.groups.length === 0" class="text-caption text-grey-7">
        {{ $t("app.export_notice_no_items") }}
      </div>

      <ExportModelView :model="model" :urls="imageUrls" :accent="accentColor" />
    </div>
  </div>
</template>

<script setup>
import { computed, reactive, watch } from "vue";
import ExportModelView from "@/components/ExportModelView.vue";
import { buildExportModel, documentTitle } from "@/services/export/exportModel";
import { loadThumbnailUrl } from "@/services/thumbnails";

const props = defineProps({
  template: { type: Object, required: true },
  items: { type: Array, default: () => [] },
  context: { type: Object, default: () => ({}) },
  font: { type: String, default: "Calibri" },
  accentColor: { type: String, default: "#26A69A" },
});

// Number of items shown.
const SAMPLES = { table: 6, record: 2, notice: 3, gallery: 8 };

const imageUrls = reactive({});

// The title counts every item of the selection, as in the export.
const model = computed(() => {
  const count = SAMPLES[props.template.layout] ?? 3;
  const sample = buildExportModel({
    items: props.items.slice(0, count),
    template: props.template,
    context: props.context,
  });
  return {
    ...sample,
    title: documentTitle({
      template: props.template,
      count: props.items.length,
      context: props.context,
    }),
  };
});

// Images of a model, its children's included.
function modelImages(exportModel) {
  return exportModel.groups
    .flatMap((group) => group.items)
    .flatMap((item) => [
      ...(item.thumb ? [{ images: [item.thumb] }] : []),
      ...(item.notice ?? []),
      ...(item.caption ?? []),
      ...item.cells.filter(Boolean).flat(),
    ])
    .flatMap((run) =>
      run.children ? modelImages(run.children) : (run.images ?? []),
    );
}

// Same cache as the table thumbnails.
function loadImageUrl(image) {
  if (image.uuid in imageUrls) {
    return;
  }
  imageUrls[image.uuid] = null;
  loadThumbnailUrl({
    attachment: { name: image.name, checksum: image.checksum },
    trench: image.trench,
  })
    .then((url) => {
      imageUrls[image.uuid] = url;
    })
    .catch(() => {});
}

watch(model, (exportModel) => modelImages(exportModel).forEach(loadImageUrl), {
  immediate: true,
});
</script>

<style scoped>
.table-preview {
  position: sticky;
  top: 0;
}
.preview-page {
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 4px;
  background: white;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
  max-height: 70vh;
  overflow: auto;
  font-size: 12px;
}
.preview-title {
  font-size: 1.6em;
  font-weight: 500;
}
</style>
