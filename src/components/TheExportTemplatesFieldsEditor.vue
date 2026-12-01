<template>
  <div class="fields-editor">
    <q-tabs
      v-model="tab"
      dense
      align="left"
      no-caps
      active-color="secondary"
      indicator-color="secondary"
      class="text-grey-8"
    >
      <q-tab name="list" :label="listTabLabel" />
      <q-tab name="raw" :label="$t('app.export_notice_raw')" />
    </q-tabs>
    <q-separator />

    <!-- One line per column (Table) or per line of the record -->
    <div v-show="tab === 'list'" class="q-pt-sm">
      <div
        v-for="(entry, index) in entries"
        :key="entry.key"
        class="fields-row row no-wrap items-start q-mb-xs"
        :class="{ 'fields-row--over': overIndex === index }"
        @dragover.prevent="overIndex = index"
        @dragleave="overIndex = null"
        @drop.prevent="drop(index)"
      >
        <q-icon
          name="drag_indicator"
          size="20px"
          class="drag-handle text-grey-6 q-mt-sm"
          draggable="true"
          @dragstart="dragIndex = index"
          @dragend="endDrag"
        >
          <q-tooltip>{{ $t("app.export_content_move") }}</q-tooltip>
        </q-icon>
        <q-input
          :model-value="entry.label"
          class="fields-label q-mr-xs"
          dense
          outlined
          :placeholder="
            defaultLabel(entry.text) || $t('app.export_content_label')
          "
          @update:model-value="(label) => update({ index, change: { label } })"
        />
        <ExportNoticeEditor
          class="col"
          compact
          :model-value="entry.text"
          :field-options="fieldOptions"
          :suggested-fields="suggestedFields"
          :item-type="itemType"
          :relation-options="relationOptions"
          @update:model-value="(text) => update({ index, change: { text } })"
        />
        <!-- A relation: its children written with another template -->
        <q-select
          v-if="hasRelation(entry.text)"
          :model-value="entry.useTemplate"
          class="fields-template q-ml-xs"
          dense
          outlined
          emit-value
          map-options
          :options="templateOptions"
          :label="$t('app.export_children_template')"
          @update:model-value="
            (useTemplate) => update({ index, change: { useTemplate } })
          "
        />
        <q-btn
          flat
          dense
          round
          size="sm"
          icon="close"
          class="q-mt-xs"
          :aria-label="$t('app.export_delete')"
          @click="remove(index)"
        />
      </div>
      <q-btn
        size="sm"
        outline
        color="secondary"
        icon="add"
        :label="addLabel"
        @click="add"
      />
      <div class="text-caption text-grey-7 q-mt-xs">
        {{ $t("app.export_content_help", { example: "[Dm. {bd} cm]" }) }}
      </div>
    </div>

    <!-- The same list as JSON -->
    <div v-show="tab === 'raw'" class="q-pt-sm">
      <q-input
        :model-value="rawText"
        type="textarea"
        outlined
        rows="12"
        spellcheck="false"
        class="raw-input"
        :error="rawError"
        :error-message="$t('app.export_content_raw_error')"
        @update:model-value="onRaw"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import ExportNoticeEditor from "@/components/ExportNoticeEditor.vue";
import { t } from "@/i18n";
import {
  FIELD_IN_TEXT,
  baseField,
  relationOf,
} from "@/services/export/noticeTemplate";

// Custom content of a Record or a Table: a list of { label, text }, the
// text written like a notice. Field names saved by older versions
// ("Title") are shown as "{Title}".
const props = defineProps({
  modelValue: { type: Array, required: true },
  layout: { type: String, default: "table" },
  fieldOptions: { type: Array, default: () => [] },
  suggestedFields: { type: Array, default: () => [] },
  itemType: { type: String, default: "" },
  relationOptions: { type: Array, default: () => [] },
  // Templates that can write the children of a relation.
  templateNames: { type: Array, default: () => [] },
});
const emit = defineEmits(["update:modelValue"]);

const LIST_TAB_LABELS = {
  table: "app.export_content_columns",
  gallery: "app.export_content_caption",
};

let nextKey = 0;

const tab = ref("list");
const entries = ref([]);
const dragIndex = ref(null);
const overIndex = ref(null);
const rawText = ref("");
const rawError = ref(false);

