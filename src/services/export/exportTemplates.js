import { migrateNotice } from "@/services/export/noticeTemplate";
import { DEFAULT_IMAGE_OPTIONS } from "@/services/export/noticeImages";

const STORAGE_KEY = "exportTemplates";

const DEFAULT_DOCX_OPTIONS = {
  orientation: "portrait", // portrait | landscape
  font: "Calibri",
  fontSize: 10, // pt
  accentColor: "#26A69A",
  pageBreak: "none", // none | group | item
};

const BASE_TEMPLATE = {
  name: "",
  description: "",
  layout: "table", // record | table | notice | gallery
  title: "{project} – {trenches}",
  itemTitle: "{Identifier} – {Title}", // record only
  fieldsMode: "visible", // visible | filled | custom
  // Custom content: { label, text, useTemplate } where text is written like a
  // notice. The label is not used by the notice layout.
  fields: [],
  images: DEFAULT_IMAGE_OPTIONS,
  sortBy: "Identifier",
  skipEmpty: true,
  docx: DEFAULT_DOCX_OPTIONS,
};

const DEFAULT_TEMPLATES = [
  {
    ...BASE_TEMPLATE,
    id: "catalogue",
    name: "Record",
    layout: "record",
    fieldsMode: "filled",
  },
  {
    ...BASE_TEMPLATE,
    id: "listing",
    name: "Table",
    layout: "table",
    docx: { ...DEFAULT_DOCX_OPTIONS, orientation: "landscape" },
  },
  {
    ...BASE_TEMPLATE,
    id: "gallery",
    name: "Gallery",
    layout: "gallery",
    fieldsMode: "custom",
    fields: ["**{Identifier}**", "{Title}"],
    images: { ...DEFAULT_IMAGE_OPTIONS, maxHeight: 5 },
  },
];

// Names used by the first versions.
const OLD_LAYOUTS = { catalogue: "record", listing: "table" };
const OLD_FIELDS_MODES = { table: "visible", all: "filled" };
const LAYOUTS = ["record", "table", "notice", "gallery"];
const FIELDS_MODES = ["visible", "filled", "custom"];

// The text of a notice was first saved in `notice`, then in `noticeText`; a
// notice saved before the fields modes existed is a custom text.
function migratedFields({ template, layout, fieldsMode }) {
  const fields = Array.isArray(template.fields) ? template.fields : [];
  const oldText = template.noticeText ?? template.notice;
  if (layout !== "notice" || oldText === undefined) {
    return { fields, fieldsMode };
  }
  const mode = template.noticeText === undefined ? "custom" : fieldsMode;
  if (mode === "custom" || fields.length === 0) {
    return {
      fields: [{ label: "", text: migrateNotice(oldText) }],
      fieldsMode: mode,
    };
  }
  return { fields, fieldsMode: mode };
}

function withoutOldNoticeKeys(template) {
  const rest = { ...template };
  delete rest.notice;
  delete rest.noticeText;
  return rest;
}

// Templates saved by an older version keep working: missing keys get their
// default and old names are converted.
function normalizeTemplate(template) {
  const rest = withoutOldNoticeKeys(template);
  const layout = OLD_LAYOUTS[rest.layout] ?? rest.layout;
  const { fields, fieldsMode } = migratedFields({
    template,
    layout,
    fieldsMode: OLD_FIELDS_MODES[rest.fieldsMode] ?? rest.fieldsMode,
  });
  return {
    ...BASE_TEMPLATE,
    ...rest,
    id: template.id || newTemplateId(),
    layout: LAYOUTS.includes(layout) ? layout : BASE_TEMPLATE.layout,
    fieldsMode: FIELDS_MODES.includes(fieldsMode)
      ? fieldsMode
      : BASE_TEMPLATE.fieldsMode,
    fields,
    images: { ...DEFAULT_IMAGE_OPTIONS, ...rest.images },
    docx: { ...DEFAULT_DOCX_OPTIONS, ...rest.docx },
  };
}

function newTemplateId() {
  return `template-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function loadTemplates() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(stored) && stored.length > 0) {
      return stored.map(normalizeTemplate);
    }
  } catch {
    // Corrupted value: fall back to the defaults below.
  }
  return DEFAULT_TEMPLATES.map(normalizeTemplate);
}

function saveTemplates(templates) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(templates));
}

function isTemplate(value) {
  return value && typeof value === "object" && value.layout;
}

// Imported templates get new ids, so that importing never overwrites one.
function parseTemplatesFile(text) {
  const parsed = JSON.parse(text);
  const list = Array.isArray(parsed) ? parsed : [parsed];
  if (!list.every(isTemplate)) {
    throw new Error("Invalid export templates file");
  }
  return list.map((template) =>
    normalizeTemplate({ ...template, id: newTemplateId() }),
  );
}

export {
  DEFAULT_DOCX_OPTIONS,
  DEFAULT_TEMPLATES,
  loadTemplates,
  newTemplateId,
  normalizeTemplate,
  parseTemplatesFile,
  saveTemplates,
};
