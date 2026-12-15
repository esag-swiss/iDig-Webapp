import { withoutUndefinedFields } from "@/tests/builders/withoutUndefinedFields";

function itemBuilder(props = {}) {
  const {
    identifierUUID,
    identifier,
    title,
    note,
    trench,
    relationAttachments,
  } = {
    identifierUUID: "A",
    title: "before",
    ...props,
  };

  return {
    withIdentifierUUID(_identifierUUID) {
      return itemBuilder({ ...props, identifierUUID: _identifierUUID });
    },
    withIdentifier(_identifier) {
      return itemBuilder({ ...props, identifier: _identifier });
    },
    withTitle(_title) {
      return itemBuilder({ ...props, title: _title });
    },
    withNote(_note) {
      return itemBuilder({ ...props, note: _note });
    },
    withTrench(_trench) {
      return itemBuilder({ ...props, trench: _trench });
    },
    withRelationAttachments(_relationAttachments) {
      return itemBuilder({
        ...props,
        relationAttachments: _relationAttachments,
      });
    },
    build() {
      return withoutUndefinedFields({
        IdentifierUUID: identifierUUID,
        Identifier: identifier,
        Title: title,
        Note: note,
        Trench: trench,
        RelationAttachments: relationAttachments,
      });
    },
  };
}

export { itemBuilder };
