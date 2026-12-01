// Notice syntax: free text with {Field} values, **bold** and *italic*.
// - An empty field disappears with the text just before it, back to the
//   previous field: ", {Ceram_Painter}" leaves nothing behind.
// - [text] disappears entirely when one of its fields is empty, like an empty
//   field. A group without any field is always shown.
// - \*, \[ and \] give literal characters.
// - {image} is the item's preferred image, {images} all of them.

const DEFAULT_NOTICE = "**{Identifier}** – {Title}. {Description}.";

// Any characters but braces, dots, line breaks and the formatting ones, with
// inner spaces allowed ({Sediment Description}) and accented letters
// ({Ceram_Décor}). One dot: a typed field, two dots: a relation.
const NAME_PART = String.raw`[^{}.\n\\*\[\]\s](?:[^{}.\n\\*\[\]]*[^{}.\n\\*\[\]\s])?`;
const FIELD_NAME = `${NAME_PART}(?:\\.${NAME_PART}){0,2}`;
const FIELD_PATTERN = new RegExp(`^\\{(${FIELD_NAME})\\}`, "u");
const FIELD_IN_TEXT = new RegExp(`\\{(${FIELD_NAME})\\}`, "u");
const LEADING_PUNCTUATION = /^[\s.,;:–—-]+/;
// Lower case, unlike iDig field names.
const IMAGE_TOKENS = new Set(["image", "images"]);

// A type is one word before a dot: "Inv. No" is a field name, not the field
// " No" of a type "Inv".
function typeDot(field) {
  const dot = field.indexOf(".");
  return dot > 0 &&
    /^[A-Za-z]\w*$/.test(field.slice(0, dot)) &&
    /^\S/.test(field.slice(dot + 1))
    ? dot
    : -1;
}

function baseField(field) {
  const dot = typeDot(field);
  return dot === -1 ? field : field.slice(dot + 1);
}

function fieldType(field) {
  const dot = typeDot(field);
  return dot === -1 ? "" : field.slice(0, dot);
}

function relationOf(field) {
  const parts = String(field ?? "").split(".");
  return parts.length === 3
    ? { parentType: parts[0], relation: parts[1], childType: parts[2] }
    : null;
}

function isImageToken(field) {
  return IMAGE_TOKENS.has(baseField(field));
}

function qualifyFields({ source, type }) {
  if (!type) {
    return String(source ?? "");
  }
  return String(source ?? "").replace(
    new RegExp(String.raw`(?<!\\)\{(${NAME_PART})\}`, "gu"),
    (match, field) => `{${type}.${field}}`,
  );
}

function escapeFormatting(text) {
  return String(text).replace(/([\\*[\]])/g, "\\$1");
}

function generateNotice(columns) {
  if (columns.length === 0) {
    return "";
  }
  const parts = columns.map(
    (column) => `${escapeFormatting(column.label)} : {${column.field}}`,
  );
  return `${parts.join("; ")}.`;
}

function parseNotice(source) {
  const root = { type: "group", children: [] };
  const stack = [root];
  let bold = false;
  let italic = false;
  let buffer = "";
  const current = () => stack[stack.length - 1];
  const flush = () => {
    if (buffer) {
      current().children.push({ type: "text", text: buffer, bold, italic });
      buffer = "";
    }
  };

  const text = String(source ?? "");
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const field = char === "{" && text.slice(i).match(FIELD_PATTERN);
    if (field) {
      flush();
      current().children.push({ type: "field", field: field[1], bold, italic });
      i += field[0].length - 1;
    } else if (char === "\\" && i + 1 < text.length) {
      buffer += text[++i];
    } else if (char === "*" && text[i + 1] === "*") {
      flush();
      bold = !bold;
      i++;
    } else if (char === "*") {
      flush();
      italic = !italic;
    } else if (char === "[") {
      flush();
      const group = { type: "group", children: [] };
      current().children.push(group);
      stack.push(group);
    } else if (char === "]" && stack.length > 1) {
      flush();
      stack.pop();
    } else {
      buffer += char;
    }
  }
  flush();
  return root.children;
}

function fieldsOf(nodes) {
  const fields = nodes.flatMap((node) => {
    if (node.type === "field") {
      return [node.field];
    }
    return node.type === "group" ? fieldsOf(node.children) : [];
  });
  return [...new Set(fields)];
}

function noticeFields(source) {
  return fieldsOf(parseNotice(source)).filter((field) => !isImageToken(field));
}

function sourceOf(node) {
  if (node.type === "text") {
    return node.text;
  }
  if (node.type === "field") {
    return `{${node.field}}`;
  }
  return `[${node.children.map(sourceOf).join("")}]`;
}

function piece({ node, text, shown, emptyFields = [] }) {
  return {
    text,
    bold: !!node.bold,
    italic: !!node.italic,
    shown,
    emptyFields,
  };
}

