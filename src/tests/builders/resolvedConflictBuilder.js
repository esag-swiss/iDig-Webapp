import { itemBuilder } from "@/tests/builders/itemBuilder";

function resolvedConflictBuilder(props = {}) {
  const { id = "A", item = itemBuilder().build() } = props;

  return {
    withId(_id) {
      return resolvedConflictBuilder({ ...props, id: _id });
    },
    withItem(_item) {
      return resolvedConflictBuilder({ ...props, item: _item });
    },
    build() {
      return { id, item };
    },
  };
}

export { resolvedConflictBuilder };
