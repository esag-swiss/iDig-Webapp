import { recordRows } from "@/services/export/exportModel";

function escapeInline(text) {
  return String(text)
    .replace(/\\/g, "\\\\")
    .replace(/([*_`#[\]|])/g, "\\$1")
    .replace(/\r?\n/g, "<br>");
}

function tableLayout(group) {
  const header = group.columns.map((column) => escapeInline(column.label));
  const lines = [
    `| ${header.join(" | ")} |`,
    `| ${header.map(() => "---").join(" | ")} |`,
    ...group.items.map(
      (item) => `| ${item.values.map(escapeInline).join(" | ")} |`,
    ),
  ];
  return lines.join("\n");
}

function recordValue({ value, runs }) {
  return runs && !runs.some((run) => run.images)
    ? runsToMarkdown({ runs, level: 0 })
    : escapeInline(value);
}

function recordHeading(item) {
  const heading = item.headingRuns
    ? runsToMarkdown({ runs: item.headingRuns })
    : escapeInline(item.heading);
  return [`### ${heading}`, ""];
}

function recordEntries({ group, skipEmpty }) {
  return group.items
    .map((item) => {
      const rows = recordRows({ group, item, skipEmpty }).map(
        (row) => `- **${escapeInline(row.label)}** : ${recordValue(row)}`,
      );
      return [...(item.heading ? recordHeading(item) : []), ...rows].join("\n");
    })
    .join("\n\n");
}

// Images are only named: a Markdown file cannot hold them.
function imagesMarkdown({ images, level }) {
  return images
    .map((image) => {
      const caption = image.captionRuns?.length
        ? `${runsToMarkdown({ runs: image.captionRuns, level })}\n\n`
        : "";
      return `\n\n![${escapeInline(image.caption)}](${image.name})\n\n${caption}`;
    })
    .join("");
}

// Spaces stay outside the markers: "** bold**" would not be read as bold.
function styledText(run) {
  const text = escapeInline(run.text);
  const marker = (run.bold ? "**" : "") + (run.italic ? "*" : "");
  if (!marker || !text.trim()) {
    return text;
  }
  const [, before, core, after] = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
  const closing = marker.split("").reverse().join("");
  return `${before}${marker}${core}${closing}${after}`;
}

function runsToMarkdown({ runs, level = -1 }) {
  return runs
    .map((run) => {
      if (run.paragraph) {
        return "\n\n";
      }
      if (run.children) {
        const children = childrenMarkdown({
          model: run.children,
          level: level + 1,
        });
        return `\n\n${children}\n\n`;
      }
      if (run.images) {
        return imagesMarkdown({ images: run.images, level });
      }
      return styledText(run);
    })
    .join("");
}

function childText({ model, item, level }) {
  if (model.layout === "notice") {
    return runsToMarkdown({ runs: item.notice ?? [], level }).trim();
  }
  if (model.layout === "gallery") {
    return runsToMarkdown({ runs: item.caption ?? [], level })
      .trim()
      .replace(/<br>/g, " – ");
  }
  if (model.layout === "table") {
    return item.values.filter(Boolean).map(escapeInline).join(" · ");
  }
  return `**${escapeInline(item.heading)}**`;
}

// Paragraph breaks inside a child become spaces, except before a nested list.
function childrenMarkdown({ model, level }) {
  const indent = "  ".repeat(level);
  return model.groups
    .flatMap((group) =>
      group.items.map((item) => {
        const text = childText({ model, item, level });
        return `${indent}- ${text.replace(/\n\n(?!\s*- )/g, " ")}`;
      }),
    )
    .join("\n");
}

function galleryEntries(group) {
  return group.items
    .map((item) => {
      const caption = runsToMarkdown({ runs: item.caption ?? [] }).trim();
      const image = item.thumb
        ? `![${escapeInline(item.thumb.identifier || item.thumb.name)}](${item.thumb.name})`
        : "";
      return [image, caption].filter(Boolean).join("\n\n");
    })
    .filter(Boolean)
    .join("\n\n");
}

function noticeEntries(group) {
  return group.items
    .map((item) => runsToMarkdown({ runs: item.notice ?? [] }))
    .filter(Boolean)
    .join("\n\n");
}

function groupBody({ model, group }) {
  if (model.layout === "record") {
    return recordEntries({ group, skipEmpty: model.skipEmpty });
  }
  if (model.layout === "notice") {
    return noticeEntries(group);
  }
  if (model.layout === "gallery") {
    return galleryEntries(group);
  }
  return tableLayout(group);
}

function toMarkdown(model) {
  const sections = model.groups.map(
    (group) =>
      `## ${escapeInline(group.label)} (${group.items.length})\n\n${groupBody({ model, group })}`,
  );
  return [
    `# ${escapeInline(model.title)}`,
    `_${model.date} · ${model.count} items_`,
    ...sections,
  ]
    .join("\n\n")
    .concat("\n");
}

export { toMarkdown };
