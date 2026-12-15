# CLAUDE.md

Guidance for Claude Code (and any developer) working in this repository.

## What this project is

iDig webapp: a Vue 3 + Quasar web application to view and edit the data of an iDig server (trenches, items, relations, attachments), next to the iDig iPad app that archaeologists use on site. Both apps sync with the same server, so the webapp must write data the way the iPad app does.

## Commands

| Task | Command |
|---|---|
| Install | `npm install` |
| Dev server | `npm run dev` |
| Unit tests (watch) | `npm run test:unit` |
| Unit tests (once, as in review) | `npx vitest run` |
| Lint (check only) | `npx eslint .` |
| Lint and fix | `npm run lint` |
| Format check | `npx prettier --check --end-of-line auto src/` |
| Build | `npm run build` |

Before opening a pull request: `npx vitest run`, `npx eslint .` and `npm run build` must pass.

## Structure

- `src/components/` - Vue components. `The*` components are the main blocks of the screen (`TheMap`, `TheTable`, `TheItem`, `TheControl*`, `TheHeader*`, `TheExportTemplates`).
- `src/services/` - logic without UI: API client (`ApiClient.js`), sync (`pushSurveyService.js`), map layers, attachments, thumbnails, search.
- `src/services/export/` - Word, Excel and Markdown exports and their templates (`exportModel.js` builds the model, `docxExport.js`, `xlsxExport.js`, `markdownExport.js` write it).
- `src/services/helpers/` - small generic helpers by theme (`numberHelper.js`, `textHelper.js`, `trenchHelper.js`).
- `src/stores/` - Pinia stores (`app.js`, `data.js`).
- `src/locales/` - translations: `en`, `fr`, `de`, `el`, `it`.

## Code conventions

These apply to new code and to any function or component a change touches. They take precedence over the style of older code around it.

- **Parameters**: a function with more than one parameter takes a destructured object, so each call shows the role of each value: `clamp({ value, min: 0, max: 1 })`. Exception: a signature imposed by a library (sort comparator, Leaflet or Quasar callback).
- **Exports**: named exports only, no `export default`, except Vue components written with the Options API. In a service file, group all exports in one `export { ... }` block at the bottom.
- **Dead code**: an export used nowhere else is not exported. Code imported only by its own test is dead: remove it with its test.
- **Readability**: an operation that is not obvious at first reading goes into a function whose name says what it does, even a one-liner. Generic helpers go in `src/services/helpers/<theme>Helper.js`; reuse one before creating another (e.g. `clamp` from `numberHelper.js`).
- **Comments**: none by default. Names and small functions should explain the code. Comment only what the code cannot say: a special case whose reason is not visible, a workaround, something temporary. Always in English.
- **Vue components**:
  - new components use `<script setup>` (Composition API); existing Options API components may stay as they are;
  - style always in `<style scoped>`, with `:deep()` to reach a library's DOM;
  - one responsibility per component; new UI in an existing component goes into a dedicated child component;
  - a component used by a single parent is prefixed with the parent's full name (e.g. `TheMapNoCoordinatesToggle` is used only by `TheMap`).
- **Translations**: every new key is added to the five locale files (`en`, `fr`, `de`, `el`, `it`). English is the fallback, so a missing key shows English, not an error.
- **Formatting**: Prettier defaults, ESLint rules in `eslint.config.js` (attribute order, block order `template, script, style`, `curly`, no inline static styles).

## Tests

- Vitest, `jsdom` environment by default (`// @vitest-environment node` at the top of a file that needs Node).
- Test files go in a `__tests__` folder next to the tested code (`src/services/export/__tests__/exportModel.spec.js` for `src/services/export/exportModel.js`). Older specs that sit next to their file stay where they are.
- Structure: the first `describe` is the tested file name without extension, then one nested `describe` per tested function, and each `it` starts with `should`:

```js
describe("numberHelper", () => {
  describe("clamp", () => {
    it("should keep the value below the maximum", () => {
      // ...
    });
  });
});
```

- One `expect` per `it` when possible, so a failing test names the broken behaviour. Several `expect` are fine when they describe a single behaviour.
- Tests sharing a context are grouped in a `describe("when ...")` with the setup in `beforeEach`.
- Mocks are a sign that the logic should be split out: test the pure function instead. API calls in view tests are the exception.
- Component tests only for views and small reusable base components.
- Component tests select elements in the HTML with a `data-test` attribute (`wrapper.find('[data-test="patches-upload"]')`), never with a CSS class, a tag, a role, an icon name or a Quasar class: the markup and the styles can change without breaking the tests. Add the attribute to the component when it is missing; for a list, select the elements by `data-test` then filter them by their text.

## Workflow

1. One GitHub issue per need (templates in `.github/ISSUE_TEMPLATE/`: feature, bug, refactor), with the expected result in plain words and an example.
2. A branch created from the issue (`<issue number>-<title>`), based on `dev`.
3. A pull request to `dev`, following `.github/pull_request_template.md` (issue link, then why, how, what to take care of, packages added). It is reviewed before merge; nothing is merged without an approval.
4. Commit messages: Conventional Commits in English, one subject line (`feat(export): add a gallery layout`). Pull requests are squash-merged with the PR number.

`dev` is the default and only active branch; `master` is no longer used.

## Known pitfalls

- **Sync with the iPad app**: the server is shared with iDig on iPad. Data written by the webapp (attachments, relations, preferences, archived items) must follow the iPad app's format, or it may be lost or overwritten at the next iPad sync. Check how the iPad app stores a field before changing how the webapp writes it.
- **Photos**: a photo added in the webapp becomes a linked Image item, as on the iPad. HEIC photos are converted to JPEG at upload because most browsers cannot decode them.
- **Archived items**: read-only in the webapp. On the iPad, an archived item is a visitor item from another trench.
- **Export templates** are saved in the browser's `localStorage`; old layout names (`catalogue`, `listing`) are migrated on load, keep that migration when changing the format.
- **Windows line endings**: the repository is used on Windows with `core.autocrlf`; use `--end-of-line auto` when checking Prettier locally.
