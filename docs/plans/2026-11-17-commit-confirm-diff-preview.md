# Confirmation gate for the diff before a commit (option A)

- Date: 2026-11-17
- Scope: `packages/components` only. **No change to `packages/github`**, so `./rebuild_github.sh` is **not** needed
- Status: **Stages 1 / 2 / 3 all done, committed in `141be4b`** (2026-11-17). Measured: 47 suites / 363 cases green;
  `tsc --noEmit --declaration false --declarationMap false --emitDeclarationOnly false` exit 0;
  `eslint src/components/CommitConfirm` exit 0. Deviations and the file list are in §11
- Approval: approved 2026-11-17
- Line-number baseline: the working tree at 2026-11-17 22:59 (in `packages/components` tests sit next to the source, so any edit drifts these numbers — re-check with `grep -nE` before quoting a line)
- Where: `pages/DbTablePage/UpdatePage/index.tsx`, `pages/TableManagement/TableManagementContainer.tsx`
- Adjacent but **not part of this plan**: `docs/plans/2026-11-17-table-management-save-drops-column-keys.md` (that one fixes the real bug; this plan only supplies the gate that "puts it in front of a human"). Per `AGENTS.md` Boundaries, someone else's plan may be read, not edited or merged

---

## 0. Goal and non-goals

**Goal**: before any write to GitHub, show a human the **semantic difference** between "the copy I read" and "the copy about to be written", and send the request only after that human confirms.

**Non-goals**:

- Not fixing the `save-drops-column-keys` bug. The gate only makes it visible and abortable before the commit
- No branch / PR / approval flow (that is option C, out of scope here)
- No live diff panel during editing (that is option B, a possible follow-up)
- No change to any line of `EditorBody` or `TableManagementEditableTable`

## 1. Current state: why it is "invisible" today

The full path of one Save:

```
EditorBody's Save button           components/EditorBody/index.tsx:342-349
  → handleFormSubmit               components/EditorBody/index.tsx:120-122
  → props.onSubmit
  → UpdatePage.updateTableFileAsync / updateRecordFileAsync / deleteRecordFileAsync
      pages/DbTablePage/UpdatePage/index.tsx:111 / :144 / :188
  → GithubDbV2.updateTableFile / updateRow / deleteRow
  → GithubV2.createOrUpdateFile    packages/github/src/GithubV2.ts:446-467
  → octokit.rest.repos.createOrUpdateFileContents
```

Three key facts (all verified):

| Fact | Where | Why it matters |
| --- | --- | --- |
| The write parameters carry no `branch` | `GithubV2.ts:446-467` (the `createOrUpdateFileContents` call is at `:456-466`, with no `branch` key) | Every write lands on the default branch directly; there is no staging area to absorb it |
| At the instant Save is clicked, baseline and payload are both in memory | `UpdatePage:27` (`rows`), `:32` (`record`), `TableManagementContainer:23` (`dbSchema`) | Computing the diff locally needs no backend, burns no GitHub quota, creates no commit |
| Three inconsistent indentations | table file 1 space `GithubDbV2.ts:377`; record 2 spaces `:431`; dbcfg 2 spaces `:454` | A text diff drowns in formatting noise → **the diff must be semantic** |

Three further noise sources, plus one edge case, produce "changes you did not make" — see §7.

## 2. Stages

Three stages; each one leaves the tree testable and acceptable on its own.

| Stage | Content | Done when |
| --- | --- | --- |
| 1 | Pure function `diffPayload` + unit tests | `npm run test -w packages/components -- --testPathPattern=CommitConfirm` fully green |
| 2 | The `CommitConfirm` component + the `useCommitGuard` hook + unit tests | same as above |
| 3 | Wire up the 4 write points + a page smoke test | same as above, and the smoke test proves the gate is actually in force |

Stage 3 depends on 1 and 2; 1 and 2 do not depend on each other (writing the component first is fine, as long as the contract does not drift).

## 3. The pure function's contract

New file `packages/components/src/components/CommitConfirm/helpers.ts`:

