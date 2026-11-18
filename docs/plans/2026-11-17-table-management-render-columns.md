# Add `type:createUpdatePage` / `type:listPage` as editable columns on `/_management/:dbName/:tableName`

- Date: 2026-11-17 (facts re-verified 2026-11-18, see §7)
- Scope: `packages/components` only. **No change to `packages/github`**, so `./rebuild_github.sh` is not needed
- Status: **implemented 2026-11-18 in `74550ef`, not pushed** — see §8
- Approval: approved 2026-11-18
- Related: `docs/plans/2026-11-17-table-management-save-keeps-column-keys.md` — this plan **extends** its §2
  contract from 5 controlled keys to 7. That plan is not edited here; its non-goal "no visibility or editing
  for extended properties" is superseded for these two keys only, and its invariants 1/2/3/5/6/7/8 stay in force
- Line-number baseline: `2d58862`, every line number below re-checked with `grep -nE` on 2026-11-18. Tests sit
  next to the source, so re-check before quoting again
- Where: `packages/components/src/pages/TableManagement/`

---

## 0. Goal and non-goals

**Goal**: the table on `http://localhost:3000/_management/iam/users` shows two more columns —
`type:createUpdatePage` and `type:listPage` — with their values visible and editable, and "Save columns"
writes them back to `dbcfg.json`. Saving without touching them stays byte-identical (the guarantee the
previous plan just established).

**Non-goals** (deliberate):

- The other extended keys stay invisible: `ui:*`, `referenceTable`, `tableProps`, `type:getPage`
- No change to `components/EditableTable` or `EditableCell` (the Settings page uses them too)
- No change to `packages/github`'s write path, to `mergeColumns`'s existing 8 invariants, or to the
  commit-confirm gate
- No value validation: a typo like `HIDEE` is written as-is (see §6.3)

## 1. Facts this plan is built on

