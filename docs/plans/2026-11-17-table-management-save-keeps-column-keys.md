# Fix: `/_management/:dbName/:tableName` backfills columns by `id` instead of rebuilding them

- Date: 2026-11-17
- Scope: `packages/components` only. **No change to `packages/github`**, so `./rebuild_github.sh` is **not** needed
- Status: **implemented and committed in `371f6b3`** (2026-11-17). Deviations and the measured result are in §9
- Approval: approved 2026-11-17
- Related: `docs/plans/2026-11-17-table-management-save-drops-column-keys.md` (the bug record: reproduction,
  evidence chain, live impact). That file is another plan's; this one points at it, it is not edited here
- Related: `docs/plans/2026-11-17-commit-confirm-diff-preview.md` — shipped as commit `141be4b` **after** this
  plan's first draft. Its gate changes two things here: §6.2 (already solved for us) and one test that must be
  fixed together with this change (§3)
- Line-number baseline: the working tree at 2026-11-17 23:25 (`141be4b`). Tests in this package sit next to
  the source, so any edit drifts these numbers — re-check with `grep -nE` before quoting a line
- Where: `packages/components/src/pages/TableManagement/`

---

## 0. Goal and non-goals

**Goal**: close the destructive bug where one click on "Save columns" drops every non-core column property,
and make "click Save without editing anything" produce no diff at all.

**Approach**: option 1 from the earlier comparison — **the core fix only**. The page still shows 5 columns;
extended properties are invisible but preserved verbatim.

**Non-goals** (each is deliberate, not an oversight):

- No visibility or editing for extended properties (those were options 2 / 3 / 4 in the comparison)
- No "skip the request when nothing changed" hardening — `useCommitGuard` already does it (§6.2)
- No property migration when a column's `id` is renamed (backfill is keyed on `id`; a renamed `id` is a new
  column — §6.1)
- No change to the shared `components/EditableTable`, and `TableRowType` stays as it is
- No change to `packages/github`'s write path, and no merge patch in the container (the rejected anti-pattern)

## 1. Why "backfill by `id`" is the only shape that works

The loss starts on the **read** side: `TableManagementEditableTable.tsx:15-25`
(`convertDbColumnToTableRowType`) compresses each column to 5 keys before rendering, and
`EditableTable`'s state never holds anything else afterwards. Therefore:

> At save time the only place that still has the extended properties is `defaultTableSchema.columns`.
> Rebuilding columns from `tableData` rows is a no-op no matter how careful the merge looks.

That is the root of every decision below, in particular "the base object comes from `originalById`" in §2.

## 2. Contract: `mergeColumns(original, rows)`

```ts
// packages/components/src/pages/TableManagement/helpers.ts
mergeColumns(original: types.DbColumn[], rows: TableRowType[]): types.DbColumn[]
```

Same convention as `pages/Settings/helpers.ts`: a pure function next to the page, no React, no antd.

**Eight invariants. Executors must not relax any of them:**

1. **Output order = `rows` order.** Item i corresponds to `rows[i]`; the row order decides the column order,
   as it does today. `convertDbColumnToTableRowType` preserves order, so an unedited save keeps the order.
2. **The base object is `originalById.get(row.id)`** (`Map` of `id` → original column). A miss means "new
   column" and the base is an empty object.
3. **Copy, never rebuild**: `const merged = { ...base }`. Every property outside the controlled keys —
   `ui:*`, `referenceTable`, `type:listPage`, `tableProps`, anything added in the future — rides along on
   that spread. **No whitelist, no enumeration.**
4. **Five controlled keys, not six**: `id` / `name` / `type` / `primary` / `description` (the columns with
   `editable: true` at `TableManagementEditableTable.tsx:41-80`). The bug doc's §6.2 says "these 6 fields";
   that is a typo. Treat 5 as authoritative.
5. **The 3 required keys (`id` / `name` / `type`) are written unconditionally** from the row, empty string
   included. The form already blocks empty values via `form:required` (`:46`, `:52`, `:58`), and "delete a
   column's `id`" is semantically "delete the column" — not this function's call to make. **Do not** `delete`
   these three: TypeScript rejects it ("operand of 'delete' must be optional") and the behaviour would
   overstep.
6. **`description`: write when it has a value, delete the key when empty.** `undefined` / `null` / `''` →
   `delete merged.description`. No `trim` (`'  '` counts as a value and is written as-is); this plan
   introduces no sanitising.
