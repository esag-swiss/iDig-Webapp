import dayjs from "dayjs";
import { fieldsSchema } from "@/assets/nativeFields";
import {
  FIELD_IN_TEXT,
  baseField,
  escapeFormatting,
  fieldType,
  generateNotice,
  isImageToken,
  noticeFields,
  relationOf,
  renderNotice,
  runsToText,
} from "@/services/export/noticeTemplate";
import { relatedItems } from "@/services/export/exportRelations";
import { imagesResolver } from "@/services/export/noticeImages";
import { normalizeTemplate } from "@/services/export/exportTemplates";

// Trench is the webapp's synthetic copy of the sector, already in Source.
const TECHNICAL_FIELDS = new Set([
  "Trench",
  "IdentifierUUID",
  "RelationAttachments",
  "RelationURLs",
  "iDigFieldsRules",
  "DateTimeZone",
  "RightsTrashed",
  "RightsDeleted",
]);
const TECHNICAL_PREFIXES = ["Coverage", "Spatial", "Format"];
const LEADING_SEPARATORS = /^[\s–—:|,-]+/;
const TRAILING_SEPARATORS = /[\s–—:|,-]+$/;
// Templates calling one another stop at this depth.
const MAX_DEPTH = 6;
const NO_NESTING = { names: [], parents: [] };

function isTechnicalField(field) {
  return (
    TECHNICAL_FIELDS.has(field) ||
    TECHNICAL_PREFIXES.some((prefix) => field.startsWith(prefix))
  );
}

function isEmpty(value) {
  return value === undefined || value === null || value === "";
}