const listTabLabel = computed(() =>
  t(LIST_TAB_LABELS[props.layout] ?? "app.export_content_lines"),
);

const addLabel = computed(() =>
  t(
    props.layout === "table"
      ? "app.export_content_add_column"
      : "app.export_content_add_line",
  ),
);

const templateOptions = computed(() => [
  { label: t("app.export_children_numbers"), value: null },
  ...props.templateNames.map((name) => ({ label: name, value: name })),
]);

const labels = computed(() =>
  Object.fromEntries(
    props.fieldOptions.map((option) => [
      option.value,
      option.label.replace(` (${option.value})`, ""),
    ]),
  ),
);

function hasRelation(text) {
  const pattern = new RegExp(FIELD_IN_TEXT.source, "gu");
  return [...String(text).matchAll(pattern)].some((match) =>
    relationOf(match[1]),
  );
}

function toEntry(entry) {
  if (typeof entry === "string") {
    return {
      key: nextKey++,
      label: "",
      text: entry.includes("{") ? entry : `{${entry}}`,
      useTemplate: null,
    };
  }
  return {
    key: nextKey++,
    label: entry?.label ?? "",
    text: String(entry?.text ?? ""),
    useTemplate: entry?.useTemplate ?? null,
  };
}

// Short form when possible: "{Artifact.Title} cm" alone, the object for a
// label or a template.
function savedEntries() {
  return entries.value.map(({ label, text, useTemplate }) => {
    if (!label && !useTemplate && text.includes("{")) {
      return text;
    }
    return {
      ...(label && { label }),
      text,
      ...(useTemplate && { useTemplate }),
    };
  });
}

function emitEntries() {
  emit("update:modelValue", savedEntries());
}

// Only for changes made elsewhere (template switch, raw text).
function isOutsideChange(value) {
  return JSON.stringify(value) !== JSON.stringify(savedEntries());
}

watch(
  () => props.modelValue,
  (value) => {
    if (isOutsideChange(value)) {
      entries.value = (value ?? []).map(toEntry);
    }
    if (!rawError.value) {
      rawText.value = JSON.stringify(value ?? [], null, 2);
    }
  },
  { immediate: true, deep: true },
);

function relationLabel(relation) {
  const value = `${relation.relation}.${relation.childType}`;
  return (
    props.relationOptions.find((option) => option.value === value)?.typeLabel ??
    relation.childType
  );
}

// Label shown when none is written: the one of the field, if the text holds
// only one.
function defaultLabel(text) {
  const match = String(text).match(FIELD_IN_TEXT);
  if (!match) {
    return "";
  }
  const relation = relationOf(match[1]);
  if (relation) {
    return relationLabel(relation);
  }
  const name = baseField(match[1]);
  return labels.value[name] ?? name;
}

function update({ index, change }) {
  Object.assign(entries.value[index], change);
  emitEntries();
}

function add() {
  entries.value.push(toEntry({ label: "", text: "", useTemplate: null }));
  emitEntries();
}

function remove(index) {
  entries.value.splice(index, 1);
  emitEntries();
}

function endDrag() {
  dragIndex.value = null;
  overIndex.value = null;
}

function drop(index) {
  const from = dragIndex.value;
  overIndex.value = null;
  if (from === null || from === index) {
    return;
  }
  const [moved] = entries.value.splice(from, 1);
  entries.value.splice(index, 0, moved);
  dragIndex.value = null;
  emitEntries();
}

function parseRawList(text) {
  const parsed = JSON.parse(text || "[]");
  if (!Array.isArray(parsed)) {
    throw new Error("not a list");
  }
  return parsed;
}

function onRaw(text) {
  rawText.value = text ?? "";
  try {
    const parsed = parseRawList(rawText.value);
    rawError.value = false;
    emit("update:modelValue", parsed);
  } catch {
    rawError.value = true;
  }
}
</script>

<style scoped>
.fields-label {
  width: 150px;
  flex: none;
}
.fields-template {
  width: 170px;
  flex: none;
}
.drag-handle {
  cursor: grab;
}
.fields-row--over {
  box-shadow: 0 -2px 0 var(--q-secondary);
}
.raw-input :deep(textarea) {
  font-family: monospace;
  font-size: 12px;
  line-height: 1.5;
  resize: vertical;
  min-height: 180px;
}
.raw-input :deep(.q-field__control) {
  height: auto;
}
</style>
