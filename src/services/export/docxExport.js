import { recordRows } from "@/services/export/exportModel";
import { DEFAULT_DOCX_OPTIONS } from "@/services/export/exportTemplates";
import {
  DEFAULT_IMAGE_OPTIONS,
  galleryPerRow,
  imageColumns,
  imageSizeCm,
  prepareImage as prepareImageForWord,
} from "@/services/export/noticeImages";

// Usable width of an A4 page with the docx default margins (2.54 cm), in cm.
const PAGE_WIDTH_CM = { portrait: 15.92, landscape: 24.62 };
// docx sizes images in 96 dpi pixels.
const PIXELS_PER_CM = 96 / 2.54;
const TWIPS_PER_CM = 1440 / 2.54;
const CELL_PADDING_CM = 0.4;
const NESTING_INDENT_CM = 0.6;
const MAX_BULLET_LEVEL = 8;
const PARALLEL_DOWNLOADS = 4;

function hex(color) {
  return String(color || DEFAULT_DOCX_OPTIONS.accentColor)
    .replace("#", "")
    .toUpperCase();
}

function textRuns({ docx, text, style = {} }) {
  return String(text)
    .split("\n")
    .map(
      (line, index) =>
        new docx.TextRun({ text: line, break: index > 0 ? 1 : 0, ...style }),
    );
}

function cell({ docx, text, children, run, shading, width }) {
  return new docx.TableCell({
    children: children?.length
      ? children
      : [
          new docx.Paragraph({
            children: textRuns({ docx, text, style: run }),
          }),
        ],
    shading,
    width,
  });
}

function noBorders(docx) {
  const none = { style: docx.BorderStyle.NONE, size: 0, color: "FFFFFF" };
  return {
    top: none,
    bottom: none,
    left: none,
    right: none,
    insideHorizontal: none,
    insideVertical: none,
  };
}

// Fixed widths in twips: Word and LibreOffice keep the columns even.
function borderlessGrid({ docx, columns, cellWidth, rows }) {
  return new docx.Table({
    borders: noBorders(docx),
    layout: docx.TableLayoutType.FIXED,
    width: { size: cellWidth * columns, type: docx.WidthType.DXA },
    columnWidths: Array(columns).fill(cellWidth),
    rows,
  });
}

function fullWidthTable({ docx, rows }) {
  return new docx.Table({
    width: { size: 100, type: docx.WidthType.PERCENTAGE },
    rows,
  });
}

function tableLayout({ writer, group, options }) {
  const { docx } = writer;
  // Images in a cell are sized on the width of its column.
  const cellOptions = {
    ...options,
    pageWidth:
      options.pageWidth / Math.max(group.columns.length, 1) - CELL_PADDING_CM,
  };
  const header = new docx.TableRow({
    tableHeader: true,
    children: group.columns.map((column) =>
      cell({
        docx,
        text: column.label,
        run: { bold: true, color: "FFFFFF" },
        shading: {
          type: docx.ShadingType.CLEAR,
          fill: options.accent,
          color: "auto",
        },
      }),
    ),
  });
  const rows = group.items.map(
    (item) =>
      new docx.TableRow({
        cantSplit: true,
        children: item.values.map((value, index) =>
          cell({
            docx,
            text: value,
            children: item.cells?.[index]
              ? runsParagraphs({
                  writer,
                  runs: item.cells[index],
                  options: cellOptions,
                })
              : null,
          }),
        ),
      }),
  );
  return fullWidthTable({ docx, rows: [header, ...rows] });
}

// The records of children have a bold title, not a heading; without a title,
// an empty paragraph keeps the records apart.
function recordTitle({ docx, item, options }) {
  const runs =
    item.headingRuns ?? (item.heading ? [{ text: item.heading }] : []);
  return new docx.Paragraph({
    heading:
      options.nested || !item.heading ? undefined : docx.HeadingLevel.HEADING_2,
    spacing: { before: options.nested ? 80 : 240, after: 80 },
    pageBreakBefore: options.pageBreakBefore,
    keepNext: true,
    children: runs.map(
      (run) =>
        new docx.TextRun({
          text: run.text,
          color: options.accent,
          bold: !!options.nested || run.bold,
          italics: run.italic,
        }),
    ),
  });
}

