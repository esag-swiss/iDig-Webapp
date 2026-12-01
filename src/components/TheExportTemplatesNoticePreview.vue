<template>
  <div class="notice-preview">
    <div class="row items-center q-mb-xs">
      <div class="text-subtitle2">{{ $t("app.export_notice_preview") }}</div>
      <q-space />
      <q-toggle
        v-model="showHidden"
        dense
        size="sm"
        :label="$t('app.export_notice_show_hidden')"
      />
    </div>

    <!-- A page of the Word document, in miniature -->
    <div class="notice-page q-pa-md" :style="{ fontFamily: font }">
      <div class="notice-title q-mb-xs" :style="{ color: accentColor }">
        {{ title }}
      </div>
      <div v-if="samples.length === 0" class="text-caption text-grey-7">
        {{ $t("app.export_notice_no_items") }}
      </div>
      <!-- The item shown is named in a tooltip only: nothing is added to
           the notice itself. -->
      <div v-for="sample in samples" :key="sample.uuid" class="q-mt-sm">
        <template
          v-for="(block, blockIndex) in sample.blocks"
          :key="blockIndex"
        >
          <p
            v-if="block.pieces"
            class="q-ma-none notice-text"
            :title="sample.label"
          >
            <template v-for="(piece, index) in block.pieces" :key="index">
              <span :class="piece.class" :title="piece.title">{{
                piece.text
              }}</span>
            </template>
          </p>
          <!-- Images: same width rules as in Word -->
          <div v-else class="notice-images row q-my-xs">
            <figure
              v-for="image in block.images"
              :key="image.uuid"
              class="q-ma-none q-pa-xs"
              :style="{ width: imageWidth }"
            >
              <img
                v-if="imageUrls[image.uuid]"
                :src="imageUrls[image.uuid]"
                :alt="image.caption"
                :style="{ maxHeight: imageMaxHeight }"
              />
              <div v-else class="image-placeholder text-caption">
                {{ image.name }}
              </div>
              <figcaption v-if="image.caption">
                <span
                  v-for="(run, index) in image.captionRuns"
                  :key="index"
                  :class="styleOf(run)"
                  >{{ run.text }}</span
                >
              </figcaption>
            </figure>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, reactive, ref, watch } from "vue";
import { t } from "@/i18n";
import { formatValue, resolveField } from "@/services/export/exportModel";
import {
  isImageToken,
  noticeFields,
  parseNotice,
  renderNotice,
} from "@/services/export/noticeTemplate";
import {
  DEFAULT_IMAGE_OPTIONS,
  imageColumns,
  imagesResolver,
} from "@/services/export/noticeImages";
import { loadThumbnailUrl } from "@/services/thumbnails";

const props = defineProps({
  notice: { type: String, required: true },
  title: { type: String, default: "" },
  accentColor: { type: String, default: "#26A69A" },
  items: { type: Array, default: () => [] },
  context: { type: Object, default: () => ({}) },
  font: { type: String, default: "Calibri" },
  imageOptions: { type: Object, default: () => ({}) },
});

const MAX_SAMPLES = 3;

const showHidden = ref(false);
const imageUrls = reactive({});

function hasImageToken(nodes) {
  return nodes.some(
    (node) =>
      (node.type === "field" && isImageToken(node.field)) ||
      (node.type === "group" && hasImageToken(node.children)),
  );
}

const usesImages = computed(() => hasImageToken(parseNotice(props.notice)));

const settings = computed(() => ({
  ...DEFAULT_IMAGE_OPTIONS,
  ...props.imageOptions,
}));

const imageWidth = computed(() =>
  settings.value.width === "original"
    ? "auto"
    : `${100 / imageColumns(settings.value)}%`,
);

// The page of the preview is about 16 cm wide on screen at 25 px / cm.
const imageMaxHeight = computed(() =>
  settings.value.maxHeight > 0 && settings.value.width !== "original"
    ? `${settings.value.maxHeight * 25}px`
    : "none",
);

function fieldValue({ item, field }) {
  return resolveField({ field, chain: [item], context: props.context });
}

function imagesOf(item) {
  return imagesResolver({
    item,
    context: props.context,
    options: props.imageOptions,
    fieldText: ({ item: image, field }) =>
      formatValue({ field, item: image, context: props.context }),
  });
}

