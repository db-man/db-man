# packages/components unit-test hardening plan

- Date: 2026-10-07
- Scope: `packages/components` (`@db-man/components`)
- Status: **Stage 0 / 1 / 1.5 / 2 / 3 / 4 / 5 — all stages done and accepted**

---

## Execution record

| Stage | Status | Result |
|---|---|---|
| 0 Scaffolding and measurement basis | ✅ done | Denominator 104 → 90 files; `*Demo` / `*.cy` / `*.t` / entry files excluded; `npm run test:coverage` added; CI gained a step that enforces coverage |
| 1 Revive disabled tests | ✅ done | 3 disabled files handled: 2 restored to `.test.tsx` and green after fixes; 1 converted to a jest test and the original `.cy.tsx` deleted |
| 1.5 Baseline + threshold | ✅ done | `coverageThreshold.global` = lines 31 / statements 30 / functions 24 / branches 25 |
| 2 Logic layer | ✅ done | All 8 target files met target (lowest 98.2%); lines 33.59% → **43.87%**; threshold raised in step to lines 41 / statements 41 / functions 34 / branches 34 |
| 3 ListPage in depth | ✅ done | `ListPage/index.tsx` lines 68.96% → **100%** (functions 100%, branches 90.62%), 5 → 25 tests; package overall 43.87% → **49.03%**; threshold raised to lines 47 / statements 46 / functions 40 / branches 40 |
| 4 Form component family | ✅ done | 13 new test files / 72 tests (FormValidations, StringFormField(Value), Select/RadioGroupFormField, both FieldWrappers, EditorBody 15 tests, RefTableLink(s), DistinctColumn, JsonEditor, a set of one-line-assertion small components); package lines 49.03% → **58.96%** (statements 58.38 / branches 55.18 / functions 53.54); threshold raised to lines 57 / statements 56 / functions 51 / branches 52 |
| 5 Write paths | ✅ done | All 6 target files covered: CreatePage(264) / UpdatePage(305) / SchemaPage(253) / CreateDb(141) / CreateTableForm(141) / DbConnections(215); 6 new test files / 48 tests; per-file line coverage 93.51%–100%; package overall 58.96% → **76.1%** (statements 75.25 / branches 64.91 / functions 68.11); threshold raised to lines 74 / statements 73 / functions 66 / branches 63 |

### release.sh decision (decided by the user, 2026-10-08)

The user decided release.sh **does** need a coverage check (rejecting the earlier suggestion that "CI is the only gate, release does not need it"): the test step in `packages/components/release.sh` now runs `CI=true npm run test:coverage`, so the threshold is enforced before publishing too.

### Coverage level over time (measured)

| Phase | Lines | Statements | Branches | Functions | Suites | Tests |
|---|---|---|---|---|---|---|
| Starting point | 16.33% | 15.96% | 13.87% | 13.64% | 14 passed / 1 skipped | 63 passed / 1 skipped |
| After Stage 0 (basis changed) | 17.02% | 16.60% | 14.08% | 14.37% | same | same |
| **After Stage 1** | **33.59%** | **32.93%** | **27.52%** | **26.77%** | **18 passed / 0 skipped** | **80 passed / 0 skipped** |
| **After Stage 2** | **43.87%** | **43.13%** | **36.74%** | **36.81%** | **22 passed / 0 skipped** | **175 passed / 0 skipped** |
| **After Stage 3** | **49.03%** | **48.56%** | **42.89%** | **42.51%** | **22 passed / 0 skipped** | **195 passed / 0 skipped** |
| **After Stage 4** | **58.96%** | **58.38%** | **55.18%** | **53.54%** | **35 passed / 0 skipped** | **267 passed / 0 skipped** |
| **After Stage 5** | **76.10%** | **75.25%** | **64.91%** | **68.11%** | **41 passed / 0 skipped** | **315 passed / 0 skipped** |

### Acceptance evidence (Stage 0 / 1)

- Anti-fragility spot check 4/4: broke, one at a time, `ListPage`'s failure message, the duplicate-primary-key warning, `DbTablePage`'s 404 branch, and the branch in `SettingSwitch` that writes localStorage → the matching tests **all went red**; all green again after reverting
- The threshold really is enforced: raised `lines` to 99 temporarily and jest reported `"global" coverage threshold for statements (30%) not met: 0.43%` → proof the threshold is actually checked (not a no-op)
- Types: `tsc --noEmit` (reusing `tsconfig.json`) clean — this must hold, because `build.sh` runs `tsc`
- The 3 production files used for the spot check were restored byte for byte; `git status` confirms no leftover changes

### Acceptance evidence (Stage 2)

Per-file measurement (`coverage/coverage-summary.json`, line coverage):

| File | Starting | Now | Target | |
|---|---|---|---|---|
| `src/components/EditorBody/helpers.ts` | 32.4% | **100%** | ≥90% | ✅ |
| `src/pages/Settings/helpers.ts` | 5.9% | **98.5%** | ≥80% | ✅ |
| `src/pages/DbTablePage/ListPage/helpers.ts` | 46.6% | **100%** | ≥90% | ✅ |
| `src/utils.ts` | 23.8% | **100%** | ≥80% | ✅ |
| `src/dbs.ts` | 45% | **100%** | ≥80% | ✅ |
| `src/utils/indexedDBHelpers.ts` | 0% | **100%** | ≥70% | ✅ |
| `src/components/EditableTable/index.tsx` | 29% | **98.2%** | ≥70% | ✅ |
| `src/components/EditableTable/EditableCell.tsx` | 64% | **100%** | ≥70% | ✅ |

- Threshold raised in step to lines 41 / statements 41 / functions 34 / branches 34 (floor the new level, then subtract 2 points); after the change **re-ran the full suite and confirmed it passes** (EXIT=0)
- Types: `tsc` still clean (4 new test files, 1 rewritten)

### Acceptance evidence (Stage 3)

Single-file measurement of `ListPage/index.tsx` (`coverage/coverage-final.json`):

| Metric | Starting | Now |
|---|---|---|
| Lines | 68.96% | **100%** |
| Functions | 71.05% | **100%** |
| Statements | 67.94% | **98.71%** |
| Branches | 42.18% | **90.62%** |

Test count 5 → 25. Every remaining branch gap, checked one by one, **is unreachable by construction**; no tests were written to pad the number:

