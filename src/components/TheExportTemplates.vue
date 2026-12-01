<template>
  <q-dialog
    :model-value="modelValue"
    @update:model-value="(value) => $emit('update:modelValue', value)"
  >
    <q-card class="export-templates">
      <q-card-section class="row items-center q-pb-none">
        <div class="text-h6">{{ $t("app.export_templates") }}</div>
        <q-space />
        <q-btn v-close-popup flat round dense icon="close" />
      </q-card-section>

      <q-card-section class="row q-col-gutter-md">
        <!-- Templates list -->
        <div class="col-12 col-md-2">
          <q-list bordered separator dense>
            <q-item
              v-for="template in templates"
              :key="template.id"
              clickable
              :active="template.id === currentId"
              active-class="bg-teal-1 text-weight-bold"
              @click="currentId = template.id"
            >
              <q-item-section>{{ template.name }}</q-item-section>
              <q-tooltip
                v-if="template.description"
                anchor="center right"
                self="center left"
                max-width="300px"
                >{{ template.description }}</q-tooltip
              >
              <q-item-section side class="text-caption">
                {{ layoutLabel(template.layout) }}
              </q-item-section>
            </q-item>
          </q-list>
          <div class="q-mt-sm q-gutter-xs">
            <q-btn
              size="sm"
              color="secondary"
              icon="add"
              :label="$t('app.export_new')"
              @click="addTemplate()"
            />
            <q-btn
              size="sm"
              color="secondary"
              icon="content_copy"
              :label="$t('app.export_duplicate')"
              :disable="!current"
              @click="addTemplate(current)"
            />
            <q-btn
              size="sm"
              color="negative"
              icon="delete"
              :label="$t('app.export_delete')"
              :disable="templates.length < 2"
              @click="deleteTemplate()"
            />
          </div>
          <div class="q-mt-sm q-gutter-xs">
            <q-btn
              size="sm"
              outline
              color="secondary"
              icon="upload"
              :label="$t('app.export_import')"
              @click="$refs.importInput.click()"
            />
            <q-btn
              size="sm"
              outline
              color="secondary"
              icon="download"
              :label="$t('app.export_export')"
              @click="downloadTemplates()"
            />
            <q-btn
              size="sm"
              flat
              color="grey-8"
              icon="restart_alt"
              :label="$t('app.export_reset')"
              @click="resetTemplates()"
            />
            <input
              ref="importInput"
              type="file"
              accept="application/json,.json"
              hidden
              @change="importTemplates"
            />
          </div>
        </div>

        <!-- Selected template and its preview, the boundary can be dragged -->
        <div
          v-if="current"
          ref="panes"
          class="col-12 col-md-10 export-panes"
          :style="{ '--form-width': `${formWidth}%` }"
        >
          <div class="export-form q-gutter-y-sm">
            <q-input
              v-model="current.name"
              dense
              outlined
              :label="$t('app.export_name')"
            />
            <q-input
              v-model="current.description"
              dense
              outlined
              autogrow
              type="textarea"
              :label="$t('app.export_description')"
            />

            <div>
              <q-separator class="q-mt-md" />
              <div class="text-subtitle2">{{ $t("app.export_layout") }}</div>
              <q-option-group
                v-model="current.layout"
                inline
                dense
                :options="layoutOptions"
              />
            </div>

            <q-input
              v-model="current.title"
              dense
              outlined
              :label="$t('app.export_title')"
              :hint="$t('app.export_variables', { variables: titleVariables })"
            />
            <!-- Content: the same three choices for every layout -->
            <q-separator class="q-mt-md" />
            <div class="text-subtitle2">{{ $t("app.export_content") }}</div>
            <!-- Title of each record: right click for the fields -->
            <div v-if="current.layout === 'record'">
              <div class="text-caption text-grey-8">
                {{ $t("app.export_item_title") }}
              </div>
              <ExportNoticeEditor
                v-model="current.itemTitle"
                compact
                :field-options="fieldOptions"
                :suggested-fields="selectionFields"
                :item-type="itemType"
              />
              <div class="text-caption text-grey-7">
                {{ $t("app.export_item_title_hint", { example: itemExample }) }}
              </div>
            </div>
            <div>
              <div class="text-caption text-grey-8">
                {{ $t("app.export_fields") }}
              </div>
              <q-option-group
                v-model="current.fieldsMode"
                dense
                :options="fieldsModeOptions"
              />
            </div>

            <template v-if="current.fieldsMode === 'custom'">
              <ExportNoticeEditor
                v-if="isNotice"
                v-model="noticeParagraphs"
                :field-options="fieldOptions"
                :suggested-fields="selectionFields"
                :item-type="itemType"
                :relation-options="relationChoices"
              />
              <template v-if="isNotice">
                <div class="text-caption text-grey-8 q-mt-sm">
                  {{ $t("app.export_children") }}
                </div>
                <TheExportTemplatesChildrenEditor
                  v-model="noticeChildren"
                  :item-type="itemType"
                  :relation-options="relationChoices"
                  :template-names="templateNames"
                />
              </template>
              <TheExportTemplatesFieldsEditor
                v-else
                v-model="current.fields"
                :layout="current.layout"
                :field-options="fieldOptions"
                :suggested-fields="selectionFields"
                :item-type="itemType"
                :relation-options="relationChoices"
                :template-names="templateNames"
              />
            </template>
            <div v-else class="row items-center q-gutter-sm">
              <div class="col text-caption text-grey-7">
                {{ $t("app.export_content_customize_tip") }}
              </div>
              <q-btn
                size="sm"
                outline
                color="secondary"
                icon="edit"
                :label="$t('app.export_content_customize')"
                @click="customize"
              />
            </div>

            <!-- Order of the items in each type -->
            <div class="row q-col-gutter-sm items-center">
              <q-select
                v-model="current.sortBy"
                class="col-6"
                dense
                outlined
                emit-value
                map-options
                use-input
                input-debounce="0"
                :options="filteredFieldOptions"
                :label="$t('app.export_sort_by')"
                @filter="filterFields"
              />
              <q-toggle
                v-if="!isNotice && !isGallery"
                v-model="current.skipEmpty"
                class="col-6"
                dense
                :label="
                  $t(
                    current.layout === 'table'
                      ? 'app.export_skip_empty_columns'
                      : 'app.export_skip_empty',
                  )
                "
              />
            </div>

            <!-- Images: added to the content in the visible / filled modes,
               inserted as {image} / {images} in the custom one -->
            <template v-if="current">
              <q-separator class="q-mt-md" />
              <div class="text-subtitle2">
                {{ $t("app.export_images_format") }}
              </div>
              <div v-if="isGallery" class="text-caption text-grey-8">
                {{ $t("app.export_images_gallery_tip") }}
              </div>
              <div
                v-else-if="current.fieldsMode === 'custom'"
                class="text-caption text-grey-8"
              >
                {{
                  $t("app.export_images", {
                    image: "{image}",
                    images: "{images}",
                  })
                }}
              </div>
              <div
                v-if="!isGallery && current.fieldsMode !== 'custom'"
                class="row q-col-gutter-sm"
              >
                <q-select
                  v-model="current.images.include"
                  class="col-6"
                  dense
                  outlined
                  emit-value
                  map-options
                  :options="imageIncludeOptions"
                  :label="$t('app.export_images_include')"
                />
                <q-select
                  v-model="current.images.position"
                  class="col-6"
                  dense
                  outlined
                  emit-value
                  map-options
                  :disable="current.images.include === 'none'"
                  :options="imagePositionOptions"
                  :label="$t(`app.export_images_position_${current.layout}`)"
                />
              </div>
              <div
                v-else-if="!isGallery && !usesImages"
                class="text-caption text-grey-7"
              >
                {{ $t("app.export_images_custom_tip") }}
              </div>
              <div class="row q-col-gutter-sm">
                <q-input
                  v-if="isGallery"
                  v-model.number="current.images.perRow"
                  class="col-6 col-sm-4"
                  dense
                  outlined
                  type="number"
                  min="1"
                  max="8"
                  :label="$t('app.export_images_per_row')"
                />
                <q-select
                  v-else
                  v-model="current.images.width"
                  class="col-6 col-sm-4"
                  dense
                  outlined
                  emit-value
                  map-options
                  :options="imageWidthOptions"
                  :label="$t('app.export_images_width')"
                />
                <q-input
                  v-model.number="current.images.maxHeight"
                  class="col-6 col-sm-4"
                  dense
                  outlined
                  type="number"
                  min="0"
                  :disable="!isGallery && current.images.width === 'original'"
                  :label="$t('app.export_images_max_height')"
                />
                <q-input
                  v-model.number="current.images.maxRank"
                  class="col-6 col-sm-4"
                  dense
                  outlined
                  type="number"
                  min="0"
                  :label="$t('app.export_images_max_rank')"
                >
                  <q-tooltip>{{
                    $t("app.export_images_max_rank_tip")
                  }}</q-tooltip>
                </q-input>
                <q-input
                  v-if="!isGallery"
                  v-model="current.images.caption"
                  class="col-12 col-sm-8"
                  dense
                  outlined
                  :label="$t('app.export_images_caption')"
                  :hint="
                    $t('app.export_images_caption_hint', {
                      example: '*{Image.Title}*',
                      parent: `{${itemType || 'Artifact'}.Title} – {${itemType || 'Artifact'}.Identifier}`,
                    })
                  "
                />
                <q-select
                  v-model="current.images.quality"
                  class="col-6 col-sm-4"
                  dense
                  outlined
                  emit-value
                  map-options
                  :options="imageQualityOptions"
                  :label="$t('app.export_images_quality')"
                />
              </div>
            </template>

            <q-separator class="q-mt-md" />
            <div class="text-subtitle2">{{ $t("app.export_word_format") }}</div>
            <div class="row q-col-gutter-sm">
              <q-select
                v-model="current.docx.orientation"
                class="col-6 col-sm-4"
                dense
                outlined
                emit-value
                map-options
                :options="orientationOptions"
                :label="$t('app.export_orientation')"
              />
              <q-select
                v-model="current.docx.font"
                class="col-6 col-sm-4"
                dense
                outlined
                :options="fonts"
                :label="$t('app.export_font')"
              />
              <q-input
                v-model.number="current.docx.fontSize"
                class="col-6 col-sm-4"
                dense
                outlined
                type="number"
                min="6"
                max="24"
                :label="$t('app.export_font_size')"
              />
              <q-select
                v-model="current.docx.pageBreak"
                class="col-6 col-sm-4"
                dense
                outlined
                emit-value
                map-options
                :options="pageBreakOptions"
                :label="$t('app.export_page_break')"
              />
              <q-input
                v-model="current.docx.accentColor"
                class="col-6 col-sm-4"
                dense
                outlined
                :label="$t('app.export_accent_color')"
              >
                <template #prepend>
                  <div
                    class="color-swatch"
                    :style="{ background: current.docx.accentColor }"
                  />
                </template>
                <template #append>
                  <q-icon name="colorize" class="cursor-pointer">
                    <q-popup-proxy>
                      <q-color
                        v-model="current.docx.accentColor"
                        no-header-tabs
                      />
                    </q-popup-proxy>
                  </q-icon>
                </template>
              </q-input>
            </div>
          </div>

          <div
            class="export-resizer"
            role="separator"
            aria-orientation="vertical"
            :title="$t('app.export_preview_resize')"
            @pointerdown.prevent="startResize"
            @dblclick="setFormWidth(DEFAULT_FORM_WIDTH)"
          />

          <!-- Live preview, for every layout -->
          <div class="export-preview">
            <TheExportTemplatesNoticePreview
              v-if="isNotice && noticeChildren.length === 0"
              :notice="noticeText"
              :title="previewTitle"
              :items="previewItems"
              :context="contextWithTemplates"
              :font="current.docx.font"
              :accent-color="current.docx.accentColor"
              :image-options="current.images"
            />
            <TheExportTemplatesTablePreview
              v-else
              :template="current"
              :items="previewItems"
              :context="contextWithTemplates"
              :font="current.docx.font"
              :accent-color="current.docx.accentColor"
            />
          </div>
        </div>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script>