7. **`primary`: only `true` carries meaning.** `row.primary === true` → `merged.primary = true`; otherwise
   `delete merged.primary`. This settles both directions at once:
   - **No invented noise.** Row editing returns `false` for an unchecked checkbox
     (`EditableCell.tsx:34-37` renders a `Checkbox`, `EditableTable/index.tsx:101-110` merges
     `validateFields()` into the row), and the live data contains `"primary": false` **0 times** across
     `users` (12 columns) / `roles` (2) / `access_log` (5). Writing `false` through would add
     `"primary": false` to nearly every column on the first save, violating the bug doc's §6.2.
   - **Honours un-primary-ing a column.** Original `primary: true` + row `false` → the key is removed, which
     is exactly the user's intent and must not be blocked.
8. **No mutation of the inputs.** Nothing inside `original` is modified; every output item is a new object.
   Arrays such as `type:listPage` **share the reference** with the original schema (shallow copy) — allowed,
   as long as nobody writes to them.

**No extra cast is needed on the way out**: all five keys exist on `types.DbColumn`, and extended keys are
carried by `{...base}`, which the type system does not need to know about. The one remaining cast is `type`'s
`as types.DbColumnType`, matching `:34`.

**Recommended shape** (verified in §8, compiles under `tsc --noEmit`): two branches rather than one. An early
return for the "new column" case builds `{ id, name, type }` and conditionally adds `primary` / `description`;
the existing-column case copies `{ ...base }` and then assigns. A single path starting from
`const merged: types.DbColumn = base ? { ...base } : {}` needs a `{} as types.DbColumn` cast to satisfy the
required fields, so do not write it that way.

## 3. Landing points

| File | Action |
| --- | --- |
| `pages/TableManagement/helpers.ts` | **New**: `mergeColumns` (pure, no React / antd imports) |
| `pages/TableManagement/helpers.test.ts` | **New**: the cases in §4.3 |
| `pages/TableManagement/TableManagementEditableTable.tsx` | Two edits: drop `convertTableRowTypeToDbColumn` (`:28-38`, module-private, never exported, no external importer — confirmed by `grep -nE`); change `handleSaveColumns` (`:131-135`) to `columns: mergeColumns(defaultTableSchema.columns, tableData)` |
| `pages/TableManagement/TableManagementEditableTable.test.tsx` | **New**: the cases in §4.4 |
| `pages/TableManagement/TableManagementContainer.test.tsx` | **Fix one case** (`:63-95`): it asserts the pre-fix behaviour — it clicks Save with nothing edited and expects the confirmation dialog to list deletions. After this fix the diff is empty, the gate answers "No changes, nothing committed." and `updateDatabaseSchema` is never called, so the test fails. Make it edit a cell first. **Its own fixture comment (`:9-15`) predicted exactly this**: "once that bug is fixed this fixture will yield an empty diff and the test below has to edit a cell first" |

That last row is the one cross-plan item. It is a test in someone else's plan, but it encodes the bug's
behaviour, so it must move together with the fix — the alternative (leaving it red) is worse. Note it in the
commit message so the other plan's owner sees why their test changed.

> **2026-11-17 implemented, one deviation:** "make it edit a cell first" turned out to be the wrong mechanism.
> Editing a cell produces a *changed* entry only, so the gate shows no "This save will delete N properties"
> alert and no acknowledgement checkbox — three of that test's assertions would have to be dropped, and the
> destructive path it exists to cover would be gone. Instead the test now **deletes a column** before clicking
> Save: that keeps every assertion intact and still exercises the acknowledgement gate. A second case was added
> to the same file for the no-change path ("No changes, nothing committed."), which is the acceptance criterion
> this fix actually introduces.

**Left untouched**: `convertDbColumnToTableRowType` (still needed to feed the 5-column table),
`dbTableColumns`, `EditableTable` / `EditableCell`, `TableManagementContainer`'s gate wiring,
`packages/github`.

**Do not add a refetch.** After saving, the container only shows a success message
(`TableManagementContainer.tsx:89-108`) and never refreshes the local `dbSchema` (existing behaviour). Under
this plan that is harmless: the base object is only consulted for extended keys, while the fresh 5 values are
always in the rows. Adding a refresh would introduce loading races and is out of scope.

## 4. Tests

### 4.1 Commands