function hasImages(item) {
  return imagesOf(item)("images").length > 0;
}

// Test items: the first one, the most complete and the emptiest for the
// fields of the notice. The emptiest one shows punctuation problems.
const sampleItems = computed(() => {
  if (props.items.length <= MAX_SAMPLES) {
    return props.items;
  }
  const fields = noticeFields(props.notice);
  const filled = (item) =>
    fields.filter((field) => fieldValue({ item, field }) !== "").length;
  const ranked = [...props.items].sort((a, b) => filled(b) - filled(a));
  const picks = [props.items[0], ranked[0], ranked[ranked.length - 1]];
  // With images in the notice, make sure one test item has some.
  if (usesImages.value && !picks.some(hasImages)) {
    const withImages = props.items.find(hasImages);
    if (withImages) {
      picks[0] = withImages;
    }
  }
  // Fill up with the next most complete items when two picks are equal.
  return [...new Set([...picks, ...ranked])].slice(0, MAX_SAMPLES);
});

function styleOf(run) {
  return { "text-weight-bold": run.bold, "text-italic": run.italic };
}

// Text pieces grouped in paragraphs, cut where images are placed.
function toBlocks(pieces) {
  const blocks = [];
  pieces.forEach((piece) => {
    if (piece.images && piece.shown !== false) {
      blocks.push({ images: piece.images });
      return;
    }
    let last = blocks[blocks.length - 1];
    if (!last?.pieces) {
      last = { pieces: [] };
      blocks.push(last);
    }
    last.pieces.push(piece);
  });
  return blocks;
}

// Every piece of the template, the hidden ones greyed out with the empty
// fields as a tooltip.
function detailedPieces(pieces) {
  return pieces.map((piece) =>
    piece.images
      ? piece
      : {
          text: piece.text,
          class: piece.shown ? styleOf(piece) : "hidden-block",
          title: piece.shown
            ? ""
            : t("app.export_notice_empty", {
                fields: piece.emptyFields.join(", "),
              }),
        },
  );
}

function styledRuns(runs) {
  return runs.map((run) =>
    run.images ? run : { text: run.text, class: styleOf(run) },
  );
}

const samples = computed(() =>
  sampleItems.value.map((item) => {
    const { runs, pieces } = renderNotice({
      source: props.notice,
      value: (field) => fieldValue({ item, field }),
      images: imagesOf(item),
    });
    return {
      uuid: item.IdentifierUUID,
      label: [item.Type, item.Identifier].filter(Boolean).join(" "),
      blocks: toBlocks(
        showHidden.value ? detailedPieces(pieces) : styledRuns(runs),
      ),
    };
  }),
);

// Same cache as the table thumbnails.
function loadImageUrl(image) {
  if (image.uuid in imageUrls) {
    return;
  }
  imageUrls[image.uuid] = null;
  loadThumbnailUrl({
    attachment: { name: image.name, checksum: image.checksum },
    trench: image.trench,
  })
    .then((url) => {
      imageUrls[image.uuid] = url;
    })
    .catch(() => {});
}

watch(
  samples,
  (list) =>
    list
      .flatMap((sample) => sample.blocks)
      .flatMap((block) => block.images ?? [])
      .forEach(loadImageUrl),
  { immediate: true },
);
</script>

<style scoped>
.notice-preview {
  position: sticky;
  top: 0;
}
.notice-page {
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 4px;
  background: white;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
  max-height: 70vh;
  overflow-y: auto;
}
.notice-images figure {
  box-sizing: border-box;
}
.notice-images img {
  display: block;
  max-width: 100%;
  margin: 0 auto;
}
.notice-images figcaption {
  font-size: 0.8em;
  text-align: center;
}
.image-placeholder {
  height: 80px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #eceff1;
  color: #607d8b;
  word-break: break-all;
}
.notice-title {
  font-size: 1.4em;
  font-weight: 500;
}

.notice-text {
  white-space: pre-wrap;
  line-height: 1.5;
}
.hidden-block {
  color: #9e9e9e;
  text-decoration: line-through;
  background: #f5f5f5;
  border-radius: 2px;
}
</style>
