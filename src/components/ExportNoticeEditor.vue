<template>
  <div class="notice-editor" :class="{ 'notice-editor--compact': compact }">
    <q-tabs
      v-if="!compact"
      v-model="tab"
      dense
      align="left"
      no-caps
      active-color="secondary"
      indicator-color="secondary"
      class="text-grey-8"
    >
      <q-tab name="text" :label="$t('app.export_notice_text')" />
      <q-tab name="raw" :label="$t('app.export_notice_raw')" />
    </q-tabs>
    <q-separator v-if="!compact" />

    <!-- Free text with the fields as chips -->
    <div v-show="tab === 'text'" :class="{ 'q-pt-sm': !compact }">
      <div
        class="row items-center q-gutter-xs"
        :class="compact ? 'compact-toolbar' : 'q-mb-xs'"
      >
        <q-btn
          size="sm"
          :flat="compact"
          :dense="compact"
          outline
          color="secondary"
          icon="data_object"
          :label="compact ? undefined : $t('app.export_notice_insert_field')"
          @mousedown.prevent
          @click="openFieldMenu"
        />
        <q-btn
          flat
          dense
          size="sm"
          icon="format_bold"
          :aria-label="$t('app.export_notice_bold')"
          @mousedown.prevent
          @click="wrapSelection({ before: '**', after: '**' })"
          ><q-tooltip>{{ $t("app.export_notice_bold") }}</q-tooltip></q-btn
        >
        <q-btn
          flat
          dense
          size="sm"
          icon="format_italic"
          :aria-label="$t('app.export_notice_italic')"
          @mousedown.prevent
          @click="wrapSelection({ before: '*', after: '*' })"
          ><q-tooltip>{{ $t("app.export_notice_italic") }}</q-tooltip></q-btn
        >
        <q-btn
          flat
          dense
          size="sm"
          icon="data_array"
          :aria-label="$t('app.export_notice_group')"
          @mousedown.prevent
          @click="wrapSelection({ before: '[', after: ']' })"
          ><q-tooltip>{{ $t("app.export_notice_group_tip") }}</q-tooltip></q-btn
        >
      </div>

      <div class="notice-input-wrapper">
        <div
          ref="editor"
          class="notice-input"
          contenteditable="true"
          spellcheck="false"
          @input="onInput"
          @keydown.enter.prevent="insertLineBreak"
          @paste.prevent="onPaste"
          @keyup="saveRange"
          @mouseup="saveRange"
          @blur="onBlur"
          @contextmenu="onContextMenu"
        />
        <q-menu
          ref="fieldMenu"
          context-menu
          touch-position
          no-refocus
          @show="onMenuShow"
          @hide="restoreCursor"
        >
          <div class="q-pa-sm field-menu">
            <q-input
              v-model="fieldFilter"
              dense
              outlined
              autofocus
              clearable
              :placeholder="$t('app.export_notice_search_field')"
              @keydown.enter.prevent="insertFirstMatch"
            />
            <q-list dense class="field-menu-list">
              <q-item
                v-for="option in menuOptions"
                :key="option.value"
                v-close-popup
                clickable
                @click="insertField(option.value)"
              >
                <q-item-section>{{
                  option.title ?? labels[option.value]
                }}</q-item-section>
                <q-item-section side class="text-caption">
                  {{ option.value }}
                </q-item-section>
              </q-item>
            </q-list>
            <q-toggle
              v-if="suggestedFields.length > 0"
              v-model="showAllFields"
              dense
              size="sm"
              :label="$t('app.export_notice_all_fields')"
            />
          </div>
        </q-menu>
      </div>

      <div v-if="unknownFields.length" class="text-caption text-negative">
        {{
          $t("app.export_notice_unknown", { fields: unknownFields.join(", ") })
        }}
      </div>
      <div v-if="!compact" class="text-caption text-grey-7 q-mt-xs">
        {{
          $t("app.export_notice_rules", { example: "[ (Pl. {PlateNumber})]" })
        }}
      </div>
    </div>

    <!-- Same notice as plain text -->
    <div v-show="tab === 'raw'" class="q-pt-sm">
      <q-input
        :model-value="modelValue"
        type="textarea"
        outlined
        rows="12"
        spellcheck="false"
        class="raw-input"
        @update:model-value="(text) => $emit('update:modelValue', text ?? '')"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { t } from "@/i18n";
