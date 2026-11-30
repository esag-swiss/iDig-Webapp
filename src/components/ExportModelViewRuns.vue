<template>
  <span v-if="!runs" class="preview-value">{{ value }}</span>
  <span v-else class="preview-value">
    <template v-for="(run, index) in runs" :key="index">
      <br v-if="run.paragraph" />
      <ExportModelView
        v-else-if="run.children"
        :model="run.children"
        :urls="urls"
        :accent="accent"
        nested
      />
      <template v-else-if="run.images">
        <!-- Each image with its caption below, as in Word -->
        <span
          v-for="(image, imageIndex) in run.images"
          :key="imageIndex"
          class="preview-figure"
        >
          <img
            v-if="urls[image.uuid]"
            :src="urls[image.uuid]"
            :alt="image.caption"
            :title="image.name"
            class="preview-image"
          />
          <span v-else class="preview-placeholder">{{ image.name }}</span>
          <span v-if="image.caption" class="preview-caption">
            <span
              v-for="(captionRun, captionIndex) in image.captionRuns ?? [
                { text: image.caption },
              ]"
              :key="captionIndex"
              :class="styleClasses(captionRun)"
              >{{ captionRun.text }}</span
            >
          </span>
        </span>
      </template>
      <span v-else :class="styleClasses(run)">{{ run.text }}</span>
    </template>
  </span>
</template>

<script setup>
import ExportModelView from "@/components/ExportModelView.vue";

// A value, or styled runs with their images and children.
defineProps({
  value: { type: String, default: "" },
  runs: { type: Array, default: null },
  urls: { type: Object, default: () => ({}) },
  accent: { type: String, default: "" },
});

function styleClasses(run) {
  return { "text-weight-bold": run.bold, "text-italic": run.italic };
}
</script>

<style scoped>
.preview-value {
  white-space: pre-wrap;
}
.preview-figure {
  display: block;
  margin: 2px 0 4px;
}
.preview-caption {
  display: block;
  font-size: 0.85em;
  color: #424242;
}
.preview-image {
  display: block;
  max-width: 100%;
  max-height: 120px;
}
.preview-placeholder {
  display: inline-block;
  background: #eceff1;
  color: #607d8b;
  padding: 2px 4px;
  word-break: break-all;
}
</style>
