// In a server patch, `old` is null for an item created on the server and `new`
// is null for an item deleted on the server; `local` is missing for an item
// deleted locally. A resolved conflict with no item means the item is deleted.

function changedFields({ old, server, local }) {
  const keys = new Set([
    ...Object.keys(old ?? {}),
    ...Object.keys(server ?? {}),
    ...Object.keys(local ?? {}),
  ]);
  keys.delete("Trench");
  return [...keys].filter(
    (key) => !(old?.[key] === server?.[key] && server?.[key] === local?.[key]),
  );
}

function hasLocalChanges({ old, local }) {
  return changedFields({ old, server: old, local }).length > 0;
}

function mergeVersions({ old, server, local }) {
  if (!local) {
    return server ?? null;
  }
  if (!server) {
    return hasLocalChanges({ old, local }) ? local : null;
  }
  const merged = { ...server };
  Object.keys(local).forEach((key) => {
    if (old?.[key] !== local[key]) {
      merged[key] = local[key];
    }
  });
  return merged;
}

function resolveConflict({ patch, choice }) {
  if (choice === "local") {
    return patch.local ?? null;
  }
  if (choice === "merged") {
    return mergeVersions({
      old: patch.old,
      server: patch.new,
      local: patch.local,
    });
  }
  return patch.new ?? null;
}

export { changedFields, resolveConflict };