```sh
# Run from packages/components. Do NOT use `npm run test -- --testPathPattern=...`:
# the `test` script is `CI=true npm run test-cra`, and an argument appended to it is
# eaten by the inner `npm run` instead of reaching react-scripts. Measured on
# 2026-11-17: that form ran all 50 suites (30 s) instead of the 2 asked for.
cd packages/components
CI=true npx react-scripts test --watchAll=false --testPathPattern=TableManagement

# The shared component is unchanged, but its consumer is; pin the existing behaviour once
CI=true npx react-scripts test --watchAll=false --testPathPattern=EditableTable

# Type check (no dedicated script in this package; same invocation as the sibling plan)
npx tsc --noEmit --declaration false --declarationMap false --emitDeclarationOnly false
```

Run the relevant suites only, not the whole tree (CPU contention, see `AGENTS.md`). Measured here: the two
`tmpVerify*` suites together take 4.0 s, a single suite 2.4 s, the whole package 30 s.

### 4.2 Fixture (self-contained; values copied from the live `db-man/split-table-db` `iam/dbcfg.json`)

```json
[
  { "id": "userId", "name": "User ID", "type": "NUMBER", "primary": true,
    "description": "An unique user ID",
    "ui:listPage:isFilter": true,
    "ui:listPage:randomView": ["ImageLink", "{\"url\":\"{{record.photos.[0]}}\"}"] },
  { "id": "roleCode", "name": "Role Code", "type": "STRING",
    "description": "The role code of the user",
    "referenceTable": "roles",
    "ui:createUpdatePage:enum": ["maintainer", "developer"] },
  { "id": "personal_website_url", "name": "Personal Website URL", "type": "STRING",
    "type:listPage": ["Link", "{\"href\":\"{{{record.personal_website_url}}}\"}"] },
  { "id": "notes", "name": "Notes", "type": "STRING",
    "type:createUpdatePage": "TextArea", "type:listPage": "HIDE" }
]
```

### 4.3 `helpers.test.ts` (11 cases)

| # | Assertion |
| --- | --- |
| 1 | **Unedited save = byte-identical**: `JSON.stringify(mergeColumns(cols, toRows(cols)))` equals `JSON.stringify(cols)`, including key order |
| 2 | Change only `name`: every other key and value is unchanged **and** `Object.keys(col)` order matches the original |
| 3 | Extended keys survive: `referenceTable`, `ui:createUpdatePage:enum`, `ui:listPage:isFilter` all present |
| 4 | Array round-trip: `type:listPage: ["Link", "{...}"]` deep-equals the input (use the real handlebars string from the fixture) |
| 5 | `description` set to `''` → `'description' in col === false` (not `""`) |
| 6 | Original has no `description`, row carries `''` → the key is not created |
| 7 | `primary: false` with no `primary` in the original → key not written (use `roles` / `access_log` style columns) |
| 8 | Original `primary: true`, row `false` → the key is deleted |
| 9 | New column (`id` absent from the original) → only `id` / `name` / `type`; `description: ''` and `primary: false` both dropped |
| 10 | Delete one row → output has one fewer item, the remaining ones still carry their extended keys |
| 11 | No mutation: `JSON.stringify(original)` is unchanged after the call, and each output item `!==` its input item |

### 4.4 `TableManagementEditableTable.test.tsx` (3 cases)

1. **Regression lock**: render, change nothing, click `Save columns` — the callback's `columns` is
   byte-identical to `defaultTableSchema.columns`. This is the reproduction script from the bug doc §2,
   turned into an assertion.
2. Click a row's `Edit` → change the `name` input → click that row's `Save` → click `Save columns`: that
   row's extended keys are still there and the other rows are untouched.
3. The payload keeps table-level keys outside `columns` (e.g. `large: true`, which the live `users` table has).

**CRA / antd caveats** (all from `AGENTS.md` Gotchas): the first `tbody tr` is `.ant-table-measure-row`, so
count rows via `tr.ant-table-row`; `Edit` / `Save` are `Typography.Link`, so locate them with
`getAllByText('Edit')[i]` and the class `dbm-editable-table-save-link`; with `CI=true` the runner sets
`resetMocks: true`, so any `mockImplementation` belongs inside `it()` / `beforeEach()`.

## 5. Acceptance (mapped one-to-one onto the bug doc §6)

