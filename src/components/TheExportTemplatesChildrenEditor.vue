<template>
  <div class="children-editor">
    <div
      v-for="(entry, index) in entries"
      :key="index"
      class="row no-wrap items-start q-gutter-x-xs q-mb-xs"
    >
      <q-select
        :model-value="entry.relation"
        class="col"
        dense
        outlined
        emit-value
        map-options
        :options="relationOptions"
        :label="$t('app.export_children_relation')"
        @update:model-value="
          (relation) => update({ index, change: { relation } })
        "
      />
      <q-select
        :model-value="entry.useTemplate"
        class="col"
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
      <q-input
        :model-value="entry.label"
        class="children-label"
        dense
        outlined
        :placeholder="defaultLabel(entry.relation)"
        :label="$t('app.export_content_label')"
        stack-label
        @update:model-value="(label) => update({ index, change: { label } })"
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
      icon="account_tree"
      :label="$t('app.export_children_add')"
      :disable="
        !itemType || relationOptions.length === 0 || templateNames.length === 0
      "
      @click="add"
    />
    <div class="text-caption text-grey-7 q-mt-xs">
      {{ $t("app.export_children_help") }}
    </div>
  </div>
</template>

<script setup>
import { computed } from "vue";
import { relationOf } from "@/services/export/noticeTemplate";

// Children of a notice, written after its text with another template:
// [{ label, text: "{Context.Includes.Artifact}", useTemplate }].
const props = defineProps({
  modelValue: { type: Array, required: true },
  itemType: { type: String, default: "" },
  // [{ value: "Includes.Artifact", label, typeLabel }]
  relationOptions: { type: Array, default: () => [] },
  templateNames: { type: Array, default: () => [] },
});
const emit = defineEmits(["update:modelValue"]);

function entryRelation(entry) {
  const relation = relationOf(
    String(entry.text ?? "").replace(/^.*\{|\}.*$/gs, ""),
  );
  return relation ? `${relation.relation}.${relation.childType}` : null;
}

const entries = computed(() =>
  props.modelValue.map((entry) => ({
    label: entry.label ?? "",
    useTemplate: entry.useTemplate ?? null,
    relation: entryRelation(entry),
  })),
);

const templateOptions = computed(() =>
  props.templateNames.map((name) => ({ label: name, value: name })),
);

function defaultLabel(relation) {
  return (
    props.relationOptions.find((option) => option.value === relation)
      ?.typeLabel ?? ""
  );
}

function emitEntries(list) {
  emit(
    "update:modelValue",
    list.map(({ label, relation, useTemplate }) => ({
      ...(label && { label }),
      text: relation ? `{${props.itemType}.${relation}}` : "",
      useTemplate,
    })),
  );
}

function update({ index, change }) {
  emitEntries(
    entries.value.map((entry, i) =>
      i === index ? { ...entry, ...change } : entry,
    ),
  );
}

function add() {
  emitEntries([
    ...entries.value,
    {
      label: "",
      relation: props.relationOptions[0]?.value ?? null,
      useTemplate: props.templateNames[0] ?? null,
    },
  ]);
}

function remove(index) {
  emitEntries(entries.value.filter((entry, i) => i !== index));
}
</script>

<style scoped>
.children-label {
  width: 130px;
  flex: none;
}
</style>
