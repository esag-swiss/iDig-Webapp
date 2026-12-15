import { itemBuilder } from "@/tests/builders/itemBuilder";
import { withoutUndefinedFields } from "@/tests/builders/withoutUndefinedFields";

function patchBuilder(props = {}) {
  const {
    id = "A",
    old = null,
    newItem = itemBuilder().build(),
    local,
  } = props;

  return {
    withId(_id) {
      return patchBuilder({ ...props, id: _id });
    },
    withOld(_old) {
      return patchBuilder({ ...props, old: _old });
    },
    withNew(_newItem) {
      return patchBuilder({ ...props, newItem: _newItem });
    },
    withLocal(_local) {
      return patchBuilder({ ...props, local: _local });
    },
    build() {
      return withoutUndefinedFields({ id, old, new: newItem, local });
    },
  };
}

export { patchBuilder };