import {
  FIELD_IN_TEXT,
  FIELD_NAME,
  baseField,
  fieldType,
  isImageToken,
  noticeFields,
  qualifyFields,
  relationOf,
} from "@/services/export/noticeTemplate";

// Contenteditable editor: the notice is plain text in which each {Field} is
// shown as a chip that cannot be edited letter by letter.
const props = defineProps({
  modelValue: { type: String, required: true },
  fieldOptions: { type: Array, default: () => [] },
  // Fields filled in the current selection, listed first in the menu.
  suggestedFields: { type: Array, default: () => [] },
  // Type of the exported items. The saved text writes every field with its
  // type ({Artifact.Identifier}); the chips of this type show the field
  // only, the others "Context · Identifier".
  itemType: { type: String, default: "" },
  // One line, without tabs nor help: a column or a line of a record.
  compact: { type: Boolean, default: false },
  // Relations of the items: [{ value: "Includes.Artifact", label }].
  relationOptions: { type: Array, default: () => [] },
});
const emit = defineEmits(["update:modelValue"]);

const FIELD_SPLIT = new RegExp(`(\\{${FIELD_NAME}\\})`, "u");
const FIELD_ONLY = new RegExp(`^\\{(${FIELD_NAME})\\}$`, "u");

const editor = ref(null);
const fieldMenu = ref(null);
const tab = ref("text");
const fieldFilter = ref("");
const showAllFields = ref(false);
let savedRange = null;
let lastValue = null;

const labels = computed(() => ({
  ...Object.fromEntries(
    props.fieldOptions.map((option) => [
      option.value,
      option.label.replace(` (${option.value})`, ""),
    ]),
  ),
  image: t("app.export_notice_image_one"),
  images: t("app.export_notice_image_all"),
}));

function matchesFilter(option) {
  const needle = (fieldFilter.value ?? "").toLowerCase();
  return (
    option.label.toLowerCase().includes(needle) ||
    option.value.toLowerCase().includes(needle)
  );
}

// The images first: they are the same for every type. Then the children
// ({Context.Includes.Artifact}) when the type is known, then the fields.
const menuOptions = computed(() => {
  const suggested = new Set(props.suggestedFields);
  const imageOptions = ["image", "images"].map((value) => ({
    value,
    label: labels.value[value],
  }));
  const relationOptions = props.itemType
    ? props.relationOptions.map((option) => ({
        value: `${props.itemType}.${option.value}`,
        title: `↳ ${option.label}`,
        label: option.label,
      }))
    : [];
  const fieldOptions = props.fieldOptions.filter(
    (option) =>
      showAllFields.value ||
      suggested.size === 0 ||
      suggested.has(option.value),
  );
  return [...imageOptions, ...relationOptions, ...fieldOptions].filter(
    matchesFilter,
  );
});

function isKnownField(field) {
  return baseField(field) in labels.value;
}

const unknownFields = computed(() => {
  if (props.fieldOptions.length === 0) {
    return [];
  }
  return noticeFields(props.modelValue).filter(
    (field) => !relationOf(field) && !isKnownField(field),
  );
});

function relationChipLabel(relation) {
  const value = `${relation.relation}.${relation.childType}`;
  const option = props.relationOptions.find(
    (relationOption) => relationOption.value === value,
  );
  return `↳ ${option?.label ?? `${relation.childType} (${relation.relation})`}`;
}

function chipLabel(field) {
  const relation = relationOf(field);
  if (relation) {
    return relationChipLabel(relation);
  }
  const name = baseField(field);
  const type = fieldType(field);
  const label = labels.value[name] ?? name;
  return type && type !== props.itemType ? `${type} · ${label}` : label;
}

function chipModifier(field) {
  if (relationOf(field)) {
    return " field-chip--relation";
  }
  if (isImageToken(field)) {
    return " field-chip--image";
  }
  return isKnownField(field) || !props.fieldOptions.length
    ? ""
    : " field-chip--unknown";
}

