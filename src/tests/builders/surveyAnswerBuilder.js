import { withoutUndefinedFields } from "@/tests/builders/withoutUndefinedFields";

function surveyAnswerBuilder(props = {}) {
  const { version, surveys } = { version: "v2", surveys: [], ...props };

  return {
    withVersion(_version) {
      return surveyAnswerBuilder({ ...props, version: _version });
    },
    withSurveys(_surveys) {
      return surveyAnswerBuilder({ ...props, surveys: _surveys });
    },
    withoutSurveys() {
      return surveyAnswerBuilder({ ...props, surveys: undefined });
    },
    build() {
      return { data: withoutUndefinedFields({ version, surveys }) };
    },
  };
}

export { surveyAnswerBuilder };