import { Notify } from "quasar";
import TheExportTemplatesChildrenEditor from "@/components/TheExportTemplatesChildrenEditor.vue";
import TheExportTemplatesFieldsEditor from "@/components/TheExportTemplatesFieldsEditor.vue";
import ExportNoticeEditor from "@/components/ExportNoticeEditor.vue";
import TheExportTemplatesNoticePreview from "@/components/TheExportTemplatesNoticePreview.vue";
import TheExportTemplatesTablePreview from "@/components/TheExportTemplatesTablePreview.vue";
import {
  DEFAULT_TEMPLATES,
  loadTemplates,
  newTemplateId,
  normalizeTemplate,
  parseTemplatesFile,
  saveTemplates,
} from "@/services/export/exportTemplates";
import {
  contentColumns,
  documentTitle,
  noticeSource,
} from "@/services/export/exportModel";
import { relationOptions } from "@/services/export/exportRelations";
import { clamp } from "@/services/helpers/numberHelper";
import {
  isImageToken,
  parseNotice,
  qualifyFields,
} from "@/services/export/noticeTemplate";

// Share of the width taken by the form, the rest goes to the preview.
const DEFAULT_FORM_WIDTH = 55;
const FORM_WIDTH_KEY = "idig.exportTemplates.formWidth";

