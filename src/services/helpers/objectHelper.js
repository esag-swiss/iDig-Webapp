// Keeps the same object reference, so components already holding it see the new content.
function replaceObjectContent({ target, source }) {
  Object.keys(target).forEach((key) => delete target[key]);
  Object.assign(target, source);
}

export { replaceObjectContent };
