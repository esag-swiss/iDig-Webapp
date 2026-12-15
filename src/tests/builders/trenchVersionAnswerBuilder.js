function trenchVersionAnswerBuilder(props = {}) {
  const { versions = ["v1"] } = props;

  return {
    withVersions(_versions) {
      return trenchVersionAnswerBuilder({ ...props, versions: _versions });
    },
    build() {
      return { data: versions.map((version) => ({ version })) };
    },
  };
}

export { trenchVersionAnswerBuilder };