function chip(field) {
  const span = document.createElement("span");
  span.className = `field-chip${chipModifier(field)}`;
  span.contentEditable = "false";
  span.dataset.field = field;
  span.textContent = chipLabel(field);
  span.title = `{${field}}`;
  return span;
}

// Line breaks are <br> elements in the editor.
function textNodes(part) {
  return part
    .split("\n")
    .flatMap((line, index) => [
      ...(index > 0 ? [document.createElement("br")] : []),
      ...(line ? [document.createTextNode(line)] : []),
    ]);
}

function noticeNodes(value) {
  return String(value ?? "")
    .split(FIELD_SPLIT)
    .filter(Boolean)
    .flatMap((part) => {
      const field = part.match(FIELD_ONLY);
      return field ? [chip(field[1])] : textNodes(part);
    });
}

// A line break at the very end is only drawn by the browser when something
// follows it: add a placeholder <br>, ignored by serialize().
function keepLastLineVisible() {
  editor.value.normalize(); // drops the empty text nodes left by insertNode()
  editor.value
    .querySelectorAll("br[data-placeholder]")
    .forEach((br) => br.remove());
  if (editor.value.lastChild?.nodeName === "BR") {
    const placeholder = document.createElement("br");
    placeholder.dataset.placeholder = "1";
    editor.value.appendChild(placeholder);
  }
}

// Fields typed without their type get it ({Identifier} →
// {Artifact.Identifier}).
function render(original) {
  if (!editor.value) {
    return;
  }
  const value = qualifyFields({ source: original, type: props.itemType });
  editor.value.replaceChildren(...noticeNodes(value));
  keepLastLineVisible();
  lastValue = value;
  savedRange = null;
  if (value !== original) {
    emit("update:modelValue", value);
  }
}

function serialize(node) {
  return [...node.childNodes]
    .map((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        // The browser types non-breaking spaces at the end of a line.
        return child.nodeValue.replace(/\u00a0/g, " ");
      }
      if (child.dataset?.field) {
        return `{${child.dataset.field}}`;
      }
      if (child.nodeName === "BR") {
        return child.dataset.placeholder ? "" : "\n";
      }
      return serialize(child);
    })
    .join("");
}

// Only redraw for changes made elsewhere (raw text tab, template switch):
// redrawing while typing would move the cursor.
watch(
  () => props.modelValue,
  (value) => {
    if (value !== lastValue) {
      render(value);
    }
  },
);
watch(labels, () => render(props.modelValue));
onMounted(() => render(props.modelValue));

function saveRange() {
  const selection = window.getSelection();
  if (
    selection.rangeCount > 0 &&
    editor.value.contains(selection.getRangeAt(0).startContainer)
  ) {
    savedRange = selection.getRangeAt(0).cloneRange();
  }
}

function onInput() {
  lastValue = serialize(editor.value);
  emit("update:modelValue", lastValue);
  saveRange();
}

function hasTypedField() {
  return [...editor.value.childNodes].some(
    (node) =>
      node.nodeType === Node.TEXT_NODE && FIELD_IN_TEXT.test(node.nodeValue),
  );
}

// Fields typed by hand as {Field} become chips when leaving the editor.
function onBlur() {
  if (hasTypedField()) {
    render(props.modelValue);
  }
}

function rangeAtPoint({ x, y }) {
  if (document.caretRangeFromPoint) {
    return document.caretRangeFromPoint(x, y);
  }
  const position = document.caretPositionFromPoint?.(x, y);
  if (!position) {
    return null;
  }
  const range = document.createRange();
  range.setStart(position.offsetNode, position.offset);
  return range;
}

// Right click: remember where it happened, the field goes there.
function onContextMenu(event) {
  const range = rangeAtPoint({ x: event.clientX, y: event.clientY });
  if (range && editor.value.contains(range.startContainer)) {
    savedRange = range;
  }
}

function openFieldMenu(event) {
  fieldMenu.value.show(event);
}

function onMenuShow() {
  fieldFilter.value = "";
}