function savedFormWidth() {
  try {
    const width = Number(localStorage.getItem(FORM_WIDTH_KEY));
    return width >= 30 && width <= 80 ? width : DEFAULT_FORM_WIDTH;
  } catch {
    return DEFAULT_FORM_WIDTH;
  }
}

export default {
  name: "TheExportTemplates",
  components: {
    TheExportTemplatesChildrenEditor,
    TheExportTemplatesFieldsEditor,
    ExportNoticeEditor,
    TheExportTemplatesNoticePreview,
    TheExportTemplatesTablePreview,
  },
  props: {
    modelValue: { type: Boolean, default: false },
    selectedId: { type: String, default: null },
    fieldOptions: { type: Array, default: () => [] },
    // Items and labels used by the live preview of the "Notice" layout.
    previewItems: { type: Array, default: () => [] },
    previewContext: { type: Object, default: () => ({}) },
    // Type selected in the table: the fields of the templates are written
    // with it ({Artifact.Identifier}).
    itemType: { type: String, default: "" },
  },
  emits: ["update:modelValue", "saved"],

  data() {
    return {
      templates: [],
      currentId: null,
      fieldFilter: "",
      fonts: [
        "Calibri",
        "Arial",
        "Helvetica",
        "Times New Roman",
        "Georgia",
        "Garamond",
        "Cambria",
      ],
      formWidth: savedFormWidth(),
      titleVariables: "{project}, {trenches}, {date}, {count}",
      itemExample: "{Identifier} – {Title}",
    };
  },

  computed: {
    current() {
      return this.templates.find((t) => t.id === this.currentId) ?? null;
    },
    isNotice() {
      return this.current?.layout === "notice";
    },
    isGallery() {
      return this.current?.layout === "gallery";
    },
    // Columns of the "visible" and "filled" modes, for the preview and the
    // customize button.
    modeColumns() {
      return this.current
        ? contentColumns({
            template: this.current,
            items: this.previewItems,
            context: this.previewContext,
          })
        : [];
    },
    // Text of the notice: written by hand, or made from the fields.
    noticeText() {
      return this.current
        ? qualifyFields({
            source: noticeSource({
              template: this.current,
              columns: this.modeColumns,
            }),
            type: this.itemType,
          })
        : "";
    },
    // Custom notice: its paragraphs (the entries of `fields`) edited as one
    // text, one paragraph per line.
    noticeParagraphs: {
      get() {
        return noticeSource({ template: this.current, columns: [] });
      },
      set(text) {
        // Short form: the text alone (a text without braces stays an
        // object, a bare word would be a field name).
        this.current.fields = [
          text.includes("{") ? text : { text },
          ...this.noticeChildren,
        ];
      },
    },
    // Children written after the notice with another template.
    noticeChildren: {
      get() {
        return (this.current?.fields ?? []).filter(
          (entry) => typeof entry === "object" && entry?.useTemplate,
        );
      },
      set(children) {
        this.current.fields = [
          ...this.current.fields.filter(
            (entry) => !(typeof entry === "object" && entry?.useTemplate),
          ),
          ...children,
        ];
      },
    },
    // Relations of the selected items: "Includes.Artifact"...
    relationChoices() {
      return relationOptions({
        items: this.previewItems,
        context: this.previewContext,
      }).map((option) => {
        const typeLabel =
          this.previewContext.typePluralLabels?.[option.type] ||
          this.previewContext.typeLabels?.[option.type] ||
          option.type;
        return {
          value: option.value,
          typeLabel,
          label: `${typeLabel} (${this.$t(
            `app.export_relation_${option.relation}`,
          )})`,
        };
      });
    },
    templateNames() {
      return this.templates
        .map((template) => template.name)
        .filter((name) => name && name !== this.current?.name);
    },
    // The templates are needed to write the children.
    contextWithTemplates() {
      return { ...this.previewContext, templates: this.templates };
    },
    // Whether {image} / {images} appear in the content.
    usesImages() {
      if (!this.current || this.current.fieldsMode !== "custom") {
        return false;
      }
      const texts = this.current.fields.map((entry) =>
        typeof entry === "string" ? "" : (entry?.text ?? ""),
      );
      const walk = (nodes) =>
        nodes.some(
          (node) =>
            (node.type === "field" && isImageToken(node.field)) ||
            (node.type === "group" && walk(node.children)),
        );
      return texts.some((text) => walk(parseNotice(text)));
    },
    previewTitle() {
      return this.current
        ? documentTitle({
            template: this.current,
            count: this.previewItems.length,
            context: this.previewContext,
          })
        : "";
    },
    // Fields filled in at least one item of the selection: the ones the
    // field menu proposes first.
    selectionFields() {
      const fields = new Set();
      this.previewItems.forEach((item) =>
        Object.entries(item).forEach(([field, value]) => {
          if (value !== "" && value !== null && value !== undefined) {
            fields.add(field);
          }
        }),
      );
      return [...fields];
    },
    filteredFieldOptions() {
      const needle = this.fieldFilter.toLowerCase();
      return this.fieldOptions.filter((option) =>
        option.label.toLowerCase().includes(needle),
      );
    },
    layoutOptions() {
      return [
        { label: this.$t("app.export_layout_record"), value: "record" },
        { label: this.$t("app.export_layout_table"), value: "table" },
        { label: this.$t("app.export_layout_notice"), value: "notice" },
        { label: this.$t("app.export_layout_gallery"), value: "gallery" },
      ];
    },
    fieldsModeOptions() {
      return [
        { label: this.$t("app.export_fields_table"), value: "visible" },
        { label: this.$t("app.export_fields_all"), value: "filled" },
        { label: this.$t("app.export_fields_custom"), value: "custom" },
      ];
    },
    orientationOptions() {
      return [
        { label: this.$t("app.export_portrait"), value: "portrait" },
        { label: this.$t("app.export_landscape"), value: "landscape" },
      ];
    },
    imageWidthOptions() {
      return ["full", "half", "third", "original"].map((value) => ({
        value,
        label: this.$t(`app.export_images_width_${value}`),
      }));
    },
    imageIncludeOptions() {
      return ["none", "image", "images"].map((value) => ({
        value,
        label: this.$t(`app.export_images_include_${value}`),
      }));
    },
    imagePositionOptions() {
      return ["start", "end"].map((value) => ({
        value,
        label: this.$t(`app.export_images_position_${value}`),
      }));
    },
    imageQualityOptions() {
      return ["screen", "print"].map((value) => ({
        value,
        label: this.$t(`app.export_images_quality_${value}`),
      }));
    },
    pageBreakOptions() {
      return [
        { label: this.$t("app.export_page_break_none"), value: "none" },
        { label: this.$t("app.export_page_break_group"), value: "group" },
        { label: this.$t("app.export_page_break_item"), value: "item" },
      ];
    },
  },

  watch: {
    modelValue: {
      handler(isOpen) {
        if (isOpen) {
          this.templates = loadTemplates();
          this.currentId =
            this.templates.find((t) => t.id === this.selectedId)?.id ??
            this.templates[0]?.id;
        }
      },
      immediate: true,
    },
    // Every change is saved right away: there is no "save" button to forget.
    templates: {
      handler(templates) {
        if (this.modelValue && templates.length > 0) {
          saveTemplates(templates);
          this.$emit("saved", { templates, currentId: this.currentId });
        }
      },
      deep: true,
    },
    currentId(id) {
      this.$emit("saved", { templates: this.templates, currentId: id });
    },
  },

  created() {
    this.DEFAULT_FORM_WIDTH = DEFAULT_FORM_WIDTH;
  },

  beforeUnmount() {
    this.stopResize?.();
  },

  methods: {
    setFormWidth(width) {
      this.formWidth = clamp({ value: Math.round(width), min: 30, max: 80 });
      try {
        localStorage.setItem(FORM_WIDTH_KEY, String(this.formWidth));
      } catch {
        // Not saved, the width is kept until the window closes.
      }
    },
    // Drags the boundary between the form and the preview.
    startResize(event) {
      const panes = this.$refs.panes;
      if (!panes) {
        return;
      }
      const box = panes.getBoundingClientRect();
      const move = (moveEvent) =>
        this.setFormWidth(((moveEvent.clientX - box.left) / box.width) * 100);
      const stop = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", stop);
        document.body.style.userSelect = "";
        this.stopResize = null;
      };
      document.body.style.userSelect = "none";
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", stop);
      this.stopResize = stop;
      move(event);
    },
    layoutLabel(layout) {
      return this.$t(`app.export_layout_short_${layout}`);
    },
    // From the "visible" or "filled" fields to a custom content that can be
    // changed: a notice text, or one line / column per field.
    customize() {
      const qualify = (field) =>
        this.itemType && !field.includes(".")
          ? `${this.itemType}.${field}`
          : field;
      if (this.isNotice) {
        this.current.fields = [{ label: "", text: this.noticeText }];
      } else {
        // The images column is a text already ({image}).
        this.current.fields = this.modeColumns.map((column) => ({
          label: column.text !== undefined ? column.label : "",
          text: qualifyFields({
            source: column.text ?? `{${qualify(column.field)}}`,
            type: this.itemType,
          }),
        }));
      }
      this.current.fieldsMode = "custom";
    },
    filterFields(value, update) {
      update(() => {
        this.fieldFilter = value;
      });
    },
    addTemplate(source) {
      const template = normalizeTemplate({
        ...(source
          ? JSON.parse(JSON.stringify(source))
          : DEFAULT_TEMPLATES.find((t) => t.layout === "table")),
        id: newTemplateId(),
        name: source
          ? `${source.name} (${this.$t("app.export_copy")})`
          : this.$t("app.export_new"),
      });
      this.templates.push(template);
      this.currentId = template.id;
    },
    deleteTemplate() {
      const index = this.templates.findIndex((t) => t.id === this.currentId);
      this.templates.splice(index, 1);
      this.currentId = this.templates[Math.max(0, index - 1)]?.id;
    },
    resetTemplates() {
      this.templates = DEFAULT_TEMPLATES.map(normalizeTemplate);
      this.currentId = this.templates[0].id;
    },
    downloadTemplates() {
      const blob = new Blob([JSON.stringify(this.templates, null, 2)], {
        type: "application/json",
      });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "idig-export-templates.json";
      link.click();
      URL.revokeObjectURL(link.href);
    },
    async importTemplates(event) {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) {
        return;
      }
      try {
        const imported = parseTemplatesFile(await file.text());
        this.templates.push(...imported);
        this.currentId = imported[0].id;
      } catch (error) {
        console.error("Export templates import failed:", error);
        Notify.create({
          type: "negative",
          message: this.$t("app.export_import_failed"),
        });
      }
    },
  },
};
</script>

<style scoped>
.export-templates {
  width: 1700px;
  max-width: 98vw;
}
.export-panes {
  display: flex;
  align-items: flex-start;
}
.export-form {
  flex: 0 0 var(--form-width);
  min-width: 0;
}
.export-preview {
  flex: 1 1 0;
  min-width: 0;
}
.export-resizer {
  flex: none;
  align-self: stretch;
  width: 12px;
  margin: 0 4px;
  cursor: col-resize;
  background: linear-gradient(rgba(0, 0, 0, 0.12), rgba(0, 0, 0, 0.12)) center /
    2px 100% no-repeat;
  touch-action: none;
}
.export-resizer:hover {
  background-image: linear-gradient(var(--q-secondary), var(--q-secondary));
  background-size: 4px 100%;
}
@media (max-width: 1023px) {
  .export-panes {
    flex-direction: column;
    align-items: stretch;
  }
  .export-form {
    flex-basis: auto;
  }
  .export-resizer {
    display: none;
  }
}
.color-swatch {
  width: 18px;
  height: 18px;
  border-radius: 3px;
  border: 1px solid rgba(0, 0, 0, 0.2);
}
</style>