| Bug doc §6 | How this plan satisfies it | Gate |
| --- | --- | --- |
| 1. Unedited save = semantically equal | Invariants 1/2/3/5/6/7 together | helpers case 1 + component case 1, **byte** comparison, not `toEqual` |
| 2. Touch only what should change | `{...base}` spread keeps every unknown key; no whitelist | helpers cases 2, 3 |
| 3. Empty string = delete the key | Invariants 6, 7 | helpers cases 5, 6, 9 |
| 4. Array / object values round-trip | The value never enters `TableRowType`, so it is never rewritten | helpers cases 4, 11 (the "visible in the table" half is explicitly out, §6.3) |
| 5. Deleting a row removes only that column | Output is rebuilt per row | helpers case 10 |

Manual check (optional, closest to reality): point the portal at a **forked** data repo, open
`/_management/iam/users`, click `Save columns` without touching anything, and watch the page instead of the
repo — after the fix the guard answers "No changes, nothing committed." and no commit is created
(§6.2). Before the fix, the same click opens the confirmation dialog listing the properties that are about to
be deleted.

## 6. Known boundaries and explicitly not done

### 6.1 A renamed `id` = delete the old column + add a new one

Backfilling by `id` means that after a row's `id` changes, that row's extended properties belong to "a new
column" (`originalById` misses). This is a boundary of the design, already flagged in the bug doc §8, and
**not** a bug to fix here. Do not guess the original column by row index — that is fallback semantics.

### 6.2 "Skip the request when nothing changed": no longer ours to build

> **2026-11-17 revised:** the first draft of this plan listed this as "not done". Commit `141be4b` then
> shipped `useCommitGuard`, which computes `diffPayload(baseline, next)` and, when `isDiffEmpty(diff)`, shows
> `messageApi.info('No changes, nothing committed.')` and resolves `false` — the write never happens
> (`components/CommitConfirm/useCommitGuard.tsx:71-78`). So an unedited save already produces no commit.
> This plan inherits that for free and must not implement a second guard.

Consequence for the acceptance run: after the fix, clicking Save with nothing edited shows that info message
instead of a dialog, and `updateDatabaseSchema` is not called. Verified end-to-end in §8.

### 6.3 Extended properties stay invisible

The trade-off of option 1: **preserved but not shown**. As a side effect, a corrupted value (say a broken
handlebars template in `ui:listPage:randomView`) cannot be seen or fixed from the page. That is what options
2 / 3 / 4 were for; out of scope here.

### 6.4 Rows sharing an `id`

