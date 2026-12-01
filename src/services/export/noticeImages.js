import { parseImageAttachments } from "@/services/attachmentUtils";
import { relatedItems } from "@/services/export/exportRelations";
import {
  baseField,
  fieldType,
  renderNotice,
  runsToText,
} from "@/services/export/noticeTemplate";

const DEFAULT_IMAGE_OPTIONS = {
  width: "full", // full | half | third | original
  maxHeight: 12, // cm, 0 = no limit
  caption: "*{Title}*",
  maxRank: 0, // 0 = every image
  quality: "screen", // screen | print
  include: "none", // none | image | images
  position: "end", // start | end
  perRow: 4,
};

// Long side of the images put in the Word file, in pixels.
const QUALITY_PIXELS = { screen: 1200, print: 3000 };
// Drawings scanned at 300 dpi keep their scale with "original".
const ORIGINAL_DPI = 300;
const CM_PER_INCH = 2.54;
const IMAGE_GAP_CM = 0.4;
const JPEG_QUALITY = 0.88;

// Rating is a rank: 1 is the preferred image; images without one come last.
function rank(item) {
  const value = parseFloat(String(item.Rating ?? "").replace(",", "."));
  return Number.isFinite(value) ? value : Infinity;
}

function compareImages(a, b) {
  return (
    rank(a.item) - rank(b.item) ||
    String(a.item.Identifier ?? "").localeCompare(
      String(b.item.Identifier ?? ""),
      undefined,
      { numeric: true },
    )
  );
}

function withAttachment(linked) {
  const attachment = parseImageAttachments(linked.RelationAttachments)[0];
  return attachment ? [{ item: linked, attachment }] : [];
}

function isWithinMaxRank({ image, maxRank }) {
  return !(maxRank > 0) || rank(image) <= maxRank;
}

// {Title} and {Image.Title} read the Image item, {Artifact.Title} the item
// itself, whatever the word before the dot.
function captionRuns({ caption, image, item, fieldText }) {
  const value = (field) => {
    const type = fieldType(field);
    const source = !type || type === image.Type ? image : item;
    return fieldText({ item: source, field: baseField(field) });
  };
  return renderNotice({ source: caption, value }).runs;
}

// `fieldText({ item, field })` gives a field of an item as text.
function itemImages({ item, context, options, fieldText }) {
  const settings = { ...DEFAULT_IMAGE_OPTIONS, ...options };
  return relatedItems({ item, relation: "Includes", type: "Image", context })
    .flatMap(withAttachment)
    .filter(({ item: image }) =>
      isWithinMaxRank({ image, maxRank: settings.maxRank }),
    )
    .sort(compareImages)
    .map(({ item: image, attachment }) => {
      const runs = captionRuns({
        caption: settings.caption,
        image,
        item,
        fieldText,
      });
      return {
        uuid: image.IdentifierUUID,
        identifier: image.Identifier ?? "",
        trench: image.Trench ?? item.Trench,
        name: attachment.name,
        checksum: attachment.checksum,
        caption: runsToText(runs),
        captionRuns: runs,
      };
    });
}

function imagesResolver({ item, context, options, fieldText }) {
  let images = null;
  return (token) => {
    images ??= itemImages({ item, context, options, fieldText });
    return token === "image" ? images.slice(0, 1) : images;
  };
}

function originalWidthCm({ pixels, pageWidth }) {
  const width = pixels.originalWidth ?? pixels.width;
  return Math.min((width / ORIGINAL_DPI) * CM_PER_INCH, pageWidth);
}

function columnWidthCm({ width, pageWidth }) {
  const widths = {
    full: pageWidth,
    half: (pageWidth - IMAGE_GAP_CM) / 2,
    third: (pageWidth - 2 * IMAGE_GAP_CM) / 3,
  };
  return widths[width] ?? pageWidth;
}

// `pageWidth` is the usable width of the page in cm. "original" has no height
// limit: it would break the scale.
function imageSizeCm({ pixels, options, pageWidth }) {
  const settings = { ...DEFAULT_IMAGE_OPTIONS, ...options };
  const ratio = pixels.height / pixels.width;
  if (settings.width === "original") {
    const width = originalWidthCm({ pixels, pageWidth });
    return { width, height: width * ratio };
  }
  const width = columnWidthCm({ width: settings.width, pageWidth });
  const height = width * ratio;
  if (settings.maxHeight > 0 && height > settings.maxHeight) {
    return { width: settings.maxHeight / ratio, height: settings.maxHeight };
  }
  return { width, height };
}

function imageColumns(options) {
  return { half: 2, third: 3 }[options?.width] ?? 1;
}

function galleryPerRow(images) {
  return Math.max(
    1,
    Math.round(Number(images?.perRow) || DEFAULT_IMAGE_OPTIONS.perRow),
  );
}

function drawOnWhite({ bitmap, width, height }) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context2d = canvas.getContext("2d");
  // Transparent PNG drawings would turn black in a JPEG.
  context2d.fillStyle = "#fff";
  context2d.fillRect(0, 0, width, height);
  context2d.drawImage(bitmap, 0, 0, width, height);
  return canvas;
}

// Returns null when the browser cannot decode the photo (HEIC outside Safari).
async function prepareImage({ blob, quality = "screen" }) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    return null;
  }
  const maxSide = QUALITY_PIXELS[quality] ?? QUALITY_PIXELS.screen;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = drawOnWhite({ bitmap, width, height });
  const originalWidth = bitmap.width;
  bitmap.close?.();

  const jpeg = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
  );
  return {
    data: new Uint8Array(await jpeg.arrayBuffer()),
    width,
    height,
    originalWidth,
  };
}

export {
  DEFAULT_IMAGE_OPTIONS,
  galleryPerRow,
  imageColumns,
  imageSizeCm,
  imagesResolver,
  prepareImage,
};
