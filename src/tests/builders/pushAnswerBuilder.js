import { withoutUndefinedFields } from "@/tests/builders/withoutUndefinedFields";

function pushAnswerBuilder(props = {}) {
  const { status, version, updates, missing } = {
    status: "pushed",
    version: "v2",
    ...props,
  };

  return {
    withStatus(_status) {
      return pushAnswerBuilder({ ...props, status: _status });
    },
    withVersion(_version) {
      return pushAnswerBuilder({ ...props, version: _version });
    },
    withoutVersion() {
      return pushAnswerBuilder({ ...props, version: undefined });
    },
    withUpdates(_updates) {
      return pushAnswerBuilder({ ...props, updates: _updates });
    },
    withMissing(_missing) {
      return pushAnswerBuilder({ ...props, missing: _missing });
    },
    build() {
      return {
        data: withoutUndefinedFields({ status, version, updates, missing }),
      };
    },
  };
}

export { pushAnswerBuilder };