| Line | Code | Why unreachable |
|---|---|---|
| 189 / 190 / 211 / 212 | the `\|\|` fallback in `pagination.current \|\| defaultPage` | antd's `Pagination` and `ImageCardTable`'s `onChange` always pass a number, so `current` / `pageSize` are never falsy |
| 245 / 261 | `if (!rows) return null;` | `renderTable()` is only called when `rows` is non-empty (`index.tsx:420` already does `if (!rows) return null` first) |

- Anti-fragility spot check 6/6: broke, one at a time, ① the `contentTableName !== tableName` guard, ② the `STRING_ARRAY` check in `hasVal`, ③ the return condition of the duplicate-primary-key warning, ④ the last-page message, ⑤ the `case ImageView:` branch, ⑥ removed the effect that fetches twice (checked against `fetches the rows twice on mount`) → the matching tests **all went red**
- **The spot-check process itself threw two false signals, both corrected**:
  1. In the first round one `sed` **failed silently** because its pattern contained `||` and collided with the `|` delimiter, so that conclusion was void → switched to `@` as the delimiter and ran `grep` after patching to confirm the change had actually landed
  2. In the first round the `re-fetches and hides the old rows` test **still passed** with the guard broken — it verifies the user-visible result (old rows do not linger), and what actually keeps the old rows out is the `loading` state, not that guard. So `hides the rows while the context points at a different table` was **added**, advancing the context without triggering a re-fetch, which really isolates that guard (spot check 6 confirmed broken code turns it red)
- Production files restored byte for byte, `md5` matches (`5a60374e450719642c1460ffa5aabad0`)
- Threshold raised to lines 47 / statements 46 / functions 40 / branches 40, **re-ran the full suite and confirmed it passes** (EXIT=0)
- Types: `tsc` clean

### Acceptance evidence (Stage 4)

- Full `--coverage`: 35 suites / **all 267 tests pass**; package lines **58.96%** / statements 58.38% / branches 55.18% / functions 53.54%
- Threshold raised to lines 57 / statements 56 / functions 51 / branches 52, **re-ran the full suite and confirmed it passes**
- Types: `tsc` (`-p tsconfig.json`, with an equivalent workaround for the `emitDeclarationOnly` conflict) is **clean** for `src/`; the pre-existing errors in node_modules and the babel output (`es/`, `lib/`) are unrelated to this change
- Anti-fragility spot check 4/4: ① inverted the whitespace-warning condition for the `EditorBody` primary key → `warns when the primary key value contains whitespace` went red; ② inverted `StringFormField`'s split-table branch → the duplicate-primary-key warning / skip-duplicate-check / file-name-too-long tests went red, 3 in all. After breaking the code, 4 failures, all landing on the matching semantic tests
- **The 2 production files used for the spot check were restored byte for byte** (md5 unchanged before and after: `2f43de…` / `63fef6…`), `git status` confirms nothing left over

### Acceptance evidence (Stage 5)