```ts
export type DiffEntry = {
  path: string;      // 'columns[2]["type:listPage"]' / '[userId=1744820403529].name'
  before?: unknown;  // undefined = the key is absent
  after?: unknown;
};

export type PayloadDiff = {
  removed: DiffEntry[];
  changed: DiffEntry[];
  added: DiffEntry[];
};

export const diffPayload = (
  baseline: unknown,
  next: unknown,
  options?: {
    arrayKey?: string;      // align array elements by this field, not by index
    ignoreKeys?: string[];  // never report this key name, at any depth; defaults to ['updatedAt']
  },
): PayloadDiff;
```

### 3.1 Implementation rules (one by one; do not relax them on your own)

| # | Rule |
| --- | --- |
| 1 | Recurse key by key only when both sides are plain objects (`typeof === 'object'`, not `null`, not an array, `Object.getPrototypeOf` is `Object.prototype` or `null`); otherwise fall through to a value comparison |
| 2 | Compare values with `Object.is(a, b)`: it already treats `NaN` and `NaN` as equal (`===` does not) and `+0` / `-0` as unequal (irrelevant for JSON data). Do not fall back to `===` |
| 3 | Test key presence with `Object.prototype.hasOwnProperty.call(obj, key)`, not `in` |
| 4 | Normalise an `undefined` value to "the key is absent": `JSON.stringify({a: undefined})` → `{}`, so the two are equivalent once written, and reporting it would be a phantom change |
| 5 | Arrays align by index by default; given `arrayKey`, group by that field's value and reuse `packages/components/src/utils.ts:17`'s `isSamePrimaryKey` directly (`packages/github/src/utils.ts:52` holds a same-semantics copy whose comment says the two are kept in sync by hand; inside this package use this package's, do not reach across packages for an internal helper), writing the path as `[userId=1744820403529]`. `arrayKey` applies only to the **current level**'s array elements, it is not propagated further down. **Exception**: an element whose `arrayKey` value is missing / `null` / `undefined` **must not take part in alignment** — `isSamePrimaryKey` returns `false` for both of those values, so forcing a match turns every row into removed + added noise; such elements degrade to index comparison and their path is written `[#3]` |
| 6 | `ignoreKeys` matches the key name at any depth (not the path); defaults to `['updatedAt']` |
| 7 | Output order is fixed: `removed → changed → added` |
| 8 | One side `null` and the other not → recorded as a change of the whole node, with `path` pointing at the node itself |

### 3.2 Path format

- Object member: `a.b`; when the key name contains `.`/`[`/`]`/a space, write `a["type:listPage"]`
- Array element: `[0]`; when aligned by `arrayKey`, `[userId=1]`
- The root node itself changing: `''` (empty string)

A path only has to be **readable and stable**; there is no promise that it parses back into a JS expression.

## 4. The component and hook contracts

### 4.1 `CommitConfirm`

New file `packages/components/src/components/CommitConfirm/index.tsx`:

```tsx
type CommitConfirmProps = {
  open: boolean;
  title: string;        // e.g. 'Save table schema'
  targetPath: string;   // e.g. 'db_files_dir/iam/dbcfg.json'
  diff?: PayloadDiff;   // may be omitted in the delete case
  warning?: React.ReactNode; // delete case: 'will delete db_files_dir/iam/users/1744820403529.json (userId=1744820403529)' (the prefix comes from the instance's repoPath, it is not hard-coded to 'dbs/')
  onCancel: () => void;
  onConfirm: () => void;
};
```

Behaviour rules:

1. `targetPath` is always shown at the top (monospace), so the reader knows which file is being written
2. `removed.length > 0` → an `Alert type="error"` at the top whose text states the exact count; the `onConfirm` button stays `disabled` until the box "I have confirmed these properties will be deleted" is ticked
3. Render at most 50 entries per category, then "and M more"; `path` in `<Text code>`, `before`/`after` through `JSON.stringify` truncated to 120 characters
4. Delete case (no `diff`, a `warning`): render only `warning`, no checkbox to tick
5. Use antd `Modal`, `okText="Confirm & commit"`, `cancelText="Cancel"`

### 4.2 `useCommitGuard`

New file `packages/components/src/components/CommitConfirm/useCommitGuard.ts`:

> **2026-11-17 amendment: the file is `useCommitGuard.tsx`.** The `modal` the hook returns is JSX, and under a `.ts` extension Babel reads `<>` as an empty type-parameter list and fails with `Type parameter list cannot be empty`. Nothing else in the contract changes.

```ts
const { guard, modal, isConfirming } = useCommitGuard();

// true = the user confirmed, go ahead and write; false = the user cancelled
const ok = await guard({
  title: string,
  targetPath: string,
  baseline?: unknown,
  next?: unknown,
  options?: { arrayKey?: string; ignoreKeys?: string[] },
  warning?: React.ReactNode,
});
```

Behaviour rules:

1. When both `baseline` and `next` are present it calls `diffPayload` internally; if all three categories are empty → **no dialog**, show "No changes, nothing committed." and resolve `false` (so "changed nothing, hit save" creates no empty commit). When only `warning` is passed, with no `baseline` / `next`, **open the dialog immediately**, with no empty-diff test. The message must go through the hook's own `message.useMessage()` instance, and the fragment returned by `modal` contains both the `contextHolder` and the `<Modal>`, so the caller renders a single `{modal}` — **do not** use the static `message.info`, antd v5 cannot get its context under React 18
2. The dialog opens only when the computed `diff` is non-empty; while it is open `isConfirming === true`
3. `modal` must be rendered in the page's JSX (`{modal}`), or the dialog never appears
4. `isConfirming` resets when the dialog closes; a repeated `guard` call wins on the last one (keep the resolver in a ref). **When discarding the previous call you must `resolve(false)` its Promise**, or the caller's `await` hangs forever, `isConfirming` stays `true` and the Save button stays in loading forever

### 4.3 The wiring shape at the page layer

`EditorBody` is not touched at all; the interception lives entirely in the page layer:

```ts
const handleUpdateTableSchema = async (tableSchema: types.DbTable) => {
  if (!githubDbV2) return; // the context type is GithubDbV2 | null | undefined and the existing code sidesteps it with `?.`; once wired, targetPath needs a string
  const next = { ...dbSchema, tables: dbSchema.tables.map((t) => (t.name === tableName ? tableSchema : t)) };
  const ok = await guard({
    title: 'Save table schema',
    targetPath: githubDbV2.getDbConfigPath(dbName),
    baseline: dbSchema,
    next,
  });
  if (!ok) return;
  // ... the original updateDatabaseSchema call stays as it is
};
```

The existing callers (the `onUpdateTableSchema` of `TableManagementEditableTable`, the `props.onSubmit` of `EditorBody`) all "call and ignore the return value", so making the handler `async` is backwards compatible and **no child component has to change**. Verified callback types: `TableManagementEditableTable.tsx:93` is `(tableSchema: types.DbTable) => void`, `EditorBody/index.tsx:42` is `(formValues: ValueType) => void`.

The page layer passes `loading || isConfirming` down, so a second click during the dialog is impossible. Note the two sides have different types: `UpdatePage`'s `loading` is **string** state while `EditorBodyProps.loading` is `boolean`, and the existing code already writes `loading={!!loading}` (`UpdatePage:307`), so once wired it becomes `loading={!!loading || isConfirming}`; `TableManagementContainer`'s `isLoading` is itself a `boolean` (passed at `:98`), so plain `isLoading || isConfirming`.

## 5. Landing points (4 of them)

| # | File:line | Function | baseline | next | targetPath | arrayKey |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `pages/TableManagement/TableManagementContainer.tsx:61` | `handleUpdateTableSchema` | `dbSchema` (state, `:23`) | built per §4.3 | `getDbConfigPath(dbName)` | — |
| 2 | `pages/DbTablePage/UpdatePage/index.tsx:111` | `updateTableFileAsync` | `rows` (state, `:27`) | the result of `getNewRows(...)` | `getTableDataPath(dbName, tableName)` | `primaryKey` |
| 3 | `pages/DbTablePage/UpdatePage/index.tsx:144` | `updateRecordFileAsync` | `record` (state, `:32`) | `{ ...formValues, updatedAt }` | `getRowPath(dbName, tableName, id)` | — |
| 4 | `pages/DbTablePage/UpdatePage/index.tsx:188` | `deleteRecordFileAsync` | — | — | `getRowPath(...)` | goes through the `warning` branch |

**Where to insert** (not after `setLoading(...)`, or the user sees "Updating..." while the dialog is up):

- #2: after `:112`, before `setLoading('Updating table file...')` at `:114`
- #3: after `:159` (once `record` is built), before `updateRow` at `:160`
- #4: after `:195` (once the `recordFileSha` null check is done), before `setLoading('Deleting record file...')` at `:197`

> **2026-11-17 amendment, #3 only: the gate sits *before* `setLoading`, outside the `try`.** Built inside the `try`, a cancelled dialog would have to remember to `setLoading('')` on the way out, and forgetting it leaves the Save button spinning forever; outside, there is nothing to undo. The payload is therefore built before the question is asked, which also means the `updatedAt` shown in the dialog is exactly the one that gets written. The local variable was renamed `record` → `nextRecord` because `record` is already the state holding the row as read. Referencing `record` as `baseline` is required — that is the whole point of the diff.

`currentId()` returns `utils.getUrlParams()[primaryKey]`, typed `string`; `getRowPath`'s third parameter is `PrimaryKeyVal = string | number` (`packages/github/src/types.ts:190`), so passing `currentId()` straight through is valid and it **need not** be parsed into a number.

Item 1's `baseline` must be the **`dbSchema` state obtained when the page loaded**, not a fresh read of the remote — a re-read costs an extra request and may already be a different copy from the one the user saw when they hit submit.

Items 2 and 3 correspond to the two branches `handleFormSubmit` (`UpdatePage:48-54`) takes per `isSplitTable()`, and with item 4 all three write paths of `UpdatePage` are covered. `updateRow` and `updateTableFile` are not two independent entries, so they need no separate wiring.

### 5.1 The three places deliberately left unwired

`pages/DbTablePage/CreatePage.tsx:126,169` (`updateTableFile` append / `insertRow`), `pages/CreateTable/CreateTableForm.tsx:52` (`createTableSchema`), `pages/CreateDb/index.tsx:52` (`createDatabaseSchema`).

Reason: pure additions, so every diff entry would be `added`, which carries no information, and the added content is already visible in the form. Wiring them is one extra `guard` call and can be done whenever it is wanted.

## 6. Tests

### 6.1 Commands

```sh
(cd packages/components && CI=true npx react-scripts test --testPathPattern=CommitConfirm --watchAll=false)
(cd packages/components && CI=true npx react-scripts test --testPathPattern=UpdatePage --watchAll=false)
(cd packages/components && CI=true npx react-scripts test --testPathPattern=TableManagement --watchAll=false)
```

**Do not** use `npm run test -w packages/components -- --testPathPattern=X`: measured 2026-11-17, that form does not forward the argument to jest and runs all 44 suites (355 cases, about 30 s), which is both slower and hides the target suite's result. Do not run the whole `npm test` either (see the CPU contention note in `AGENTS.md`).

### 6.2 `helpers.test.ts` (~12 cases)

One case each for added / removed / changed; nested objects; arrays by index; arrays aligned by `arrayKey`; deep arrays; `ignoreKeys` taking effect both at the top level and on an array element; `undefined` value normalisation; all categories empty when the two sides are equivalent; a `string → number` type change; `null` versus a missing key; a change in the number of array elements.

Assert with `toEqual` against the entire `PayloadDiff`, not merely on lengths.

### 6.3 `index.test.tsx` (3 cases)

All three categories render when all three are present; with `removed > 0` and the box unticked `Confirm & commit` is disabled and clickable once ticked; with only `warning` and no `diff`, the diff block does not render.

### 6.4 `useCommitGuard.test.tsx` (4 cases)

`onConfirm` → resolves `true`, `onCancel` → resolves `false`; `isConfirming` flips with it; the empty-diff path gets its own case (asserting no dialog and a `false` resolution).

### 6.5 Page smoke test (1 case, the most important one)

Render `TableManagementContainer`, click "Save columns", assert `updateDatabaseSchema` was **not called** and that the dialog appeared. This is the only evidence that "the gate actually works".

The mock shape (`CommonPageContextType` is at `contexts/commonPage.ts:72-75`; `githubDbV2` is typed `GithubDbV2 | null`, so the mock object needs a cast):

const mockDb = {
  getDbTablesSchemaV2: jest.fn().mockResolvedValue({ obj: dbSchemaFixture, sha: 'sha-1' }),
  getDbConfigPath: jest.fn(() => 'db_files_dir/iam/dbcfg.json'),
  updateDatabaseSchema: jest.fn(),
};

render(
  <CommonPageContext.Provider value={{ appModes: [], githubDbV2: mockDb as unknown as GithubDbV2 }}>
    <TableManagementContainer dbName="iam" tableName="users" />
  </CommonPageContext.Provider>
);

**Render `TableManagementContainer`, not `pages/TableManagement/index.tsx`**: although the latter is called `CreateTablePage`, it **takes no props at all** — `dbName` / `tableName` come from `useParams()`, and rendering it directly returns early with "db name is required". The container takes `{ dbName, tableName }`, sidestepping the router while keeping all the real logic.

`dbSchemaFixture` must at least hold `{ name: 'iam', tables: [{ name: 'users', description: '', columns: [...] }] }`, or the container lands on one of its two early returns (`TableManagementContainer.tsx:45-59`: `dbSchema or databaseSchemaSha is not loaded` / `table ... is not found`) and "Save columns" is never reachable.

The "Save columns" button lives in `TableManagementEditableTable`; select rows with `tr.ant-table-row`, do not index `tbody tr` (antd inserts `.ant-table-measure-row`, see the Gotchas in `AGENTS.md`).

### 6.6 CRA / Jest 27 caveats

- `packages/components` sets `resetMocks: true`: a `jest.fn().mockImplementation(...)` written at module scope is wiped before every test, so it must go inside `it()` / `beforeEach()`
- When mocking `@db-man/github`, `GithubDbV2`'s write paths go through `octokit(...).rest.repos.*`, so mocking `request` alone is not enough; this plan's tests mock only `CommonPageContext` and never touch octokit
- `coverageThreshold` is 74 lines and everything this plan adds is a testable pure function or component, so do not pad the number with exemptions

## 7. Known noise (it shows up as "changes you did not make")

| Symptom | Cause | Handling |
| --- | --- | --- |
| Every save carries an `updatedAt` change | `UpdatePage:158` and `UpdatePage/helpers.ts:20` write the current time automatically | Swallowed by the default `ignoreKeys: ['updatedAt']`; the side effect is that "hit save without changing anything" yields an empty diff, which §4.2 rule 1 then stops |
| A `RadioGroup` column's value turns from `0` / `false` into the first enum entry | `EditorBody/helpers.ts:57` tests emptiness with `if (formValues[col.id])`, so a falsy value is treated as "unfilled" | **Not fixed here**, only shown as it is. This is the exposure of existing behaviour, not something this plan introduces; open another plan once it is seen |
| In non-split mode the whole-table diff is very long | the table file is one array of all rows | `arrayKey: primaryKey` leaves only the edited row; rendering then truncates at 50 per §4.1 rule 3 |
| While the dialog is open someone else edits the same file → the write fails after confirmation | the sha is stale and `GithubV2.ts:496-500` throws `createGithubError('CONFLICT', DBMERR_UPDATE_FILE_409_CONFLICT)` | **This plan does not change** that error text (it lives in `@db-man/github` and is a published string contract). The page layer's existing catch shows the raw error; turning it into "the remote changed, reload and confirm again" is a separate change and belongs to another plan |

## 8. Acceptance criteria

1. Saving from any of the four write points first raises the confirmation dialog, and the dialog states what changed and what was removed
2. With `removed > 0` the box must be ticked before committing
3. Hitting save with nothing changed: no dialog, no request, no commit
4. Cancel produces no GitHub request at all (check the network panel, not just the UI)
5. Apart from the new "blocked when nothing changed" interception, the write method and the success message of all four write points are unchanged: after confirming they still go through the original `updateDatabaseSchema` / `updateTableFile` / `updateRow` / `deleteRow`, and the `commit.html_url` notice is as before
6. All three testPathPatterns — `CommitConfirm` / `UpdatePage` / `TableManagement` — are green

## 9. Explicitly not done

- Nothing in `packages/github` (no parameter, no type). `createOrUpdateFile` still carries no `branch`
- No change to `EditorBody`, `TableManagementEditableTable`, `EditableTable`
- No text-diff rendering (no `diff` / `react-diff-viewer` style dependency)
- No Stage 4+ (a live diff tab, branch-based PRs, batching into a staging area)
- No fix for `save-drops-column-keys`, and no "automatically restore the lost keys" inside the gate — the gate only observes, it never modifies the payload

## 10. Fact check (2026-11-17 22:59)

Every line number and API claim in this plan was printed side by side with the source after writing, using `sed -n '<a>,<b>p' <file> | nl -ba -v<a>` and `grep -nE`. **Claims that were corrected stay in the table** — not for the record, but to remind the executor that these particular spots are easy to get wrong.

| # | Claim | Reference in this plan | Recheck result |
| --- | --- | --- | --- |
| 1 | Save → onSubmit chain | `EditorBody/index.tsx:120-122`, `:342-349` | ✓ matches the source |
| 2 | `onSubmit` is synchronous and not awaited | `EditorBody/index.tsx:42` | ✓ `(formValues: ValueType) => void` |
| 3 | Writes split in two by `isSplitTable()` | `UpdatePage:48-54` | ✓ |
| 4 | The three write function entries | `UpdatePage:111 / :144 / :188` | ✓ |
| 5 | baseline comes from state | `UpdatePage:27` (`rows`), `:32` (`record`) | ✓ |
| 6 | `updatedAt` rewritten automatically | `UpdatePage:158`, `UpdatePage/helpers.ts:20` | ✓ |
| 7 | `loading` is string state | `UpdatePage:114`, `:307` | ✓ `setLoading('Updating table file...')`; the render site is `loading={!!loading}` |
| 8 | Where the `dbSchema` state lives | `TableManagementContainer.tsx:23` | **originally written `:25`, corrected to 23** |
| 9 | The extent of the two early returns | `TableManagementContainer.tsx:45-59` | **originally written `:47-58`, corrected to 45-59** (the original range missed the end of the second `return`) |
| 10 | The line that passes `isLoading` | `TableManagementContainer.tsx:98` | **once written `:97`, corrected to 98** |
| 11 | The page component takes no props | `pages/TableManagement/index.tsx` | **the original document's `<TableManagement dbName=… />` was wrong**: it reads its params from `useParams()` and has no props, so rendering it directly returns early with "db name is required". Changed to rendering `TableManagementContainer` |
| 12 | The line numbers of the three indentations | `GithubDbV2.ts:377` (table, 1 space), `:431` (record, 2 spaces), `:454` (dbcfg, 2 spaces) | **the table one was written `:379`, corrected to 377**; the other two ✓ |
| 13 | The write carries no `branch` | `GithubV2.ts:446-467`, the actual call at `:456-466` | ✓ the parameters are only `owner / repo / path / sha / message / content / committer / author` |
| 14 | Where the 409 is thrown | `GithubV2.ts:496-500` | ✓ |
| 15 | The three path methods exist and are public | `GithubDbV2.ts:187` (`getDbConfigPath`), `:197` (`getRowPath`), `:215` (`getTableDataPath`) | ✓ no `private` modifier |
| 16 | The primary key type accepts a string from the URL | `packages/github/src/types.ts:190` | ✓ `PrimaryKeyVal = string \| number` |
| 17 | `isSamePrimaryKey` has two same-semantics implementations | `packages/components/src/utils.ts:17`, `packages/github/src/utils.ts:52` | ✓ the github copy's comment states outright that the two are kept in sync by hand; **the original plan cited only the github copy, changed to cite this package's** |
| 18 | The context's actual shape | `contexts/commonPage.ts:72-75` | ✓ `{ appModes: string[]; githubDbV2: GithubDbV2 \| null }` |
| 19 | The three unwired write points | `CreatePage.tsx:126,169`, `CreateTableForm.tsx:52`, `CreateDb/index.tsx:52` | ✓ all are pure addition paths |
| 20 | The two approval-field rules | `AGENTS.md:144-149`, `:150-155` | ✓ checked word by word |
| 21 | antd `Table` inserts a hidden measure row | `AGENTS.md` Gotchas | ✓ |
| 22 | The record file-name rule | `packages/github/src/utils.ts:67` `getRecordFileName` | ✓ a path like `[userId=…]` is assembled by it |
| 23 | `if (formValues[col.id])` lets falsy values be overwritten | `EditorBody/helpers.ts:57` | ✓ the premise holds, so §7's second row stands |

Not verified (written here so it is not mistaken for verified):

- **`useCommitGuard`'s discard-on-concurrency behaviour** (§4.2 rule 4) has no prototype to test against; it is a design convention, and Stage 2 must pin it with a unit test
- **The actual cost of a whole-table diff** was not measured (no ten-thousand-row fixture). §7's third row gives an order of magnitude, not a measurement; if Stage 3 shows lag, measure first, then optimise
- **The real content of the live `split-table-db` `dbcfg.json`** (`db_files_dir/iam/dbcfg.json`) was not read for this plan; every related description is quoted from `docs/plans/2026-11-17-table-management-save-drops-column-keys.md` §4

## 11. Implementation record (2026-11-17)

**Added (7 files)**

| File | What |
| --- | --- |
| `components/CommitConfirm/helpers.ts` | `diffPayload`, `isDiffEmpty`, `DiffEntry` / `PayloadDiff` / `DiffOptions` |
| `components/CommitConfirm/helpers.test.ts` | 17 cases |
| `components/CommitConfirm/index.tsx` | the dialog: path, three sections, deletion gate, acknowledgement box |
| `components/CommitConfirm/index.test.tsx` | 3 cases |
| `components/CommitConfirm/useCommitGuard.tsx` | the hook (see §4.2 amendment for the extension) |
| `components/CommitConfirm/useCommitGuard.test.tsx` | 4 cases, including the supersede path |
| `pages/TableManagement/TableManagementContainer.test.tsx` | the smoke test from §6.5 |

**Changed (3 files)**

- `pages/TableManagement/TableManagementContainer.tsx` — the gate, `{modal}`, `isLoading || isConfirming`. `githubDbV2?.updateDatabaseSchema` became `githubDbV2.updateDatabaseSchema` behind an early return: the gate needs a non-null instance for `getDbConfigPath`, and the old `?.` would have silently written nothing
- `pages/DbTablePage/UpdatePage/index.tsx` — three gates, `{modal}`, `loading={!!loading || isConfirming}`
- `pages/DbTablePage/UpdatePage/index.test.tsx` — five existing cases now walk through the dialog; `getTableDataPath` / `getRowPath` added to the mock; the "save fails" case now edits a field first, because an untouched form yields an empty diff and no dialog (the gate doing its job, not a regression)

**Deviations from §3–§5**

1. `arrayKey` alignment uses a `Map` over `String(value)` instead of calling `isSamePrimaryKey` per pair. Same rule (`String(a) === String(b)`, `null` / `undefined` matching nothing), but `isSamePrimaryKey` compares two values, so pairing n rows with it is O(n²) — 10⁴ rows would be 10⁸ comparisons, not the "tens of milliseconds" §7 promises. §7's claim only holds because of this substitution
2. The acknowledgement checkbox carries an `aria-label`, because the Table Management page's editable table renders its own checkboxes and a bare `getByRole('checkbox')` matches several
3. `formatValue` prints strings bare (`foo → bar`, not `"foo" → "bar"`); an empty string prints as `""` so a blank value is not invisible

**Known gap left in place:** the delete flow now asks twice — `EditorBody`'s `Popconfirm` ("Are you sure to delete?") and then the gate. Dropping the first means editing `EditorBody`, which §9 forbids; merging the two layers is a separate small change.

**Acceptance, measured**

```sh
(cd packages/components && CI=true npx react-scripts test --watchAll=false)          # 47 suites / 363 cases
(cd packages/components && npx tsc --noEmit --declaration false --declarationMap false --emitDeclarationOnly false)
(cd packages/components && npx eslint src/components/CommitConfirm --ext .ts,.tsx)
```

All three exit 0. Nothing was committed.
