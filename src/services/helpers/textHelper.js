function normalizeText(value) {
  return String(value).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

// Unicode range of combining diacritical marks (accents, cedillas, etc.)
// isolated by the NFD decomposition below.
const COMBINING_DIACRITICAL_MARKS = /[\u0300-\u036f]/g;

// Normalizes text for case- and accent-insensitive comparison: decomposes
// accented characters into (base letter + separate diacritic) via NFD,
// then strips those diacritics. E.g. "Éléphant" -> "elephant".
function normalizeForSearch(text) {
  return String(text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(COMBINING_DIACRITICAL_MARKS, "");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export { normalizeText, normalizeForSearch, escapeHtml };