Per-file measurement (`--coverageReporters=json-summary`, running only Stage 5's 6 suites):

| File | Lines | Statements | Functions | Branches |
|---|---|---|---|---|
| `SchemaPage.tsx` | **100%** | 100% | 94.11% | 92.85% |
| `CreateDb/index.tsx` | 96.55% | 96.66% | 85.71% | 60% |
| `CreateTable/CreateTableForm.tsx` | 96.55% | 96.66% | 85.71% | 60% |
| `Settings/DbConnections.tsx` | 96.49% | 95.00% | 94.11% | 66.66% |
| `CreatePage.tsx` | 96.29% | 96.29% | 93.33% | 83.33% |
| `UpdatePage/index.tsx` | 93.51% | 93.63% | 94.73% | **100%** |

- Full `--coverage`: 41 suites / **all 315 tests pass**; package lines **76.1%** / statements 75.25% / branches 64.91% / functions 68.11%
- Threshold raised to lines 74 / statements 73 / functions 66 / branches 63, **re-ran the full suite and confirmed it passes**
- Types: `tsc` clean for `src/` (fixed 3 type errors in the new tests: `NodeList` spread needs `Array.from`; `jest.fn` needs an explicit blob parameter)
- Anti-fragility spot check 9/9: ① inverted the split-table test in `UpdatePage.handleDelete` → the delete-record / delete-not-supported tests went red, 2 in all; ② inverted `if (!isSplitTable())` in `CreatePage.getData` → 7 tests went red, the mount-fetches-the-whole-table one among them. 9 failures in total, all landing on the matching semantic tests
- The 2 production files used for the spot check were restored byte for byte (md5 unchanged: `2a4c33…` / `d93512…`), `git status` confirms nothing left over

**Note for whoever picks this up next**: both write pages render the form with the real `EditorBody` and inject a `githubDb` stub through `PageContext`, so there is no need to mock the `@db-man/github` module; `CreateDb` / `CreateTableForm` have exactly one external side effect, `reloadDbsSchemaAsync`, handled with `jest.mock('./helpers')`; `DbConnections`' `storage` is a prop already — inject a stub directly.

---

## 0. Goal

Push `packages/components` from "the logic layer is tested, the view layer is basically left bare" to "the critical paths have a regression net and coverage cannot regress".

Current measured level (`CI=true npx react-scripts test --coverage --watchAll=false`):

| Metric | Value |
|---|---|
| Line coverage | 16.3% (300/1836) |
| Branch coverage | 13.9% |
| Function coverage | 13.6% |
| Test suites | 14 passed / 1 skipped, 63 tests in all |
| Source files under `src` | 105 (non-test) |

Split by domain:

| Area | Line coverage | Files with code | Of which 0 coverage |
|---|---|---|---|
| Pure logic/utils (ddRender, the various `helpers.ts`, searchUtils, utils, hooks) | 49.1% (159/324) | — | — |
| `src/components/**` | 13.4% (80/598) | 45 | 33 |
| `src/pages/**` | 11.9% (113/952) | 30 | 20 |
| `src/layout/**` | 4.8% (3/63) | 8 | 7 |

> These numbers are measured in this pass, not estimated. One run takes about 90 seconds.

---

## 1. Root cause (measured, not guessed)

Before hardening anything you have to understand why the view layer sits at 0%. It is not "no tests were written" — it is **the test scaffolding lacks the capability**.

### 1.1 jsdom lacks the shims antd requires

`src/setupTests.ts` currently mocks only `localStorage` — no `window.matchMedia`, no `ResizeObserver`.

Measured evidence: drop `<ListPage>` into jsdom and it throws outright

```
TypeError: window.matchMedia is not a function
    at antd/lib/_util/responsiveObserver.js:93:30
    at Object.register (responsiveObserver.js:83)
    at antd/lib/grid/row.js:93:38        // <Row>'s useEffect
```

Corroboration: **across the repo's 14 test files, not one imports antd** (`grep -rln "from 'antd'" src/ --include="*.test.*"` is empty). The only file that did import antd, `Settings/index.test.jsx`, renders a shell component and only runs if `matchMedia` is defined ad hoc inside `it()`.

### 1.2 CRA's `resetMocks: true` silently wipes mocks

`node_modules/react-scripts/scripts/utils/createJestConfig.js:68` sets `resetMocks: true`. Its behaviour is to **reset every mock before each test runs**.

Consequence: `jest.fn().mockImplementation(...)` / `.mockResolvedValue(...)` written at **module scope** is empty by the time a test runs — the call returns `undefined`, and the error message points nowhere near the mock.

This explains a convention in the repo that looks strange — all four `matchMedia` definitions are stuffed inside `it()`:
`Settings/index.test.jsx`, `ListPage/index.test.tsx`, `AppRoutes.t.tsx`, `DbTablePage.t.tsx`.

I hit it twice in a row while writing the probe:
- 1st time: the module-scope `matchMedia` mock was wiped → `cannot read 'addListener' of undefined`
- 2nd time: the module-scope `getTableRows.mockResolvedValue({content})` was wiped → the component got no data and fell into the catch, rendering the error Alert

Once the mocks moved inside the tests, the probe passed immediately.

### 1.3 The coverage basis counts things that should never be in the denominator

The default at `createJestConfig.js:28` is `collectCoverageFrom: ['src/**/*.{js,jsx,ts,tsx}', '!src/**/*.d.ts']` — it filters by extension only, with no notion of a file's role. So all of these land in the denominator:

| Category | Example | Problem |
|---|---|---|
| Pure demo files (about 10) | `MultiLineInputBoxDemo.tsx`, `PhotoListDemo.tsx`, `RadioGroupFormFieldDemo.tsx` | Not product code; should not have tests |
| Disabled test files | `AppRoutes.t.tsx` (46 lines), `DbTablePage.t.tsx` (124 lines) | They are tests, yet counted as code under test at 0% |
| Cypress component tests | `SettingSwitch.cy.tsx` | jest never runs it, yet it is instrumented → an un-washable 0% stuck on the package |
| Entry/bootstrap files | `index.tsx`, `lib.ts`, `reportWebVitals.ts` | No assertion value |

### 1.4 The repo holds 3 deliberately disabled test files

This is the direct cause of the view layer's 0% — **they were written, then switched off**:

| File | How it was disabled | Content |
|---|---|---|
| `src/pages/DbTablePage/ListPage/index.test.tsx` | `describe.skip`; every assertion in its 121 lines is commented out | The only test that ever tried to cover the 506-line largest page |
| `src/pages/DbTablePage/DbTablePage.t.tsx` | Suffix changed to `.t.tsx`, which does not match CRA's `testMatch` (`src/**/*.{spec,test}.{js,jsx,ts,tsx}`) → jest never runs it | `describe.skip` |
| `src/layout/AppRoutes.t.tsx` | Same, plus `/* istanbul ignore file */` on the first line | 46 lines of real tests (using MemoryRouter) |

Why they were disabled is no longer recoverable: `git log --follow` shows all of them come from the same `855c7a0 init` commit (the repo history was flattened).

### 1.5 A coverage threshold would not take effect even if configured

`packages/components/package.json`'s `test` script is `CI=true npm run test-cra` → `react-scripts test`, **without `--coverage`**.

Without `--coverage` jest does not collect coverage at all, so there is nothing for `coverageThreshold` to validate. "Configure a threshold to stop regressions" therefore requires changing the script and CI together; adding only the config is a no-op.

### 1.6 Probe: the view layer is testable

I wrote a one-off probe (since deleted, working tree clean); after adding the three shims `matchMedia` / `ResizeObserver` / `scrollTo` and moving the mocks inside the tests:

```
PASS src/__probe__/listpage.probe.test.tsx
    ✓ should render row data
```

`<ListPage>` renders the antd table and its row data normally; the assertion passes. **Conclusion: what was missing is scaffolding, not ability.**

Also, every page gets `githubDb` through `PageContext` / `CommonPageContext` (confirmed: `CreatePage`, `SchemaPage`, `UpdatePage`, `CreateDb`, `CreateTableForm` all do `useContext` + `githubDb?.xxx()`), so the mock strategy is **inject a stub object**; there is no need to mock the whole `@db-man/github` module. That cuts the cost of the later tests sharply.

---

## 2. Scope options compared

| | Option A (minimal) | **Option B (recommended)** | Option C (aggressive) |
|---|---|---|---|
| Content | Fix the environment + fix the basis + revive ListPage | A + fill in the logic layer + revive every disabled test + threshold to stop regressions | B + the form component family + the three write pages |
| Projected line coverage | ~22–25% | ~33–38% | ~55–65% |
| Relative effort | 1 short PR | 3–4 PRs | 8+ PRs, needs scheduling |
| Regressions it stops | ListPage rendering | + data filtering/sorting, schema validation, editor field validation | + the write paths for creating a table / updating a record / deleting a record |
| Main risk | fixing only the basis gets misread as "coverage went up" when the denominator just shrank | requires refusing to write empty assertions, otherwise the numbers inflate | the write paths have a large mock surface; easy to end up testing an "implementation snapshot" |

**Option B is recommended**, because: Stage 0 is pure gain (skip it and every later view test re-hits the same traps); Stage 1 recovers existing work at near-zero cost; Stage 2 is pure functions, the lowest unit cost and the highest regression value; Option C's write paths are worth doing but should be scheduled separately, not swept up in one go.

---

## 3. Staged execution

### Stage 0 — Scaffolding and measurement basis (must come first; prerequisite for every later stage)

**0.1 Add the shims to `src/setupTests.ts`**

Hard constraint: **use a plain function, not `jest.fn()`** — `jest.fn()` gets wiped by `resetMocks: true`, which is the same as not writing it (see §1.2).

```ts
// antd needs matchMedia; jsdom does not implement it.
// MUST be a plain function, NOT jest.fn(): CRA sets `resetMocks: true`,
// which would wipe a module-scope mock before every test.
const noop = () => {};

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: noop,
    removeListener: noop,
    addEventListener: noop,
    removeEventListener: noop,
    dispatchEvent: () => false,
  }),
});

// antd Table / Segmented use ResizeObserver; jsdom does not implement it.
(window as any).ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// jsdom throws "Not implemented: window.scrollTo"
window.scrollTo = noop as any;
```

**0.2 Fix the jest config in `packages/components/package.json`**

CRA whitelists the jest keys you may override in `package.json` (`createJestConfig.js:74-92`); both `collectCoverageFrom` and `coverageThreshold` are on it.

```json
"jest": {
  "collectCoverageFrom": [
    "src/**/*.{js,jsx,ts,tsx}",
    "!src/**/*.d.ts",
    "!src/**/*Demo.{js,jsx,ts,tsx}",
    "!src/**/*.cy.{js,jsx,ts,tsx}",
    "!src/**/*.t.{js,jsx,ts,tsx}",
    "!src/index.tsx",
    "!src/lib.ts",
    "!src/reportWebVitals.ts",
    "!src/react-app-env.d.ts",
    "!src/example/**",
    "!src/pages/demos/**"
  ]
}
```

Do **not** add `coverageThreshold` yet. Stage 0 changes the denominator, so the old 16.3% baseline is void immediately; re-measure first, then fill it in (see 0.4).

**0.3 Make coverage actually be collected**

Add a script to `package.json`:

```json
"test:coverage": "CI=true react-scripts test --coverage"
```

Change the `Run tests` step in `.github/workflows/test.yml` to run `npm run test:coverage -w packages/components` (or add a matching aggregate script at the root). Without this change the threshold is never checked.

**0.4 Re-measure the baseline and fill in the threshold**

Run `npm run test:coverage -w packages/components`, take the percentage **under the new basis**, **floor it and subtract 2 points**, and write that into `coverageThreshold.global`.

**Deliverables**: the changed `setupTests.ts`, `package.json`, `.github/workflows/test.yml`

**Acceptance**:
- `npm run test:coverage -w packages/components` all green
- `*Demo.tsx`, `*.cy.tsx`, `*.t.tsx` no longer appear in the coverage table
- one CI run is green
- record the new baseline numbers (in this file's "Baseline" section or the PR description)

---

### Stage 1 — Revive the 3 disabled tests (cheapest; recover existing work first)

> **What actually landed** (2026-10-07):
> - `ListPage/index.test.tsx`: `describe.skip` removed, all 5 tests green (loading / successful render / failure Alert / duplicate-primary-key warning / invalid-row warning / filtering). The giant `githubDb` stub in the original file was trimmed down to just `getTableRows`, because `ListPage` uses only that one method.
> - `AppRoutes.t.tsx` → `AppRoutes.test.tsx`: the **key fix** is that it must be wrapped in `AppContext.Provider` — `PageLayout` calls `useAppContext()`, and without a Provider it throws, which is the real reason it was disabled. The assertion also changed from "Failed to get dbs from localStorage" to the actual `NotFound` (`dbs` is `{}` — truthy — so that guard never fires).
> - `DbTablePage.t.tsx` → `DbTablePage.test.tsx`: the original fixture used a **stale schema shape** (`{iam: [{...}]}` array), which does not match the `{iam: {tables: [...]}}` that `src/dbs.ts` expects, so it was "accidentally testing No columns"; replaced with the correct shape. In the `jest.mock('@db-man/github')` factory you **must use a plain class, not `jest.fn()`** (otherwise `resetMocks` blanks it to `undefined` and `useRef(new GithubDb(...))` crashes outright).
> - `SettingSwitch.cy.tsx`: converted to the jest test `SettingSwitch.test.tsx` and the original deleted. Reason: `.github/workflows/cypress.yml` runs e2e only (no `--component`), so this component spec **never ran in CI at all**; keeping it was dead weight.
> - `!src/**/*.t.{js,jsx,ts,tsx}` was removed from `collectCoverageFrom`, so nobody can "silently disable" tests by changing a suffix again.

**1.1 `src/pages/DbTablePage/ListPage/index.test.tsx`**
- remove `describe.skip`, uncomment the commented-out assertions
- the `mockResolvedValue` for `getTableRows` must go in `beforeEach` (§1.2)
- delete the `matchMedia` defined inline in the test (Stage 0's setupTests provides it)
- assert with `await screen.findByText(...)`, not the synchronous `getByText`

**1.2 `src/layout/AppRoutes.t.tsx` → `AppRoutes.test.tsx`**
- rename the suffix back so `testMatch` picks it up
- delete the `/* istanbul ignore file */` on the first line
- delete the internal `matchMedia` definition; setupTests provides it
- note it uses `MemoryRouter` (a better fit than `BrowserRouter` — keep it)

**1.3 `src/pages/DbTablePage/DbTablePage.t.tsx` → `DbTablePage.test.tsx`**
- judge whether the contents under `describe.skip` can be saved. If not, **delete the file outright**; do not leave an empty-shell test.

**1.4 `src/pages/Settings/SettingSwitch.cy.tsx`**
- it is a Cypress component test; jest never runs it. One `cy.mount` call, zero assertions.
- pick one: add assertions and keep it on the Cypress channel, or delete it. It may not stay in jest's coverage as a placeholder.

**Acceptance**: these 4 files either actually run or get deleted. **No in-between state where they exist but are skipped.**

---

### Stage 2 — Fill in the logic layer (pure functions, lowest unit cost)

| File | Current line coverage | Target | What to test |
|---|---|---|---|
| `src/components/EditorBody/helpers.ts` | 32.4% | ≥90% | `validatePrimaryKey` (hit / miss), `isType` (string form, array form, `WithPreview`), `getFormInitialValues` (RadioGroup takes `ui:createUpdatePage:enum[0]`; an existing value is not overwritten), `obj2str`/`str2obj`, `checkFieldValue` (primary key over 255; non-primary keys are not validated) |
| `src/pages/Settings/helpers.ts` | 5.9% | ≥80% | `validateDbsSchame` (one test per missing-field class, six of them), `saveConnectionToLocalStorage`, `loadDbsSchemaAsync` (including the 404 → custom-error branch), the four early returns of `reloadDbsSchemaAsync` (`getDbsCfg` throws / `repoPath` missing / `dbModes` missing / schema invalid) |
| `src/pages/DbTablePage/ListPage/helpers.ts` | 46.6% | ≥90% | `getInitialFilter` (URL `filter` param, bad JSON falls into catch), `updateUrl` (the two branches: object value and string value), the three states of `getColumnSortOrder`, ascending and descending in `getSortedData`, `findDuplicates`, `getFilteredData` (the short-circuit when every filter is empty returns the original array) |
| `src/utils.ts` | 23.8% | ≥80% | `errMsg` and other pure functions |
| `src/dbs.ts` | 45% | ≥80% | — |
| `src/utils/indexedDBHelpers.ts` | 0% | ≥70% | note jsdom has no `indexedDB`; needs `fake-indexeddb`, or the pure logic extracted and tested on its own |
| `src/components/EditableTable/index.tsx` + `EditableCell.tsx` | 29% / 64% | ≥70% | add row / change value / save / invalid input |

**Special note on `Settings/helpers.ts`**: `reloadDbsSchemaAsync` does `new Github({...})` inline — **no way to inject** — so `jest.mock('@db-man/github')` is mandatory. There is a pattern in the repo to copy — `src/pages/DbTablePage/UpdatePage/helpers.test.ts:5-9`.

Handle the trailing `setTimeout(() => window.location.reload(), 3000)` with `jest.useFakeTimers()`, and mock out `window.location.reload` (jsdom's reload reports not implemented).

**Acceptance**: the files in the table meet their line-coverage targets; assertions target behaviour (input → output), not snapshots.

#### Stage 2 execution record (done)

| File | Test file | Tests | How it was actually done |
|---|---|---|---|
| `EditorBody/helpers.ts` | `EditorBody/helpers.test.ts` (the original had only 2 tests; topped up in place) | 25 | pure functions straight through; `checkFieldValue` gained the 250/251-character boundary |
| `ListPage/helpers.ts` | `ListPage/helpers.test.ts` (6 existing tests, extended to 29) | 29 | URL cases change the address with `window.history.pushState`, then assert; also covered `getInitialSorterFromUrl`, which the plan had missed |
| `Settings/helpers.ts` | `Settings/helpers.test.ts` (new) | 15 | `jest.mock('@db-man/github')` stubs the `Github` constructor; `jest.mock('../../utils')` stubs `errMsg` so the error path is quiet and countable; `messageApi` is a stub object; `jest.useFakeTimers()` swallows the reload 3 seconds out |
| `utils.ts` | `utils.test.js` (1 existing test, extended to 7) | 7 | `downloadImage` needs `fetch` / `Headers` / `URL.createObjectURL` and jsdom has none of the three → stub them in the test, and spy `HTMLAnchorElement.prototype.click` to read the `download` attribute |
| `dbs.ts` | `dbs.test.ts` (new) | 13 | write `localStorage` directly, then call |
| `utils/indexedDBHelpers.ts` | `indexedDBHelpers.test.ts` (new) | 6 | **did not pull in `fake-indexeddb`**; these three functions are essentially a "callback API → Promise" adapter layer, so hand-built request objects that fire `onsuccess` / `onerror` by hand are enough — and no new dependency |
| `EditableTable` | `EditableTable/index.test.tsx` (new) | 9 | real interaction through RTL: add row / fill value / save / required-field validation / cancel / delete (clicking confirm on the Popconfirm); `getColumns` copies the real caller's `onCell` form |

Key finding: `validateDbsSchame` inside `reloadDbsSchemaAsync` **is not exported**, so it cannot be unit-tested directly. It is verified through the full `reloadDbsSchemaAsync` path instead (feed it a defective schema, assert the save is refused) — the cost is that every test has to lay its mocks down again. That is cheaper than moving production code's export boundary just to make it easier to test (§4 rule 6).

---

### Stage 3 — Actually test ListPage (largest single file in the package, 506 lines)

Using the pattern the probe validated:

```tsx
render(
  <BrowserRouter>
    <PageContext.Provider value={{ ...context, githubDb: { getTableRows: stub } as any }}>
      <ListPage tableName="users" />
    </PageContext.Provider>
  </BrowserRouter>
);
```

Behaviour to cover (all real branches, not padding):

- loading state: `Loading db-man/users ...`
- success: row data rendered into the antd Table
- failure: `getTableRows` rejects → the error Alert with `Failed to get data: ...` (`index.tsx:237-240`)
- duplicate-primary-key warning `alertDuplicatedRowKey` (`index.tsx:244-257`)
- missing-primary-key warning `alertTableDataInvalid` (`index.tsx:259-283`)
- `renderTable()` returns null when `contentTableName !== tableName` (`index.tsx:394`)
- switching between the three views: Table / Image / Random
- filtering: change the Input → the result set changes
- sorting: `handleTableChange` → `setSorter`
- left/right arrow keys to page: `ArrowRight` / `ArrowLeft`, including the first/last boundary (`This is the last page!`)
- `AbortController.abort()` on unmount

**Pitfalls** (judgements made at planning time, revised after measuring):
- `debounce(updateUrl, 500)` is module-level — the plan said "advance 500ms with fake timers", but **that path was not used after measuring**: mixing fake timers with RTL's `waitFor` means sprinkling `advanceTimers` everywhere, which is more fragile. Instead `jest.mock('lodash.debounce')` shortens this module-level debounce's wait to 20ms, keeping the real `updateUrl` and the real `window.location` — it just runs fast. Assertions land on the **URL** (`window.location.search` contains `page=2` / `filter=...` / `sorter=...`), which is stronger than asserting on a mock
- `window.scrollTo` is already handled by the Stage 0 shim

**Target**: `ListPage/index.tsx` line coverage **≥60%**.

**Result (done)**: line coverage **100%** (functions 100%, statements 98.71%, branches 90.62%), 5 → 24 tests. Target exceeded.

Behaviour covered (one test each):

| Test | Branches covered |
|---|---|
| Shows `Loading iam/users ...` while loading | `index.tsx:83, 228, 418` |
| Renders row data on success | main path |
| Renders the error Alert on failure | `index.tsx:237-240` |
| Duplicate-primary-key warning | `alertDuplicatedRowKey` (244-257) |
| Missing-primary-key warning | `alertTableDataInvalid` (259-283) |
| The filter box changes the result set | `handleFilterChange` (172-182) |
| Sorts by the sorter read from the URL / falls back to createdAt descending when there is no sorter | `index.tsx:109-112`, `getColumnSortOrder` |
| Columns with `type:listPage: "HIDE"` are filtered out | `index.tsx:294` |
| Per-row Update / Detail links (including `encodeURIComponent`) | `index.tsx:357-387` |
| Popover and Ref Table link for a `referenceTable` column | `index.tsx:312-337` |
| No Popover when a `STRING_ARRAY` column is empty | `index.tsx:314-320` |
| Hides the old table's rows and re-fetches when `tableName` changes | `index.tsx:168-170` |
| Renders no table when the context points at another table (really isolates the `contentTableName` guard) | `index.tsx:394` |
| Switches to Image View and pages (`handleCardTableChange`) | `index.tsx:210-218, 425-438` |
| Warns when Image View has no key column | `ImageCardTable`'s `!imgKey` branch |
| Renders nothing when the URL carries an unknown view | `index.tsx:448-449` (default branch) |
| Switches to Random View and changes pageSize (`handleRandomListChange`) | `index.tsx:220-225, 439-446` |
| Pages with the table paginator (`handleTableChange` paging branch) | `index.tsx:189-190, 197-206` |
| Clicks a column header to sort, clicks again to reverse (`handleTableChange` sort branch) | `index.tsx:191-196` |
| Left/right arrow keys page, with a first/last boundary message | `index.tsx:129-159` |
| Arrow keys do not page while the filter box has focus | `index.tsx:131-134` |
| Other keys do nothing | the else branch at `index.tsx:147` |
| Unknown column type falls back to rendering the raw value | `index.tsx:308-310, 313` |
| Fetches twice on mount (pins the existing defect, see §3.9.8) | `index.tsx:106-120, 168-170` |
| Aborts the in-flight request on unmount | `index.tsx:114-119` |

---

### Stage 4 — Form field component family (broadest reuse)

The batch currently at 0%: `StringFormField`, `StringFormFieldValue`, `TextAreaFormField`, `TextAreaFormFieldValue`, `SelectFormField`, `RadioGroupFormField`, `FieldWrapperForDetailPage`, `FieldWrapperForCreateUpdatePage`, `FormValidations`, `RefTableLink`, `RefTableLinks`, `DistinctColumn`, `ExternalLink`, `PresetsButtons`, `JsonEditor`, `Message`, `CommitSuccessMessage`, `GetPageBody/index.tsx`, `GetPageBody/Detail.tsx`, `EditorBody/index.tsx` (378 lines), `LeftSideMenu`, `NotFound`, `Warning`, `RandomList`, `PhotoList`.

**Priority order** (many call sites + carries branch logic first):

1. `FormValidations.tsx` (validation messages, wired straight into user-visible errors)
2. `StringFormField.tsx` / `StringFormFieldValue.tsx`
3. `SelectFormField.tsx` / `RadioGroupFormField.tsx`
4. `EditorBody/index.tsx` (378 lines, the backbone of the create/edit form)
5. `FieldWrapperForDetailPage.tsx` / `FieldWrapperForCreateUpdatePage.tsx`
6. `RefTableLink(s)`, `DistinctColumn`, `JsonEditor`
7. `NotFound` / `Warning` / `ExternalLink` / `CommitSuccessMessage` / `Message` (one-line assertion level; fill in along the way)
8. `GetPageBody/*`, `LeftSideMenu`, `RandomList`, `PhotoList`

**Explicitly not tested**: `*Demo.tsx` (Stage 0 already took them out of the denominator).

---

### Stage 5 — Page write paths (✅ done)

`CreatePage.tsx`(264), `UpdatePage/index.tsx`(305), `SchemaPage.tsx`(253), `CreateDb/index.tsx`(141), `CreateTable/CreateTableForm.tsx`(141), `Settings/DbConnections.tsx`(215).

These are the paths that **mutate user data/files** — the highest business value, and the highest cost:
- have to mock `updateTableFile` / `updateRecordFile` / `deleteRecordFile` / `createTableSchema`
- must distinguish the `split-table` and non-`split-table` branches (`isSplitTable()` reads `appModes`); both need coverage
- easy to overshoot into "a snapshot of the implementation"

Recommendation: do not mix this with Stage 0–4 in one PR.

**Result**: held to all three constraints above, one at a time — every write operation asserts on the **arguments** passed to `updateTableFile` / `updateRecordFile` / `deleteRecordFile` / `createDatabaseSchema` / `createTableSchema` (not on "was called"), the split-table and non-split-table branches each get their own set of tests in `CreatePage` / `UpdatePage`, and no render snapshot was written to pad coverage. 48 tests were added in fact; the cost matched the estimate.

---

## 3.9 Pre-existing production problems found along the way (**not changed this time**, needs a decision)

Writing the tests ran into 9 pre-existing problems (3.9.1–3.9.9). Per §4 rule 6 (do not change production behaviour in passing), this pass does **record only, fix nothing**. Fixing 3.9.1–3.9.3, and 3.9.6 / 3.9.7 / 3.9.9, is recommended as separate work.

### 3.9.1 jest cannot resolve `@uiw/react-json-view/light` (fixed)

`src/pages/DbTablePage/QueryPage.tsx` imports `@uiw/react-json-view/light` and `/dark`. Those two subpaths are **declared only in the package's `exports` field**, and the jest 27 that ships with react-scripts 5 **does not support the `exports` field** (webpack 5 does, so production is fine).

Consequence: any test that imports `pages.ts` (`DbTablePage`, `AppRoutes`, and so on) fails with "Test suite failed to run" and cannot start at all. This is one of the reasons those two tests were disabled.

Fixed with `jest.moduleNameMapper` pointing at `cjs/theme/*.js` (for object-form config CRA **merges** rather than overwrites, so it does not clobber the default CSS/alias mappings).

### 3.9.2 `DbTablePage` has two **unreachable guard branches**

```tsx
const columns = getColumns({ dbName, tableName });   // line 48: throws when dbName is missing
...
const errMsgs = [];
if (!dbName) { errMsgs.push('dbName is undefined!'); }        // never reached
if (primaryKey === null) { errMsgs.push('Primary key not found on table!'); }  // never reached
```

- `'dbName is undefined!'` is unreachable: `getColumns()` runs before it, and when `dbName` is empty or absent from the local schema it throws `TypeError: Cannot read properties of undefined (reading 'tables')` first
- `'Primary key not found on table!'` is unreachable: `getPrimaryKey()` returns an **empty string** when it finds nothing (`src/dbs.ts:51`), but the guard tests `=== null`

Impact: `DbTablePage` cannot render an error state for itself. Production does not crash because the parent route `Database.tsx` does `if (!selectedDb) return <NotFound name='db' />` first, so `Outlet` never renders. **That protection is implicit**; anything that renders `DbTablePage` without going through `Database` will crash.

### 3.9.3 The guard in `src/dbs.ts::getTablesByDbName` is ineffective

```ts
const keyVal = localStorage.getItem(LS_KEY_DBS_SCHEMA);
if (!keyVal) return [];                                  // guards "no schema"
const dbs2 = JSON.parse(...);
return dbs2[dbName].tables || [];                        // but does not guard "no such db in the schema"
```

It throws when `dbs2[dbName]` is undefined. Same root cause as 3.9.2.

### 3.9.4 `ListPage`'s "invalid rows" list is missing React keys

`src/pages/DbTablePage/ListPage/index.tsx:276-280`:

```tsx
{invalidRows.map((row) => (
  <div>          {/* ← no key */}
    {`idx:${row.rowIdx}`} {JSON.stringify(row.rowData)}
  </div>
))}
```

Every time the new tests render this branch, React reports "Each child in a list should have a unique `key` prop". A console warning only; no functional impact.

### 3.9.5 `SettingSwitch` forces a full page reload after toggling

`SettingSwitch.tsx` calls `window.location.reload()` directly in `onChange`. That is a design decision about behaviour (not a bug), but it forces any test covering the component to replace `window.location` (jsdom's `location.reload` is not configurable and cannot be spied on).

What this pass did is written in `SettingSwitch.test.tsx`: replace the whole `window.location` object.

### 3.9.6 The "missing columns" branch in `Settings/helpers.ts::validateDbsSchame` throws the moment it is entered (found in Stage 2)

```ts
if (!table.columns) {
  errors.push(`Missing table columns, tableName: ${table.name}, dbName:${dbName}`);
}
table.columns.forEach((column, colIndex) => { ... });   // ← throws here when columns is undefined
```

The guard collects the error, but then calls `table.columns.forEach` unconditionally, so a dbcfg.json whose table is missing the `columns` field never reaches that friendly message — it throws `TypeError` straight out of `reloadDbsSchemaAsync`.

Note `columns: []` (an empty array) does **not** trigger it — an empty array is truthy, so it enters `forEach` and does nothing. Only a genuinely missing field crashes.

A clearly labelled test pins the current behaviour (`Settings/helpers.test.ts` → `should throw instead of reporting a table without a columns field`). The fix is to wrap `forEach` in an `if (table.columns)`.

### 3.9.7 `EditableTable`'s "only one row editable" guard does not cover newly added rows (found in Stage 2)

```tsx
const handleAddRow = () => {
  ...
  setEditingKey(newData[newData.length - 1][rowKey] as string);   // a new row's rowKey is ''
};
...
<Button disabled={editingKey !== ''} onClick={handleAddRow}>Add</Button>
```

A new row's key is always `''`, and `''` happens to be the sentinel for "no row is being edited". So:

- after clicking Add, `editingKey` becomes `''`, `disabled={editingKey !== ''}` is false → **the Add button is not disabled; you can click repeatedly, and each click inserts another blank row**
- the Edit link beside it is not disabled either (`disabled={editingKey !== ''}`, also false)
- editing the new row itself only works because `isEditing(record) => record[rowKey] === editingKey` (`'' === ''`) — it works **by accident**

Two tests pin the status quo: one asserts "Add is disabled while an existing row is being edited" (the guard's positive path), one explicitly asserts "Add is still clickable after a row is added" and notes why. The fix is to give the sentinel a value that can never be a real key (for example `null`).

---

### 3.9.8 `ListPage` fires the same request twice on mount (found in Stage 3)

`ListPage` has two effects that both run on mount:

```tsx
useEffect(() => {
  getData(tableName);            // index.tsx:106-120, deps is []
  ...
}, []);

useEffect(() => {
  getData(props.tableName);      // index.tsx:168-170, deps is [props.tableName]
}, [props.tableName]);
```

Both effects' dependencies make them **each run once on first mount**, both with the same `tableName`, so entering the List page **issues two identical fetch requests**. Neither effect is wrong in itself (one handles mount, one handles later tableName changes); the problem is that their responsibilities overlap on mount.

Impact: one extra network request (wasted GitHub API quota). No correctness impact — both results are the same, and `setRows` uses whichever lands last.

An explicitly named test, `fetches the rows twice on mount`, pins the status quo (asserting `toHaveBeenCalledTimes(2)`), so whoever fixes this later gets a failing assertion to update. Fix: drop the effect at 168-170 and move `props.tableName` into the first effect's dependencies.

### 3.9.9 `SchemaPage` renders `selectOptions` as `[object Object]` (found in Stage 5)

In `SchemaPage.tsx`'s column definitions, the `ui:createUpdatePage:selectOptions` column renders with `cell.join(', ')`:

```tsx
render: (cell: string[]) => {
  if (!cell) return 'None';
  return cell.join(', ');
},
```

But the real type of `selectOptions` is `SelectProps['options']`, i.e. an **array of objects** (`[{label, value}]`). `Array.prototype.join` calls `toString()` on each element, and an object always gives `[object Object]`, so any schema configured with selectOptions shows `[object Object]` on the Schema page instead of `A, B`.

- Impact: display only, no data impact; but the Schema page is exactly the page where you "see what the schema looks like" — rendering it wrong removes the point of that column.
- In the same file, `ui:createUpdatePage:enum` (a genuine string array) uses the same form and is **correct**; the two cannot be changed together.
- This pass only records it: no test was written to pin `[object Object]` (that would freeze the defect into the spec). Fix: change that column's render to `cell.map((o) => o?.label ?? o?.value).join(', ')`.
- The two key names `tableProps` and `tableProperties` are also inconsistent between `DbColumn` and `SchemaPage` (`TABLE_COLUMN_KEYS` uses `tableProps`); that is left for the next decision too.

---

## 4. Hard rules (for the executor)

1. **Do not configure mocks with `jest.fn()` at module scope**. `resetMocks: true` wipes them. Put them in `beforeEach` or inside `it`. This is the easiest trap in this repo (§1.2).
2. **Do not write empty assertions**. `expect(screen.getByText('x')).toBeInTheDocument()` and its like stay green when the logic under test is broken — that is not a test. The test: **break the code under test, and the test must go red**.
3. **Do not write tests for `*Demo.tsx`**.
4. **Do not undo changes with `git checkout`** (the working tree often holds uncommitted work). To revert, restore the files by hand, one at a time.
5. **Do not leave `.skip` behind**. A disabled test is either revived or deleted; no in-between state.
6. **Do not change the behaviour of the production code under test in passing**. If a test genuinely needs production support (adding `data-testid`, say), list it separately and say so first — do not slip it in.
7. **Always run the `tsc` type check after writing**. `build.sh` ends with `tsc`, and the test files are in `tsconfig.json`'s `include`, so a type error in test code turns `npm run build` red. Command in §8.
8. **Aim DOM assertions at the element, not just the text**. On `ListPage`, `getByText('Name')` matches both the header cell and the filter label above the table, and the error only says "found multiple". Pick column headers out of `.ant-table-thead th` by element (see `clickColumnHeader`).
9. **When breaking code for a spot check, first confirm the patch actually took effect**. In Stage 3's first round one `sed` failed silently because its pattern contained `||` and collided with the `|` delimiter, so that spot check's result was void; also, "guard broken, test still green" exposed that **the test was too loose** (the real protection came from the loading state above, not the line that was changed). A spot check must distinguish "the patch did not apply" from "the test does not cover it".

---

## 5. Not doing

- No new test libraries. The existing `@testing-library/react@15` + `@testing-library/jest-dom@5` are enough — no msw / nock / vitest.
- No expanding Cypress into an E2E system. The status quo (2 e2e specs that need a real `CYPRESS_DBM_GH_TOKEN`) stays.
- No pointless refactoring for coverage.
- No chasing a particular percentage in one go. Get Stage 0–2 solid first.

---

## 6. Overall acceptance

Each Stage is accepted on its own:

1. `npm run test:coverage -w packages/components` all green
2. the Stage's target files meet their coverage targets
3. `coverageThreshold` does not go down
4. **Anti-fragility spot check**: pick 3 tests added in this Stage at random, break the matching production code temporarily, confirm the tests go red, then revert
   - during the check you must **first confirm the patch actually took effect** (`grep` it), otherwise "patch not applied" gets misread as "test does not cover it" (§4 rule 9)
   - after the check the production files must be **restored byte for byte and verified with `md5`**; not by `git checkout`

---

## 7. Risks and unknowns

| Risk | Description | Mitigation |
|---|---|---|
| Stage 0 changes the denominator | the old 16.3% baseline is void immediately; comparing it against the new threshold yields a wrong conclusion | 0.4 forces re-measurement before the threshold is filled in |
| Threshold is a dead letter | adding `coverageThreshold` without `--coverage` means jest collects no coverage and no check happens | 0.3 changes the script and CI together |
| fake timers conflict with `waitFor` | under fake timers `waitFor` does not advance time by default, so tests hang until timeout | **What was actually done: no fake timers at all.** Where a "module-level debounce" needs to be advanced, `jest.mock('lodash.debounce')` shortens the wait instead (Stage 3) |
| `Settings/helpers.ts` cannot be injected | `reloadDbsSchemaAsync` does `new Github(...)` internally | `jest.mock('@db-man/github')` is mandatory; copy `UpdatePage/helpers.test.ts` |
| jsdom has no `indexedDB` | `utils/indexedDBHelpers.ts` uses `indexedDB` directly | pull in `fake-indexeddb`, or extract the pure logic and test it separately (either one; confirm first) |
| split-table branch left uncovered | `appModes` containing `'split-table'` or not selects completely different write paths | in Stage 5 write each test as a pair (on / off) |
| empty assertions inflate the numbers | the most likely form of "false pass" | §4 rule 2 + the anti-fragility spot check in §6 rule 4 |
| the original intent of the disabled tests is lost | the 3 files come from the flattened `init` commit; `git log` cannot show why they were disabled | Stage 1 judges each one "revive or delete"; do not guess the reason |
| the `.t.tsx` naming convention | the repo used `.t.tsx` for "disabled test", easily misread by later readers as something else | Stage 1 already deleted both files and removed `!src/**/*.t.*` from `collectCoverageFrom` (keeping it would silently hide future `.t.tsx` files) |

### Risks resolved (as of Stage 3)

| Original risk | Current state |
|---|---|
| Stage 0 changes the denominator, old baseline void | Re-measured: 17.02% → 33.59% → 43.87% → **49.03%**; the threshold is set from the new number each time |
| Threshold is a dead letter (no `--coverage`) | Verified: raising the threshold temporarily does make jest report `threshold not met`; after Stage 3 raised it to 47/46/40/40 the full rerun was still green |
| jest cannot resolve the `@uiw/react-json-view` subpaths | Fixed with `moduleNameMapper` (§3.9.1) |
| a type error in test code turns `npm run build` red | Rule 7 added + a `tsc` check on every pass |
| jsdom has no `indexedDB` | Resolved, **with no new dependency**: hand-built request objects fire `onsuccess`/`onerror` directly (Stage 2) |
| fake timers conflict with `waitFor` | Resolved: Stage 2 kept the two apart in different files; Stage 3 went further, **no fake timers at all**, using `jest.mock('lodash.debounce')` to shorten the module-level debounce |
| empty assertions inflate the numbers | Caught again during the Stage 3 spot check: one test stayed green with the guard broken (the real protection came from the loading state above). Rewritten to really isolate that guard, re-checked, and confirmed red (§6 rule 4) |

---

## 8. Appendix: commands used for these measurements

```sh
cd packages/components

# full test run with coverage (about 100 seconds; enforces coverageThreshold)
npm run test:coverage

# without coverage (CI's npm test takes this path; faster)
npm run test

# one file only
CI=true npx react-scripts test --watchAll=false src/pages/Settings/helpers.test.ts

# interactive TDD (bypasses CI, watches)
npm run tdd
```

**Type check** (`build.sh` runs `tsc` at the end, and the test files are in `include`, so test code types must be clean). Note `tsconfig.json` sets `emitDeclarationOnly: true`, so `--noEmit` directly conflicts with it and needs a temporary override config:

```sh
cd packages/components
cat > tsconfig.tycheck.tmp.json <<'EOF'
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "declaration": false,
    "declarationMap": false,
    "emitDeclarationOnly": false,
    "noEmit": true
  }
}
EOF
npx tsc -p tsconfig.tycheck.tmp.json   # no output = clean
rm -f tsconfig.tycheck.tmp.json
```

Coverage artefacts live in `packages/components/coverage/`, already covered by `.gitignore` and `.npmignore` — they never reach the repo and never reach npm.

Note: `coverage/coverage-summary.json` is a leftover from **the last run that explicitly passed `--coverageReporters=json-summary`**. CRA's default reporters do not include `json-summary`, so `npm run test:coverage` **does not update it** — a programmatic check against it reads stale data (this pass hit that once). To read the numbers, use the text report.