function evaluate({ nodes, value, images }) {
  const filled = (field) =>
    isImageToken(field) ? images(baseField(field)).length > 0 : !!value(field);
  const pieces = [];
  let prefix = [];
  // The text hidden with the last empty element comes back when the next
  // shown element has no text of its own before it, so that
  // "{A}. [x {B}][y {C}]" keeps ". " when only C is filled.
  let dropped = [];

  const hidePrefix = (emptyFields) => {
    const hidden = prefix.map((node) =>
      piece({ node, text: node.text, shown: false, emptyFields }),
    );
    pieces.push(...hidden);
    if (hidden.length > 0) {
      dropped = hidden;
    }
    prefix = [];
  };
  const showPrefix = () => {
    if (prefix.length === 0) {
      dropped.forEach((hidden) => {
        hidden.shown = true;
        hidden.emptyFields = [];
      });
    }
    prefix.forEach((node) =>
      pieces.push(piece({ node, text: node.text, shown: true })),
    );
    prefix = [];
    dropped = [];
  };
  const hideNode = ({ node, emptyFields }) => {
    hidePrefix(emptyFields);
    pieces.push(
      piece({ node, text: sourceOf(node), shown: false, emptyFields }),
    );
  };

  nodes.forEach((node) => {
    if (node.type === "text") {
      prefix.push(node);
    } else if (node.type === "field" && isImageToken(node.field)) {
      const list = images(baseField(node.field));
      if (list.length > 0) {
        showPrefix();
        pieces.push({
          ...piece({ node, text: "", shown: true }),
          images: list,
        });
      } else {
        hideNode({ node, emptyFields: [node.field] });
      }
    } else if (node.type === "field") {
      const text = value(node.field);
      if (text) {
        showPrefix();
        pieces.push(piece({ node, text, shown: true }));
      } else {
        hideNode({ node, emptyFields: [node.field] });
      }
    } else {
      const emptyFields = fieldsOf(node.children).filter(
        (field) => !filled(field),
      );
      if (emptyFields.length > 0) {
        hideNode({ node, emptyFields });
      } else {
        showPrefix();
        pieces.push(...evaluate({ nodes: node.children, value, images }));
      }
    }
  });
  prefix.forEach((node) =>
    pieces.push(piece({ node, text: node.text, shown: true })),
  );
  return pieces;
}

function endsWithSingleFullStop(text) {
  return /[^.]\.$/.test(text);
}

function startsWithSingleFullStop(text) {
  return text.startsWith(".") && !text.startsWith("..");
}

function piecesToRuns(pieces) {
  let atStart = true;
  const runs = [];
  pieces
    .filter((shownPiece) => shownPiece.shown)
    .forEach((shownPiece) => {
      if (shownPiece.images) {
        runs.push({ images: shownPiece.images });
        atStart = false;
        return;
      }
      let text = shownPiece.text;
      if (atStart) {
        text = text.replace(LEADING_PUNCTUATION, "");
        atStart = text === "";
      }
      const previous = runs[runs.length - 1]?.text ?? "";
      if (endsWithSingleFullStop(previous) && startsWithSingleFullStop(text)) {
        text = text.slice(1);
      }
      if (text) {
        runs.push({ text, bold: shownPiece.bold, italic: shownPiece.italic });
      }
    });
  return mergeRuns(runs);
}

function renderNotice({ source, value, images = () => [] }) {
  const pieces = evaluate({ nodes: parseNotice(source), value, images });
  return { runs: piecesToRuns(pieces), pieces };
}

function haveSameStyle({ previous, run }) {
  return (
    !previous.images &&
    !run.images &&
    previous.bold === run.bold &&
    previous.italic === run.italic
  );
}

function mergeRuns(runs) {
  const merged = [];
  runs.forEach((run) => {
    const previous = merged[merged.length - 1];
    if (previous && haveSameStyle({ previous, run })) {
      previous.text += run.text;
    } else {
      merged.push({ ...run });
    }
  });
  return merged;
}

function runsToText(runs) {
  return runs.map((run) => run.text ?? "").join("");
}

// The first version saved a notice as a list of texts and { separator }.
function migrateNotice(notice) {
  if (typeof notice === "string") {
    return notice;
  }
  if (!Array.isArray(notice)) {
    return DEFAULT_NOTICE;
  }
  return notice
    .map((block) => {
      if (block && typeof block.separator === "string") {
        return block.separator;
      }
      const text = typeof block === "string" ? block : (block?.text ?? "");
      return FIELD_IN_TEXT.test(text) ? `[${text}]` : text;
    })
    .join("");
}

export {
  FIELD_IN_TEXT,
  FIELD_NAME,
  baseField,
  escapeFormatting,
  fieldType,
  generateNotice,
  isImageToken,
  migrateNotice,
  noticeFields,
  parseNotice,
  qualifyFields,
  relationOf,
  renderNotice,
  runsToText,
};