`rowKey="id"`, so antd already warns on duplicates; `originalById` keeps the first. Not covered by tests and
no new validation is added (beyond this bug's scope).

## 7. Fact check (2026-11-17 23:1x)

| Claim | Evidence |
| --- | --- |
| The loss starts on the read side | `TableManagementEditableTable.tsx:15-25` copies 5 keys; `:156-158` feeds that to `defaultData` |
| Saving replaces wholesale | `:131-135` — `columns: convertTableRowTypeToDbColumn(tableData)` |
| That converter has no external importer | `:28-38` is a module-local `const`, never exported |
| Five editable columns | `:41-80`; `form:required` on `id` / `name` / `type` |
| Row editing yields `primary: false` | `EditableCell.tsx:34-37` (Checkbox), `EditableTable/index.tsx:101-110` (merges `validateFields()`) |
| `"primary": false` appears 0 times live | `db-man/split-table-db/main/db_files_dir/iam/dbcfg.json`: `users` 12 cols (only `userId: true`), `roles` 2 (only `code: true`), `access_log` 5 (only `access_url: true`) |
| Array values are real | same file: `users.photos.type:listPage = ["ImageLinks", "{...}"]`, `users.personal_website_url.type:listPage = ["Link", "{...}"]` |
| The test script carries `CI=true` | `packages/components/package.json`: `"test": "CI=true npm run test-cra"` |
| The write path adds nothing back | `GithubDbV2.ts:450-458` → `GithubV2.saveFile` → `createOrUpdateFileContents` (`GithubV2.ts:456-466`) |
| No local schema refresh after saving | `TableManagementContainer.tsx:89-108` (success message only) |
| An empty diff is already blocked before the write | `components/CommitConfirm/useCommitGuard.tsx:71-78` (`isDiffEmpty` → info message → `resolve(false)`) |
| One committed test encodes the pre-fix behaviour | `pages/TableManagement/TableManagementContainer.test.tsx:63-95`, with the prediction in its fixture comment at `:9-15` |
| HEAD moved while this plan was being written | `3fd2ea5` → `141be4b`; the container's `handleUpdateTableSchema` moved from `:61-89` to `:63-108` |

## 8. Feasibility check (2026-11-17 23:19–23:3x): done, green, reverted

The approach was not argued — it was run. A throwaway `helpers.ts` implementing §2, the two edits in §3, three
temporary test files, then **everything reverted**: the component was restored from a byte copy
(`md5 3b369ebf…` before and after identical), the new files deleted, `git status` back to one untracked doc,
`git diff` empty. Nothing of this section is left in the tree.

Results, all measured in this working tree:

| Check | Result |
| --- | --- |
| Unedited round-trip on the **live** `iam/dbcfg.json` (all 3 tables) | `users` (12 cols) / `roles` (2) / `access_log` (5) — **all `JSON.stringify`-identical**, key order included |
| Unedited save through the component (live 12-column `users`) | payload `columns` byte-identical; `photos` keeps all 8 keys (`type:listPage`, `type:getPage`, `ui:listPage:isImageViewKey` …); table-level `large: true` kept |
| Edit one field (`roleCode.name` → `Role`) | `referenceTable` and `ui:createUpdatePage:enum` survive; `Object.keys` order unchanged; every other column byte-identical |
| `primary: false` on a column that had none | key not written |
| Un-checking `userId.primary` | key removed |
| `description: ''` | key removed, no `"description": ""` |
| New row (`brandNew`) | exactly `["id","name","type"]` |
| Delete a row | only that column disappears; the rest keep their extended keys |
| Input not mutated | `JSON.stringify(original)` unchanged, output items are new objects |
| **End to end** (container + live schema + the shipped gate) | clicking Save with no edits: "No changes, nothing committed.", `updateDatabaseSchema` **not called** |
| `tsc --noEmit …` in `packages/components` | exit 0 — invariant 5's `delete` on optional keys compiles, `{} as DbColumn` unnecessary with the §2 shape |
| Whole package | 50 suites / 375 tests: **374 pass, 1 fails** — and the failure is `TableManagementContainer.test.tsx`, i.e. exactly the row added to §3 |
| Control run after reverting | that suite passes again → the failure is **caused by this fix**, not pre-existing |

Total suite time for the two prototype suites: 4.0 s.

**Not covered by this check** (still open, as in the bug doc §8): the real GitHub write, the browser flow against
a fork, `id`-rename behaviour, duplicate `id`s.

**Corrections this run forced into the plan** (both already applied above): the test command in §4.1 did not
filter anything and ran the whole package; and the commit-confirm gate landed mid-plan, which retires §6.2 and
adds one test to fix.

## 9. Implementation record (2026-11-17, committed in `371f6b3`)

Files, exactly as planned except where noted:

| File | Change |
| --- | --- |
| `pages/TableManagement/helpers.ts` | New, 79 lines: `mergeColumns` + `isEmpty`. No React, no antd |
| `pages/TableManagement/helpers.test.ts` | New, 198 lines, 11 cases (the §4.3 table, one to one) |
| `pages/TableManagement/TableManagementEditableTable.tsx` | `+4 / -14`: import, drop `convertTableRowTypeToDbColumn`, `handleSaveColumns` now calls `mergeColumns` |
| `pages/TableManagement/TableManagementEditableTable.test.tsx` | New, 117 lines, 3 cases (§4.4, one to one) |
| `pages/TableManagement/TableManagementContainer.test.tsx` | `+29 / -5`: the existing case now deletes a column before saving (§3 blockquote); a second case pins the no-change path |

Measured:

| Check | Result |
| --- | --- |
| `CI=true npx react-scripts test --watchAll=false --testPathPattern=TableManagement` | 3 suites / 16 tests green |
| `--testPathPattern=EditableTable` | 2 suites / 12 tests green |
| Whole package | **49 suites / 378 tests green** (baseline before this change: 47 / 363) |
| `npx tsc --noEmit …` | exit 0 |
| `npx eslint src/pages/TableManagement --ext .ts,.tsx` | exit 0 — note `testing-library/no-node-access` fails the build on `document.querySelector`, so the component test locates cells with `getByDisplayValue` / `getByText` instead of CSS selectors |

The prototype in §8 and the shipped code are the same shape; the only difference is that the test fixture moved
from `/tmp/dbcfg.json` (read with `fs`) to inline literals, so the cases are self-contained.

Not done here, on purpose: no commit, no push. The portal (`db-man.github.io`) picks this up only after a
`@db-man/components` release, so nothing is live until then.