// Where to insert: the saved cursor, or the end of the notice.
function currentRange() {
  if (savedRange) {
    return savedRange;
  }
  const range = document.createRange();
  range.selectNodeContents(editor.value);
  range.collapse(false);
  return range;
}

function select(range) {
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  savedRange = range.cloneRange();
}

// Inside a text node, so that the cursor goes to the new line after a line
// break.
function placeCursorAfter(node) {
  const range = document.createRange();
  if (node.nodeType === Node.TEXT_NODE) {
    range.setStart(node, node.length);
  } else {
    range.setStartAfter(node);
  }
  range.collapse(true);
  select(range);
}

// Back to where the user was writing once the field menu closes.
function restoreCursor() {
  editor.value.focus();
  if (savedRange) {
    select(savedRange);
  }
}

function insertNode(node) {
  const range = currentRange();
  range.deleteContents();
  range.insertNode(node);
  keepLastLineVisible();
  placeCursorAfter(node);
  onInput();
}

function onPaste(event) {
  const text = event.clipboardData
    .getData("text/plain")
    .replace(/\r\n?/g, "\n");
  insertNode(document.createTextNode(text));
}

// Enter: line break inside the notice (a new line in Word).
function insertLineBreak() {
  insertNode(document.createElement("br"));
}

function insertField(field) {
  editor.value.focus();
  insertNode(
    chip(
      props.itemType && !relationOf(field)
        ? `${props.itemType}.${field}`
        : field,
    ),
  );
}

function insertFirstMatch() {
  if (menuOptions.value.length > 0) {
    insertField(menuOptions.value[0].value);
    fieldMenu.value.hide();
  }
}

// Bold, italic or group around the selection (or the whole notice when
// nothing is selected).
function wrapSelection({ before, after }) {
  let range = currentRange();
  if (range.collapsed) {
    range = document.createRange();
    range.selectNodeContents(editor.value);
  }
  const end = range.cloneRange();
  end.collapse(false);
  const closing = document.createTextNode(after);
  end.insertNode(closing);
  const start = range.cloneRange();
  start.collapse(true);
  start.insertNode(document.createTextNode(before));
  placeCursorAfter(closing);
  onInput();
}
</script>

<style scoped>
/* Both boxes can be made taller with the handle in their bottom corner. */
.notice-input {
  min-height: 180px;
  max-height: 70vh;
  overflow-y: auto;
  resize: vertical;
  padding: 10px 12px;
  border: 1px solid rgba(0, 0, 0, 0.24);
  border-radius: 4px;
  line-height: 2;
  white-space: pre-wrap;
  outline: none;
  cursor: text;
}
.notice-editor--compact .notice-input {
  min-height: 38px;
  padding: 4px 8px;
  line-height: 1.8;
}
/* Compact: the buttons on the right of the text. */
.notice-editor--compact > div {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
}
.notice-editor--compact .notice-input-wrapper {
  flex: 1;
  min-width: 0;
}
.compact-toolbar {
  order: 2;
  flex-wrap: nowrap;
  margin-left: 2px;
}
.notice-editor--compact .text-caption {
  order: 3;
  width: 100%;
}
.notice-input:focus {
  border-color: var(--q-secondary);
  box-shadow: 0 0 0 1px var(--q-secondary);
}
.notice-input :deep(.field-chip) {
  display: inline-block;
  padding: 0 8px;
  margin: 0 1px;
  border-radius: 10px;
  background: rgba(38, 166, 154, 0.15);
  color: #00695c;
  font-size: 0.9em;
  line-height: 1.6;
  user-select: all;
}
.notice-input :deep(.field-chip--image) {
  background: rgba(25, 118, 210, 0.12);
  color: #1565c0;
}
.notice-input :deep(.field-chip--relation) {
  background: rgba(123, 31, 162, 0.12);
  color: #6a1b9a;
}
.notice-input :deep(.field-chip--unknown) {
  background: rgba(193, 0, 21, 0.12);
  color: var(--q-negative);
}
.field-menu {
  min-width: 300px;
}
.field-menu-list {
  max-height: 300px;
  overflow-y: auto;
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
