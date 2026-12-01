// An item is related both to the items listed in its Relation…UUID field and
// to the items that list it in the inverse relation: an Artifact that
// "belongs to" a Context, whether or not the Context "includes" it.

const INVERSE_RELATIONS = {
  Includes: "BelongsTo",
  BelongsTo: "Includes",
  IsAbove: "IsBelow",
  IsBelow: "IsAbove",
  Cuts: "IsCutBy",
  IsCutBy: "Cuts",
  IsBefore: "IsAfter",
  IsAfter: "IsBefore",
  IsCoevalWith: "IsCoevalWith",
  IsNextTo: "IsNextTo",
};
const RELATIONS = Object.keys(INVERSE_RELATIONS);

function uuids(value) {
  return String(value ?? "")
    .split("\n")
    .filter(Boolean);
}

function linkedUuids({ item, relation }) {
  return uuids(item[`Relation${relation}UUID`]);
}

function hasType({ item, type }) {
  return item.Type === type || item.Subtype === type;
}

const reverseIndexes = new WeakMap();

// relation → uuid → items that point to it with the inverse relation.
function reverseIndex(itemsByUuid) {
  if (!reverseIndexes.has(itemsByUuid)) {
    const index = new Map(RELATIONS.map((relation) => [relation, new Map()]));
    itemsByUuid.forEach((item) =>
      RELATIONS.forEach((relation) =>
        linkedUuids({ item, relation }).forEach((uuid) => {
          const byUuid = index.get(INVERSE_RELATIONS[relation]);
          if (!byUuid.has(uuid)) {
            byUuid.set(uuid, []);
          }
          byUuid.get(uuid).push(item);
        }),
      ),
    );
    reverseIndexes.set(itemsByUuid, index);
  }
  return reverseIndexes.get(itemsByUuid);
}

function inverselyLinkedItems({ item, relation, itemsByUuid }) {
  return reverseIndex(itemsByUuid).get(relation).get(item.IdentifierUUID) ?? [];
}

function compareIdentifiers(a, b) {
  return String(a.Identifier ?? "").localeCompare(
    String(b.Identifier ?? ""),
    undefined,
    { numeric: true },
  );
}

function relatedItems({ item, relation, type, context }) {
  const itemsByUuid = context.itemsByUuid;
  if (!item || !itemsByUuid || !(relation in INVERSE_RELATIONS)) {
    return [];
  }
  const found = new Map();
  linkedUuids({ item, relation }).forEach((uuid) => {
    const linked = itemsByUuid.get(uuid);
    if (linked) {
      found.set(uuid, linked);
    }
  });
  inverselyLinkedItems({ item, relation, itemsByUuid }).forEach((linked) =>
    found.set(linked.IdentifierUUID, linked),
  );
  return [...found.values()]
    .filter((linked) => hasType({ item: linked, type }))
    .sort(compareIdentifiers);
}

function relationOptions({ items, context }) {
  const itemsByUuid = context.itemsByUuid;
  if (!itemsByUuid) {
    return [];
  }
  const found = new Set();
  items.forEach((item) =>
    RELATIONS.forEach((relation) => {
      const linkedItems = [
        ...linkedUuids({ item, relation }).map((uuid) => itemsByUuid.get(uuid)),
        ...inverselyLinkedItems({ item, relation, itemsByUuid }),
      ];
      linkedItems
        .filter((linked) => linked?.Type)
        .forEach((linked) => found.add(`${relation}.${linked.Type}`));
    }),
  );
  return [...found].sort().map((value) => {
    const [relation, type] = value.split(".");
    return { value, relation, type };
  });
}

export { relatedItems, relationOptions };