function recordEntry({ writer, group, item, options }) {
  const { docx } = writer;
  const valueOptions = {
    ...options,
    pageWidth: options.pageWidth * 0.7 - CELL_PADDING_CM,
  };
  const rows = recordRows({ group, item, skipEmpty: options.skipEmpty }).map(
    ({ label, value, runs }) =>
      new docx.TableRow({
        cantSplit: true,
        children: [
          cell({
            docx,
            text: label,
            run: { bold: true },
            width: { size: 30, type: docx.WidthType.PERCENTAGE },
          }),
          cell({
            docx,
            text: value,
            width: { size: 70, type: docx.WidthType.PERCENTAGE },
            children: runs
              ? runsParagraphs({ writer, runs, options: valueOptions })
              : null,
          }),
        ],
      }),
  );
  const title = recordTitle({ docx, item, options });
  return rows.length > 0 ? [title, fullWidthTable({ docx, rows })] : [title];
}

function missingImageParagraph({ docx, image }) {
  return new docx.Paragraph({
    children: [
      new docx.TextRun({
        text: `[${image.name}]`,
        color: "C10015",
        italics: true,
      }),
    ],
  });
}

function captionParagraph({ docx, image }) {
  const runs = image.captionRuns ?? [{ text: image.caption }];
  return new docx.Paragraph({
    alignment: docx.AlignmentType.CENTER,
    spacing: { after: 120 },
    children: runs.flatMap((run) =>
      textRuns({
        docx,
        text: run.text,
        style: { bold: run.bold, italics: run.italic, size: 16 },
      }),
    ),
  });
}

// The file name and the iDig UUID go in the image's alternative text (right
// click > Alt text in Word), to find the original photo again.
function imageParagraphs({ writer, image, options }) {
  const { docx } = writer;
  const prepared = writer.prepared.get(image.uuid);
  if (!prepared) {
    return [missingImageParagraph({ docx, image })];
  }
  const size = imageSizeCm({
    pixels: prepared,
    options: options.images,
    pageWidth: options.pageWidth,
  });
  const caption = image.caption ? ` – ${image.caption}` : "";
  const picture = new docx.Paragraph({
    alignment: docx.AlignmentType.CENTER,
    keepNext: !!image.caption || !!options.keepNext,
    spacing: { before: 80, after: image.caption ? 40 : 120 },
    children: [
      new docx.ImageRun({
        type: "jpg",
        data: prepared.data,
        transformation: {
          width: Math.round(size.width * PIXELS_PER_CM),
          height: Math.round(size.height * PIXELS_PER_CM),
        },
        altText: {
          name: image.name,
          title: image.name,
          description: `iDig UUID ${image.uuid}${caption}`,
        },
      }),
    ],
  });
  return image.caption
    ? [picture, captionParagraph({ docx, image })]
    : [picture];
}

function chunk({ list, size }) {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, index) =>
    list.slice(index * size, (index + 1) * size),
  );
}

// Several images side by side, in a table easy to rearrange by hand in Word.
function imageGallery({ writer, images, options }) {
  const { docx } = writer;
  const columns = imageColumns(options.images);
  if (columns === 1) {
    return images.flatMap((image) =>
      imageParagraphs({ writer, image, options }),
    );
  }
  const borders = noBorders(docx);
  const cellWidth = Math.floor((options.pageWidth * TWIPS_PER_CM) / columns);
  const gridCell = (children) =>
    new docx.TableCell({
      borders,
      width: { size: cellWidth, type: docx.WidthType.DXA },
      children,
    });
  const rows = chunk({ list: images, size: columns }).map((rowImages) => {
    const cells = rowImages.map((image) =>
      gridCell(imageParagraphs({ writer, image, options })),
    );
    while (cells.length < columns) {
      cells.push(gridCell([new docx.Paragraph("")]));
    }
    return new docx.TableRow({ cantSplit: true, children: cells });
  });
  return [borderlessGrid({ docx, columns, cellWidth, rows })];
}

function withoutBullet(options) {
  const rest = { ...options };
  delete rest.bullet;
  return rest;
}

