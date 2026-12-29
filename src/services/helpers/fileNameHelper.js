function toSafeFileName(name) {
  return name
    .replace(/[\\/:*?"<>|]+/g, "-")
    .trim()
    .slice(0, 120);
}

export { toSafeFileName };