function compareValues(a, b) {
  return String(a ?? "").localeCompare(String(b ?? ""), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

function trimSeparators(text) {
  return text.replace(LEADING_SEPARATORS, "").replace(TRAILING_SEPARATORS, "");
}

function plainRun(text) {
  return { text, bold: false, italic: false };
}

function fieldLabel({ field, context }) {
  if (isImageToken(field)) {
    return context.imagesLabel ?? "Images";
  }
  const relation = relationOf(field);
  if (relation) {
    return (
      context.typePluralLabels?.[relation.childType] ||
      context.typeLabels?.[relation.childType] ||
      relation.childType
    );
  }
  const name = baseField(field);
  return (
    context.fieldLabels?.[name] ||
    fieldsSchema[name]?.labels?.[context.lang] ||
    name
  );
}

// `chain` is the item then its parents, when it is exported as a child. An
// unknown type falls back to the item, so that a template still works for an
// export of all types.
function resolveField({ field, chain, context }) {
  const type = fieldType(field);
  const isOwnFieldWithDot =
    field in chain[0] && !chain.some((item) => item.Type === type);
  if (isOwnFieldWithDot) {
    return formatValue({ field, item: chain[0], context });
  }
  const target =
    (type ? chain.find((item) => item.Type === type) : null) ?? chain[0];
  const relation = relationOf(field);
  if (relation) {
    return relatedItems({
      item: target,
      relation: relation.relation,
      type: relation.childType,
      context,
    })
      .map((item) => item.Identifier ?? "")
      .filter(Boolean)
      .join(", ");
  }
  return formatValue({ field: baseField(field), item: target, context });
}

function typeLabel({ item, context }) {
  return (
    context.typeLabels?.[item.Subtype] ||
    context.typeLabels?.[item.Type] ||
    item.Type ||
    ""
  );
}

function linkedItemsText({ value, context }) {
  return String(value)
    .split("\n")
    .filter(Boolean)
    .map((uuid) => {
      const linked = context.itemsByUuid?.get(uuid);
      return linked
        ? `${typeLabel({ item: linked, context })} ${linked.Identifier ?? ""}`.trim()
        : uuid;
    })
    .join(", ");
}

function formatValue({ field, item, context }) {
  const value = item[field];
  if (isEmpty(value)) {
    return "";
  }
  if (field === "Type" || field === "Subtype") {
    return context.typeLabels?.[value] ?? String(value);
  }
  const type = fieldsSchema[field]?.type;
  if (type === "boolean") {
    return String(value) === "1" ? "✓" : "";
  }
  if (type === "DateUTC") {
    const date = dayjs(value);
    return date.isValid() ? date.format("DD/MM/YYYY") : String(value);
  }
  if (type === "link") {
    return linkedItemsText({ value, context });
  }
  return String(value);
}

function fillPattern({ pattern, resolve }) {
  const filled = String(pattern ?? "").replace(
    new RegExp(FIELD_IN_TEXT.source, "gu"),
    (match, token) => resolve(token) ?? "",
  );
  return trimSeparators(filled);
}

// A text made of one field only is exported as that field: a real value in
// Excel.
function singleField(text) {
  const match = String(text ?? "")
    .trim()
    .match(new RegExp(`^${FIELD_IN_TEXT.source}$`, "u"));
  return match ? match[1] : null;
}

function filledFields({ items, context }) {
  const filled = new Set();
  items.forEach((item) =>
    Object.keys(item)
      .filter((field) => !isTechnicalField(field))
      .filter((field) => formatValue({ field, item, context }) !== "")
      .forEach((field) => filled.add(field)),
  );
  return filled;
}

function modeFields({ template, items, context }) {
  if (template.fieldsMode === "visible") {
    return context.tableFields ?? [];
  }
  const filled = filledFields({ items, context });
  const known = Object.keys(fieldsSchema).filter((field) => filled.has(field));
  const others = [...filled]
    .filter((field) => !(field in fieldsSchema))
    .sort(compareValues);
  return [...known, ...others];
}

function customColumn({ entry, context }) {
  if (entry.useTemplate) {
    return {
      text: entry.text,
      label:
        entry.label ||
        fieldLabel({ field: relationToken(entry.text), context }),
      useTemplate: entry.useTemplate,
    };
  }
  const field = singleField(entry.text);
  if (field) {
    return { field, label: entry.label || fieldLabel({ field, context }) };
  }
  const firstField = String(entry.text).match(FIELD_IN_TEXT)?.[1];
  return {
    text: entry.text,
    label:
      entry.label ||
      (firstField ? fieldLabel({ field: firstField, context }) : ""),
  };
}

function fieldColumns({ fields, context }) {
  return fields.map((field) => ({
    field,
    label: fieldLabel({ field, context }),
  }));
}

function includesImages(template) {
  const include = template.images?.include;
  return (
    template.layout !== "gallery" &&
    (include === "image" || include === "images")
  );
}

function contentColumns({ template, items, context }) {
  if (template.fieldsMode === "custom" && template.layout !== "notice") {
    return contentEntries(template).map((entry) =>
      customColumn({ entry, context }),
    );
  }
  if (template.layout === "notice" && template.fieldsMode === "custom") {
    const fields = noticeFields(noticeSource({ template, columns: [] }));
    return fieldColumns({ fields, context });
  }
  const columns = fieldColumns({
    fields: modeFields({ template, items, context }),
    context,
  });
  if (!includesImages(template)) {
    return columns;
  }
  const images = {
    text: `{${template.images.include}}`,
    label: context.imagesLabel ?? "Images",
  };
  return template.images.position === "start"
    ? [images, ...columns]
    : [...columns, images];
}

// Short forms: "{Artifact.Title} cm" is a text, "Title" a field name.
function contentEntries(template) {
  return (template.fields ?? []).map((entry) => {
    if (typeof entry === "string") {
      return {
        label: "",
        text: entry.includes("{") ? entry : `{${entry}}`,
        useTemplate: null,
      };
    }
    return {
      label: String(entry?.label ?? ""),
      text: String(entry?.text ?? ""),
      useTemplate: entry?.useTemplate || null,
    };
  });
}

function relationToken(text) {
  const pattern = new RegExp(FIELD_IN_TEXT.source, "gu");
  const match = [...String(text).matchAll(pattern)].find((found) =>
    relationOf(found[1]),
  );
  return match?.[1] ?? "";
}

function noticeSource({ template, columns }) {
  if (template.fieldsMode === "custom") {
    return contentEntries(template)
      .filter((entry) => !entry.useTemplate)
      .map((entry) => entry.text)
      .join("\n");
  }
  const fields = columns.filter((column) => column.field);
  const images = columns.find((column) => column.text !== undefined);
  const text = generateNotice(fields);
  if (!images) {
    return text;
  }
  return columns[0] === images ? images.text + text : text + images.text;
}

function childHeading(item) {
  return (
    item.heading || (item.caption ? cellText(item.caption).split("\n")[0] : "")
  );
}

function cellText(runs) {
  return runs
    .map((run) => {
      if (run.images) {
        return run.images.map((image) => image.name).join(", ");
      }
      if (run.children) {
        return run.children.groups
          .flatMap((group) => group.items.map(childHeading))
          .join("; ");
      }
      return run.paragraph ? "\n" : run.text;
    })
    .join("");
}

function findChildTemplate({ entry, scope }) {
  const names = [...scope.nesting.names, scope.template.name];
  const childTemplate = (scope.context.templates ?? []).find(
    (template) => template.name === entry.useTemplate,
  );
  const callsItself =
    !childTemplate ||
    names.includes(childTemplate.name) ||
    names.length >= MAX_DEPTH;
  return callsItself ? null : { childTemplate, names };
}

// Returns null when the template is missing or would call itself (the entry
// is then a plain text), [] when there are no children.
function childrenRuns({ entry, scope, intro = false }) {
  const { item, context, nesting, render } = scope;
  const token = relationToken(entry.text);
  const relation = relationOf(token);
  const found = relation && findChildTemplate({ entry, scope });
  if (!found) {
    return null;
  }
  const chain = [item, ...nesting.parents];
  const parent = chain.find((i) => i.Type === relation.parentType) ?? item;
  const children = relatedItems({
    item: parent,
    relation: relation.relation,
    type: relation.childType,
    context,
  });
  if (children.length === 0) {
    return [];
  }
  const model = buildExportModel({
    items: children,
    template: found.childTemplate,
    context,
    nesting: { names: found.names, parents: chain },
  });
  const at = entry.text.indexOf(`{${token}}`);
  let before = entry.text.slice(0, at);
  const after = entry.text.slice(at + token.length + 2);
  if (intro && !before.trim()) {
    const label = entry.label || fieldLabel({ field: token, context });
    before = `${escapeFormatting(label)} : `;
  }
  return [...render(before), { children: model }, ...render(after)];
}

// A paragraph whose fields are all empty disappears with its line break;
// { paragraph: true } starts a new paragraph.
function noticeRuns({ columns, scope }) {
  const { template, render } = scope;
  if (template.fieldsMode !== "custom") {
    return render(noticeSource({ template, columns }));
  }
  const runs = [];
  let plain = [];
  const add = (more) => {
    if (more.length > 0) {
      if (runs.length > 0) {
        runs.push({ paragraph: true });
      }
      runs.push(...more);
    }
  };
  const flush = () => {
    if (plain.length > 0) {
      add(render(plain.join("\n")));
      plain = [];
    }
  };
  contentEntries(template).forEach((entry) => {
    const children = entry.useTemplate
      ? childrenRuns({ entry, scope, intro: true })
      : null;
    if (children === null) {
      plain.push(entry.text);
    } else {
      flush();
      add(children);
    }
  });
  flush();
  return runs;
}

function trimRunsEdges(runs) {
  const last = runs.length - 1;
  return runs
    .map((run, index) => {
      let text = run.text;
      if (index === 0) {
        text = text.replace(LEADING_SEPARATORS, "");
      }
      if (index === last) {
        text = text.replace(TRAILING_SEPARATORS, "");
      }
      return { ...run, text };
    })
    .filter((run) => run.text);
}

// A text without fields ("-") is kept as it is; the Identifier is the title
// only when the fields are all empty.
function itemHeading({ title, item, render }) {
  const text = String(title ?? "").trim();
  if (!text) {
    return [];
  }
  const runs = render(text).filter((run) => !run.images && !run.children);
  if (!FIELD_IN_TEXT.test(text)) {
    // "-" alone would be taken for leftover punctuation.
    return runsToText(runs) ? runs : [plainRun(text)];
  }
  const trimmed = trimRunsEdges(runs);
  if (trimmed.length > 0) {
    return trimmed;
  }
  const identifier = String(item.Identifier ?? "");
  return identifier ? [plainRun(identifier)] : [];
}

// The values are read directly: a field name such as "Inv. No" cannot be
// written in braces.
function galleryCaption({ columns, values, scope }) {
  if (scope.template.fieldsMode === "custom") {
    return noticeRuns({ columns, scope });
  }
  const text = values.filter((value) => value !== "").join("\n");
  return text ? [plainRun(text)] : [];
}

function documentTitle({ template, count, context }) {
  const tokens = {
    project: context.project,
    trenches: (context.trenchNames ?? []).join(", "),
    date: dayjs(context.date ?? new Date()).format("DD/MM/YYYY"),
    count: String(count),
  };
  return fillPattern({
    pattern: template.title,
    resolve: (token) => tokens[token],
  });
}

function groupByType(items) {
  const byType = new Map();
  items.forEach((item) => {
    const key = item.Type || "";
    if (!byType.has(key)) {
      byType.set(key, []);
    }
    byType.get(key).push(item);
  });
  return byType;
}

function sortedTypes({ byType, typeOrder = [] }) {
  const rank = (key) =>
    typeOrder.includes(key) ? typeOrder.indexOf(key) : typeOrder.length;
  return [...byType.keys()].sort(
    (a, b) => rank(a) - rank(b) || compareValues(a, b),
  );
}

function cellRuns({ column, scope }) {
  if (column.text === undefined) {
    return null;
  }
  const children = column.useTemplate
    ? childrenRuns({ entry: column, scope })
    : null;
  return children ?? scope.render(column.text);
}

function buildRow({ item, columns, template, context, nesting }) {
  const value = (field) =>
    resolveField({ field, chain: [item, ...nesting.parents], context });
  const images = imagesResolver({
    item,
    context,
    options: template.images,
    fieldText: ({ item: image, field }) =>
      formatValue({ field, item: image, context }),
  });
  const render = (source) => renderNotice({ source, value, images }).runs;
  const scope = { item, template, context, nesting, render };

  const cells = columns.map((column) => cellRuns({ column, scope }));
  const headingRuns = itemHeading({ title: template.itemTitle, item, render });
  const values = columns.map((column, index) =>
    cells[index] ? cellText(cells[index]) : value(column.field),
  );
  return {
    heading: runsToText(headingRuns),
    headingRuns,
    values,
    cells,
    ...(template.layout === "notice" && {
      notice: noticeRuns({ columns, scope }),
    }),
    ...(template.layout === "gallery" && {
      thumb: images("image")[0] ?? null,
      caption: galleryCaption({ columns, values, scope }),
    }),
  };
}

function withoutEmptyColumns({ columns, rows }) {
  const kept = columns
    .map((column, index) => index)
    .filter((index) => rows.some((row) => row.values[index] !== ""));
  if (kept.length === columns.length) {
    return { columns, rows };
  }
  return {
    columns: kept.map((index) => columns[index]),
    rows: rows.map((row) => ({
      ...row,
      values: kept.map((index) => row.values[index]),
      cells: kept.map((index) => row.cells[index]),
    })),
  };
}

function buildGroup({ key, items, template, context, nesting }) {
  const sortField = baseField(template.sortBy ?? "");
  const groupItems = [...items].sort((a, b) =>
    compareValues(a[sortField], b[sortField]),
  );
  const allColumns = contentColumns({ template, items: groupItems, context });
  const allRows = groupItems.map((item) =>
    buildRow({ item, columns: allColumns, template, context, nesting }),
  );
  const { columns, rows } =
    template.layout === "table" && template.skipEmpty
      ? withoutEmptyColumns({ columns: allColumns, rows: allRows })
      : { columns: allColumns, rows: allRows };
  return {
    key,
    label: context.typePluralLabels?.[key] || context.typeLabels?.[key] || key,
    columns,
    items: rows,
  };
}

// Resolves every label and value, so that the docx, xlsx and markdown writers
// only lay out text. `nesting` holds the calling templates and the parent
// items when the items are the children of another item.
function buildExportModel({
  items,
  template: rawTemplate,
  context,
  nesting = NO_NESTING,
}) {
  const template = normalizeTemplate(rawTemplate);
  const byType = groupByType(items);
  const groups = sortedTypes({ byType, typeOrder: context.typeOrder }).map(
    (key) =>
      buildGroup({ key, items: byType.get(key), template, context, nesting }),
  );
  return {
    title: documentTitle({ template, count: items.length, context }),
    date: dayjs(context.date ?? new Date()).format("DD/MM/YYYY"),
    count: items.length,
    layout: template.layout,
    skipEmpty: template.skipEmpty,
    images: template.images,
    groups,
  };
}

function recordRows({ group, item, skipEmpty }) {
  return group.columns
    .map((column, index) => ({
      label: column.label,
      value: item.values[index],
      runs: item.cells?.[index] ?? null,
    }))
    .filter((row) => !skipEmpty || row.value !== "");
}

function exportFileName({ model, extension }) {
  const base = (model.title || "export")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .trim()
    .slice(0, 120);
  return `${base}.${extension}`;
}

export {
  buildExportModel,
  cellText,
  contentColumns,
  documentTitle,
  exportFileName,
  fieldLabel,
  formatValue,
  noticeSource,
  recordRows,
  resolveField,
};