// Two table rows per row of the grid: the images, aligned on their bottom,
// then the captions, so that the captions stay level. An item without image
// keeps its place.
function galleryLayout({ writer, group, options }) {
  const { docx } = writer;
  const columns = galleryPerRow(options.images);
  const borders = noBorders(docx);
  const cellWidthCm = options.pageWidth / columns;
  const cellWidth = Math.floor(cellWidthCm * TWIPS_PER_CM);
  const cellOptions = {
    ...withoutBullet(options),
    images: { ...options.images, width: "full", caption: "" },
    pageWidth: cellWidthCm - CELL_PADDING_CM,
    alignment: docx.AlignmentType.CENTER,
    spacingAfter: 0,
  };
  const tableCell = ({ children, verticalAlign }) =>
    new docx.TableCell({
      borders,
      verticalAlign,
      width: { size: cellWidth, type: docx.WidthType.DXA },
      children: children.length > 0 ? children : [new docx.Paragraph("")],
    });
  const imageCell = (item) =>
    tableCell({
      children: item?.thumb
        ? imageParagraphs({
            writer,
            image: { ...item.thumb, caption: "", captionRuns: [] },
            options: { ...cellOptions, keepNext: true },
          })
        : [],
      verticalAlign: docx.VerticalAlign.BOTTOM,
    });
  const captionCell = (item) =>
    tableCell({
      children: item
        ? [
            ...runsParagraphs({
              writer,
              runs: item.caption ?? [],
              options: cellOptions,
            }),
            new docx.Paragraph({ spacing: { after: 160 }, children: [] }),
          ]
        : [],
      verticalAlign: docx.VerticalAlign.TOP,
    });
  const rows = chunk({ list: group.items, size: columns }).flatMap((items) => {
    const slice = Array.from({ length: columns }, (_, index) => items[index]);
    return [
      new docx.TableRow({ cantSplit: true, children: slice.map(imageCell) }),
      new docx.TableRow({ cantSplit: true, children: slice.map(captionCell) }),
    ];
  });
  return borderlessGrid({ docx, columns, cellWidth, rows });
}

// In a list of children, the first paragraph of each one has a bullet and
// the next ones the same indent.
function listParagraph({ bullet, first }) {
  if (bullet === undefined) {
    return {};
  }
  return first
    ? { bullet: { level: bullet } }
    : { indent: { left: 720 * (bullet + 1) } };
}

// Paragraphs are cut where images and children are placed.
function runsParagraphs({ writer, runs, options }) {
  const { docx } = writer;
  const blocks = [];
  let textRunsOfParagraph = [];
  const flush = () => {
    if (textRunsOfParagraph.length > 0) {
      const first = blocks.length === 0;
      blocks.push(
        new docx.Paragraph({
          spacing: { after: options.spacingAfter ?? 0 },
          alignment: options.alignment,
          pageBreakBefore: !!options.pageBreakBefore && first,
          ...listParagraph({ bullet: options.bullet, first }),
          children: textRunsOfParagraph,
        }),
      );
      textRunsOfParagraph = [];
    }
  };
  runs.forEach((run) => {
    if (run.paragraph) {
      flush();
    } else if (run.children) {
      flush();
      blocks.push(...childBlocks({ writer, model: run.children, options }));
    } else if (run.images) {
      flush();
      blocks.push(...imageGallery({ writer, images: run.images, options }));
    } else {
      textRunsOfParagraph.push(
        ...textRuns({
          docx,
          text: run.text,
          style: { bold: run.bold, italics: run.italic },
        }),
      );
    }
  });
  flush();
  return blocks;
}

function childGroupBlocks({ writer, model, group, nested, level }) {
  if (model.layout === "notice") {
    return group.items.flatMap((item) =>
      runsParagraphs({
        writer,
        runs: item.notice ?? [],
        options: { ...nested, bullet: Math.min(level, MAX_BULLET_LEVEL) },
      }),
    );
  }
  const flat = withoutBullet(nested);
  if (model.layout === "gallery") {
    return [galleryLayout({ writer, group, options: flat })];
  }
  if (model.layout === "record") {
    return group.items.flatMap((item) =>
      recordEntry({
        writer,
        group,
        item,
        options: { ...flat, skipEmpty: model.skipEmpty },
      }),
    );
  }
  return [tableLayout({ writer, group, options: flat })];
}

// Children written with their own template, one level further in.
function childBlocks({ writer, model, options }) {
  const level = options.bullet === undefined ? 0 : options.bullet + 1;
  const nested = {
    ...options,
    images: { ...options.images, ...model.images },
    pageWidth: options.pageWidth - NESTING_INDENT_CM * level,
    pageBreakBefore: false,
    spacingAfter: 40,
    nested: true,
  };
  return model.groups.flatMap((group) =>
    childGroupBlocks({ writer, model, group, nested, level }),
  );
}

function runsOfItem(item) {
  return [
    item.notice ?? [],
    item.caption ?? [],
    ...(item.cells ?? []).filter(Boolean),
  ];
}

// Every image of the document: in the notices, the free texts and the
// children.
function imageList({ model, images = new Map() }) {
  model.groups.forEach((group) =>
    group.items.forEach((item) => {
      if (item.thumb) {
        images.set(item.thumb.uuid, item.thumb);
      }
      runsOfItem(item).forEach((runs) =>
        runs.forEach((run) => {
          (run.images ?? []).forEach((image) => images.set(image.uuid, image));
          if (run.children) {
            imageList({ model: run.children, images });
          }
        }),
      );
    }),
  );
  return [...images.values()];
}