| Fact | Evidence |
| --- | --- |
| `/_management/:dbName/:tableName` is **TableManagement**, not a list page | `layout/AppRoutes.tsx:60-67` → `pages/TableManagement/index.tsx:6` (the file's own doc comment says `URL: /_management/iam/users`; the component is confusingly named `CreateTablePage` but renders `TableManagementContainer`) |
| The table currently has 5 editable columns + `Operation` | `TableManagementEditableTable.tsx:29-68` |
| The read side keeps only those 5 keys, which is why cells cannot show the rest | `TableManagementEditableTable.tsx:16-26` |
| Everything else survives because the base object is `{...originalColumn}` | `helpers.ts:27-79` |
| `type:createUpdatePage` is an open string set; `'HIDE'` hides the field on create/update | `types/UiType.ts:18-22`, `components/EditorBody/index.tsx:47` (also `TextArea` `:131` / `Select` `:144` / `RadioGroup` `:157` / `WithPreview` `:171`) |
| `type:listPage` is `RenderArgs | 'HIDE'`, and `RenderArgs` is `string | [name, tpl]` | `types/UiType.ts:36,64`; consumed at `pages/DbTablePage/ListPage/index.tsx:294` |
| Both keys are already whitelisted — no new type is needed | `types/DbColumn.ts:23-42` (`TABLE_COLUMN_KEYS`) |
| A row cell value may only be `string | boolean | undefined` | `components/EditableTable/index.tsx:9-11` |
| `type:listPage` as an **array** is real live data, e.g. `["ImageLinks", "{...}"]` | measured on the live file 2026-11-18: 2 of `users`' 12 columns (`photos`, `personal_website_url`), §7 |
| Both `HIDE` values the request mentioned exist in that same file | measured 2026-11-18: `notes` = `{type:createUpdatePage: 'TextArea', type:listPage: 'HIDE'}`, `this_field_will_be_hidden` = both `'HIDE'` |

The last two rows are the whole difficulty: `type:listPage` is often an array, and a row can only hold a
string.

## 2. Decisions (each one needs a yes/no before implementation)

### D1 — editable, not read-only (recommended)

Read-only would be smaller (no `mergeColumns` change), but the page is called *Table Schema Management* and
its only purpose is editing the schema; a column you can see but not fix is half a feature. **Recommend
editable.** If you only want to inspect the values, say so — then this plan shrinks to two display columns and
`mergeColumns` is untouched.

### D2 — plain `Input`, not `Select` (recommended)

| Option | Verdict |
| --- | --- |
| `Input` (free text) | **Recommended.** `UiType` is an open string set (`types/UiType.ts:22` is `string \| any`), so a dropdown would cap what the page can express. Zero change to shared components |
| `Select` with a fixed list | Rejected: incomplete by construction, and `EditableCell`'s `Select` has no `allowClear` (`EditableCell.tsx:38-41`), so "empty the cell to delete the key" would stop working |
| `AutoComplete` | Rejected: `EditableCell` has no such branch; adding one touches the Settings page's shared component for no gain here |

Placeholder text carries the hint (`HIDE / TextArea / Select`), not a dropdown.

### D3 — array values: JSON text in the cell, decoded by the original value's type

`type:listPage` can be `["Link", "{...}"]`. Mapping an array into a row and back through an `Input` would
stringify it to `Link,{...}` and silently corrupt the file — exactly the class of bug the previous plan fixed.

The naive rule "text `=== JSON.stringify(original)` → write the original back, otherwise parse the text" is
**wrong for string values**, and this was caught in review on 2026-11-18: `JSON.stringify('HIDE')` is
`'"HIDE"'` (quoted), which never equals the cell text `HIDE`, so a string value always fell through to the
parse branch — and a legitimate string that happens to look like JSON (say `'["a"]'`, measured:
`JSON.parse('["a"]')` → `['a']`) would be silently turned into an array. So the decoding branches on the
**original value's type**, not on the text:

| Original value | Cell shows | On save |
| --- | --- | --- |
| absent | empty | text empty → key stays absent; text non-empty → write the text **as a string, never parsed** |
| `string` | the string itself | `text === 原字符串` → write it back; otherwise write the text **as a string, never parsed** |
| `array` / object | `JSON.stringify(value)` | text unchanged → write the **original value**; otherwise parsed JSON if it parses, else the text as a string |

Empty cell always means `delete` the key (same rule as `description`). Nothing is guessed: a `type:listPage`
cell can only ever become an array when that column's value already was one. Known edge, accepted: wanting a
one-element array on a column that currently holds no array cannot be expressed here (§6.2).

Encoding and decoding must live in **one place**: `helpers.ts` exports `encodeProp(value)` (column → cell
text) and `decodeProp(text, originalValue)` (cell text → value), `convertDbColumnToTableRowType` calls
`encodeProp` and `mergeColumns` calls `decodeProp`. Two copies of these rules would drift.

**Alternative if you prefer to avoid encoding entirely** (call it D3'): show an array value as read-only text
and do not let that one cell be edited (string values stay editable). Smaller, no parse rules, but
`photos.personal_website_url` then cannot be edited from this page.

## 3. Landing points

| File | Change |
| --- | --- |
| `TableManagementEditableTable.tsx` | `convertDbColumnToTableRowType` (:16-26) also copies the two keys, through `encodeProp`. `dbTableColumns` (:29-68) gains two entries: `{title:'type:createUpdatePage', dataIndex:'type:createUpdatePage', editable:true, width:'220px'}`, same for `type:listPage`. **No `form:required`** |
| `pages/TableManagement/helpers.ts` | New pure pair `encodeProp` / `decodeProp` implementing the D3 table, plus two new controlled keys in `mergeColumns` that call `decodeProp`. Existing rules for `id`/`name`/`type`/`primary`/`description` are not touched. The new-column branch also handles them (empty cell → key absent) |
| `pages/TableManagement/helpers.test.ts` | New cases in §4.3 |
| `pages/TableManagement/TableManagementEditableTable.test.tsx` | New cases in §4.4; the existing 3 must stay green unmodified |

**Left untouched**: `components/EditableTable/*`, `EditableCell`, `TableManagementContainer`, the commit
guard, `packages/github`, `dbTableColumns`' existing five entries, and the `Operation` column.

**Column width**: two 220px-wide columns are added to a 6-column table. `editableTableColumnType` already has
`width` (:22), so this needs no shared-type change. No `ellipsis` (it is not in that type) and no
`scroll={{x}}` (that would mean editing `EditableTable`); the header wraps instead.

## 4. Tests

### 4.1 Commands

```sh
cd packages/components
# NOT `npm run test -- --testPathPattern=...`: the outer script is `CI=true npm run test-cra`
# and the argument is eaten by the inner `npm run` (measured 2026-11-17: 50 suites ran instead of 2)
CI=true npx react-scripts test --watchAll=false --testPathPattern=TableManagement
CI=true npx react-scripts test --watchAll=false --testPathPattern=EditableTable
npx tsc --noEmit --declaration false --declarationMap false --emitDeclarationOnly false
npx eslint src/pages/TableManagement --ext .ts,.tsx
```

### 4.2 Fixture

Extend the existing `buildTable()` in `TableManagementEditableTable.test.tsx:11-42` — it already contains
both shapes: `photos` with `type:listPage: ["ImageLinks", "{\"imgs\":[]}"]` + `type:createUpdatePage:
'MultiLineInputBox'`, and `roleCode` with neither key. Add one column mirroring the live
`this_field_will_be_hidden` (`type:createUpdatePage: 'HIDE'` **and** `type:listPage: 'HIDE'`, the exact pair
the request quoted) so all three shapes — absent / string / array — are covered.

### 4.3 `helpers.test.ts`

| # | Assertion |
| --- | --- |
| 1 | Unedited round-trip stays byte-identical (existing case 1 must keep passing with 7 keys in play) |
| 2 | Row sets `type:createUpdatePage: 'TextArea'` on a column that had none → key written as string |
| 3 | Row sets `type:listPage: 'HIDE'` → written as the string `'HIDE'`, not an array |
| 4 | Both cells emptied on a column that had them → both keys absent (`'key' in col === false`) |
| 5 | `type:listPage: ["ImageLinks","{...}"]` untouched → deep-equals the original array (the "text unchanged" branch returns the original value) |
| 6 | `type:listPage` cell replaced by `'["Link","{\"href\":\"x\"}"]'` → written as an array of 2 strings (the column already held an array) |
| 7 | `type:listPage` cell replaced by `'HIDEE'` → string, and no throw |
| 8 | **String guard** (the bug caught in review): a column whose `type:listPage` is the *string* `'["a"]'`, saved untouched → still the string `'["a"]'`, **not** `['a']` |
| 9 | Same guard on the other side: that column's cell edited to `'["b"]'` → written as the string `'["b"]'`, because the original value was not an array |
| 10 | New row (`id` absent from original) with empty cells → only `id`/`name`/`type` |
| 11 | New row with `type:createUpdatePage: '["x"]'` typed in → written as the string `'["x"]'` (no array is invented for a column that never had one) |
| 12 | `encodeProp` / `decodeProp` round-trip is a no-op for every value in the live `users` table (string, `HIDE`, and both arrays) — a direct test of the pair, independent of the table |

### 4.4 `TableManagementEditableTable.test.tsx`

1. Regression lock (existing): no edits → payload byte-identical. This is the case that proves the two new
   cells did not start writing `""`.
2. Existing "keeps the extended properties of the row it just edited" stays green with the new columns present.
3. New: edit `photos.type:listPage` to `HIDE` in the UI, save the row, save columns → that column's
   `type:createUpdatePage` is unchanged and `type:listPage === 'HIDE'`.
4. New: leave `photos` alone → its `type:listPage` is still the original array.

Locate the two cells with `getByDisplayValue('MultiLineInputBox')` and
`getByDisplayValue('["ImageLinks","{\\"imgs\\":[]}"]')`; `getAllByText('Edit')[i]` indices stay valid because
the added columns are data cells, not operation cells. `testing-library/no-node-access` forbids
`document.querySelector` in this package.

## 5. Acceptance

| Criterion | Gate |
| --- | --- |
| Both columns visible on `/_management/iam/users` | manual, against a **fork** of the data repo |
| Values visible without editing | helpers case 1 + component case 1 |
| Editing a string value round-trips | helpers 2, 3 |
| Array values survive an unedited save | helpers 5 + component 4 |
| An array can be edited as JSON text | helpers 6 |
| Empty cell removes the key (no `""` in `dbcfg.json`) | helpers 4, 10 |
| Nothing else changes | existing 11 helpers cases + the commit-guard test in `TableManagementContainer.test.tsx` |

Manual check: point the portal at a fork, open the page, change one cell, `Save columns`, and confirm the
confirmation dialog lists exactly one change; then confirm in the repo that the other keys are untouched.

## 6. Known boundaries

### 6.1 Key order

No risk, and the first draft of this plan was wrong about it (corrected 2026-11-18). `merged[key] = value` on
a key that already exists **does not move it**; only a key the column did not have is appended at the end
(measured: `{id, "type:createUpdatePage", description}` + assign both keys → `id | type:createUpdatePage |
description | type:listPage`). So an edited existing key keeps its position, and the only order change is a
newly created key landing last. No `Object.keys(base)` rebuild is needed.

### 6.2 You cannot *turn* a string column into an array here

Under D3, parse only happens when the column already held an array. So typing `["Link"]` into a column whose
value was a string (or was absent) writes the literal text, and there is no way from this page to convert a
string-valued column into the array form. That is the price of never guessing, and it is the opposite
trade-off from the first draft, which would have converted it and — as review found — could also have
converted a legitimate `'["a"]'` string by accident. Editing such a column means editing `dbcfg.json` directly
or building the per-cell JSON editor described in §6.4. Helpers cases 8, 9, 11 pin this direction.

### 6.3 No validation

An unknown render name or a misspelled `HIDE` is written as-is and will simply not match any `ddRender`
branch at runtime. Validating would mean shipping a whitelist that drifts from `ddRenderFnMapping` — out of
scope (and `TableManagementEditableTable.tsx:28` already notes the same drift problem for `SchemaPage`).

### 6.4 Still not visible

`ui:listPage:isFilter`, `referenceTable`, `tableProps`, `type:getPage` and `ui:listPage:randomView` remain
invisible-but-preserved. If the next request is "show these too", the right shape is a per-column JSON cell,
not one column per key — do not keep growing `dbTableColumns`.

## 7. Verification of this plan's own claims (2026-11-18 22:37–22:5x)

The owner asked whether the plan contained unverified statements. It was re-checked claim by claim; three
things were wrong and are corrected above. Method for each row: re-read the file and `grep -nE` the quoted
line, or run the command shown.

| Claim | How checked | Result |
| --- | --- | --- |
| The URL lands on TableManagement | read `pages/TableManagement/index.tsx` in full | ✅ confirmed — its own doc comment at `:6` says `URL: /_management/iam/users`, renders `TableManagementContainer` (`:29-32`). Component is named `CreateTablePage` (copy-paste naming) |
| 5 editable columns + Operation | `grep -nE "const dbTableColumns|^];"` → `:29` / `:68` | ✅ 5 entries at `:30-67`, array closes at `:68`. **Plan first said `:29-67` — off by one, fixed** |
| Read side drops to 5 keys | re-read `:16-26` | ✅ |
| `mergeColumns` is the write path | re-read `helpers.ts:27-79`, `:124` call site | ✅ |
| The two keys are already whitelisted | `grep -nE "TABLE_COLUMN_KEYS|\] as const"` → `:23` / `:42` | ✅ but **plan said `:22-38` — wrong, fixed to `:23-42`** |
| `type:listPage` can be an array; `HIDE` is real | fetched the live file: `curl https://raw.githubusercontent.com/db-man/split-table-db/main/db_files_dir/iam/dbcfg.json` | ✅ 3 tables (`users` 12 cols, `roles` 2, `access_log` 5); 2 array-valued `type:listPage` (`photos`, `personal_website_url`); `HIDE` on `notes` and `this_field_will_be_hidden`; **0** string values starting with `[` or `{` |
| The quoted pair comes from a real column | same file | ✅ `this_field_will_be_hidden` = `{type:createUpdatePage: 'HIDE', type:listPage: 'HIDE'}` — almost certainly what the request was quoting |
| `TableRowType` cannot hold an array | re-read `EditableTable/index.tsx:9-11` | ✅ |
| `EditableCell`'s Select has no `allowClear` | re-read `EditableCell.tsx:38-41` (path is `components/EditableTable/EditableCell.tsx`) | ✅ |
| `editableTableColumnType` already has `width` | re-read `:22` | ✅ `width?: string` |
| Current tests are green (baseline for §4) | `CI=true npx react-scripts test --watchAll=false --testPathPattern=TableManagement` | ✅ 3 suites / 16 tests, 4.81 s. One of them, `saves the columns untouched when nothing was edited`, already asserts the byte-identical save, so §5's first criterion does not rest on an unrun claim |
| "Editing a key preserves its position" (this plan's §6.1, first draft claimed the opposite) | `node -e` on a plain object | ❌ **first draft was wrong**; assigning an existing key does not move it, only new keys append. §6.1 rewritten |
| "text === `JSON.stringify(original)` else parse" (this plan's §2 D3, first draft) | `node -e`: `JSON.stringify('HIDE')` → `'"HIDE"'`; `JSON.parse('["a"]')` → `['a']` | ❌ **first draft was unsafe**: a string value never matched that comparison, so it always reached the parse branch, and a string that looked like JSON would have been converted to an array. §2 D3 rewritten to branch on the original value's type |

**Still unverified, and stated as such**: the browser layout of 7 columns (header wrapping at `width: '220px'`,
whether the table overflows at 1024 px), the real GitHub write after a save, and whether antd's `Input` shows
a long JSON string readably in a non-editing cell. None of these can be settled without running the app; the
manual check in §5 is where they get settled. Nothing in §0–§6 depends on them.

## 8. Implementation record (2026-11-18, commit `74550ef`)

| File | Change |
| --- | --- |
| `pages/TableManagement/helpers.ts` | `+88 / -1`: new `EDITABLE_PROP_KEYS` (module-private), `encodeProp`, `decodeProp`, `assignEditableProps`; `mergeColumns` calls it in both branches. The doc comment now cites §2 D3 |
| `pages/TableManagement/TableManagementEditableTable.tsx` | `+41 / -10`: `convertDbColumnToTableRowType` maps the two keys through `encodeProp`; `dbTableColumns` gains the two entries (`width: '220px'`, no `form:required`), both keyed off `constants.TYPE_*` |
| `pages/TableManagement/helpers.test.ts` | `+99 / -1`: `toRows` now uses the real `encodeProp`; 8 new cases |
| `pages/TableManagement/TableManagementEditableTable.test.tsx` | `+50`: fixture gains the live `this_field_will_be_hidden` column; 2 new cases |

Measured:

| Check | Result |
| --- | --- |
| `CI=true npx react-scripts test --watchAll=false --testPathPattern=TableManagement` | **3 suites / 26 tests green** (baseline 16; +10: 8 helpers, 2 component) |
| `--testPathPattern=EditableTable` | 2 suites / 14 tests green — the shared component was not edited |
| Whole package | **49 suites / 387 tests green** (baseline 49 / 378) |
| `npx tsc --noEmit …` | exit 0 |
| `npx eslint src/pages/TableManagement --ext .ts,.tsx` | exit 0 |
| **Live schema round-trip** (throwaway `tmpVerifyLive.test.ts`, read the real `iam/dbcfg.json`, deleted after the run) | `users` (12 cols) / `roles` (2) / `access_log` (5) — all **`JSON.stringify`-identical**; `notes` shows `TextArea` + `HIDE`, `this_field_will_be_hidden` shows `HIDE` + `HIDE`, `photos.type:listPage` shows the real handlebars array as JSON text, and `age` (neither key) shows two empty cells |

Deviations from §2/§3/§4:

- **`decodeProp` takes the value's type from `String(text)`**, not `text as string`: `TableRowType` also allows
  `boolean`, and a cast would have silently passed it through. Behaviour is unchanged for these two cells.
- **§4.3's 12 assertions became 8 test cases**: case 1 and case 5 already existed (`leaves an unedited save
  byte-identical`, `round-trips an array-valued type:listPage verbatim`), and cases 2/3, 8/9 merged into one
  case each. Case 7 got its own (`writes a non-JSON edit on an array column as a string`) on review.
- No other deviation: no change to `EditableTable`, `EditableCell`, the container, the commit gate, or
  `packages/github`.

All stages done, so this plan is now frozen: §0–§8 are a record, not a work order. A later reversal starts a
new plan.

**Still unverified** (unchanged from §7): the browser layout of 8 columns at real window widths, and the real
GitHub write. The manual check in §5 remains the place to settle both.

Not done on purpose: no push, no release. The portal (`db-man.github.io`) sees this only after an
`@db-man/components` release.