// Returns a Map uuid → prepared image, null when unreadable.
async function prepareNoticeImages({
  model,
  quality,
  loadImage,
  prepareImage,
  onProgress,
}) {
  const prepared = new Map();
  const queue = imageList({ model });
  const total = queue.length;
  let done = 0;
  const worker = async () => {
    while (queue.length > 0) {
      const image = queue.shift();
      let result = null;
      try {
        const blob = await loadImage(image);
        result = await prepareImage({ blob, quality });
      } catch (error) {
        console.error(`Image ${image.name} could not be exported:`, error);
      }
      prepared.set(image.uuid, result);
      done += 1;
      onProgress?.({ done, total });
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_DOWNLOADS }, worker));
  return prepared;
}

function groupHeading({ docx, group, pageBreakBefore, accent }) {
  return new docx.Paragraph({
    heading: docx.HeadingLevel.HEADING_1,
    spacing: { before: 360, after: 120 },
    pageBreakBefore,
    keepNext: true,
    children: [
      new docx.TextRun({
        text: `${group.label} (${group.items.length})`,
        color: accent,
      }),
    ],
  });
}

function groupBlocks({ writer, model, group, options, pageBreak }) {
  const itemOptions = (itemIndex) => ({
    ...options,
    pageBreakBefore: pageBreak === "item" && itemIndex > 0,
  });
  if (model.layout === "record") {
    return group.items.flatMap((item, itemIndex) =>
      recordEntry({
        writer,
        group,
        item,
        options: { ...itemOptions(itemIndex), skipEmpty: model.skipEmpty },
      }),
    );
  }
  if (model.layout === "notice") {
    return group.items.flatMap((item, itemIndex) =>
      runsParagraphs({
        writer,
        runs: item.notice ?? [],
        options: { ...itemOptions(itemIndex), spacingAfter: 160 },
      }),
    );
  }
  if (model.layout === "gallery") {
    return [galleryLayout({ writer, group, options })];
  }
  return [tableLayout({ writer, group, options })];
}

function documentFooter({ docx, title }) {
  return new docx.Footer({
    children: [
      new docx.Paragraph({
        alignment: docx.AlignmentType.RIGHT,
        children: [
          new docx.TextRun({ text: `${title} · ` }),
          new docx.TextRun({
            children: [
              docx.PageNumber.CURRENT,
              " / ",
              docx.PageNumber.TOTAL_PAGES,
            ],
          }),
        ],
      }),
    ],
  });
}

// options.loadImage(image) gives the Blob of the original photo, required
// when the notices hold images.
async function toDocx({ model, template, options = {} }) {
  const docx = await import("docx");
  const format = { ...DEFAULT_DOCX_OPTIONS, ...template.docx };
  const prepared = await prepareNoticeImages({
    model,
    quality: template.images?.quality,
    prepareImage: prepareImageForWord,
    ...options,
  });
  const writer = { docx, prepared };
  const accent = hex(format.accentColor);
  const layoutOptions = {
    images: { ...DEFAULT_IMAGE_OPTIONS, ...template.images },
    pageWidth: PAGE_WIDTH_CM[format.orientation] ?? PAGE_WIDTH_CM.portrait,
    accent,
  };

  const children = [
    new docx.Paragraph({
      heading: docx.HeadingLevel.TITLE,
      children: [new docx.TextRun({ text: model.title, color: accent })],
    }),
    new docx.Paragraph({
      children: [
        new docx.TextRun({
          text: `${model.date} · ${model.count} items`,
          italics: true,
        }),
      ],
    }),
    ...model.groups.flatMap((group, groupIndex) => [
      groupHeading({
        docx,
        group,
        accent,
        pageBreakBefore:
          groupIndex > 0 && ["group", "item"].includes(format.pageBreak),
      }),
      ...groupBlocks({
        writer,
        model,
        group,
        options: layoutOptions,
        pageBreak: format.pageBreak,
      }),
    ]),
  ];

  const document = new docx.Document({
    creator: "iDig webapp",
    title: model.title,
    styles: {
      default: {
        document: {
          run: {
            font: format.font,
            size: Math.round(Number(format.fontSize || 10) * 2),
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              orientation:
                format.orientation === "landscape"
                  ? docx.PageOrientation.LANDSCAPE
                  : docx.PageOrientation.PORTRAIT,
            },
          },
        },
        footers: { default: documentFooter({ docx, title: model.title }) },
        children,
      },
    ],
  });

  return docx.Packer.toBlob(document);
}

export { toDocx };
