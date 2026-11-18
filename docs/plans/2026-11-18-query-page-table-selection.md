# Fix `db_files_dir/iam/undefined.data.json` on `/query`: persist table-level values, keep the db tag

- Date: 2026-11-18
- Scope: `packages/components` only. **No change to `packages/github`**, so `./rebuild_github.sh` is not needed
- Status: **done — `8038651`** — every §3 landing point implemented, nothing left open; see §8
- Approval: approved 2026-11-18
- Related: this is the bug reported from `/query` at 22:49 (browser console: `404 … db_files_dir%2Fiam%2Fundefined.data.json`)
- Line-number baseline: `94592a4`, every line below re-checked with `grep -nE` on 2026-11-18
- Where: `packages/components/src/pages/Query/`, `packages/components/src/pages/ViewPage/`, `packages/components/src/utils.ts`

---

## 0. Goal and non-goals

**Goal**: selecting a **database** in the tree on `/query` (or on `/_views/:dbName/:viewName`) loads that
database's tables instead of requesting a file named after `undefined`. `localStorage` stores only
table-level values, so a `db/table` string is the only shape the rest of the app ever sees.

**Non-goals** (deliberate):

- No change to `TreeSelect`'s configuration: `treeCheckable` and `SHOW_PARENT` stay, and a fully-checked db
  still displays one `iam` tag (§2 D3, measured in §7). The **one** intended visual difference is D6: a
  *partially* selected db reads `iam / users` where today it reads `users`
- No `tagRender`: the native tag tooltip stays (§2 D5)
- No new persisted format with type prefixes (`db:iam` / `table:iam/users`). A db selection is a **snapshot**
  of its tables, not a live reference (§2 D1)
- No change to `packages/github`, to `GithubDbV2.getTableRows`, or to any other page
- No validation that a table still exists in the schema: a removed table keeps 404-ing, now visibly (§2 D7)

## 1. Facts this plan is built on

| Fact | Evidence |
| --- | --- |
| The 404 path is built from a **db-level** value, not a table-level one | `getTableDataPath` → `getDataFileName(tableName)` → `` `${undefined}.data.json` ``, `packages/github/src/utils.ts:62` + `packages/github/src/GithubDbV2.ts:215-219` |
| `getTableRows` does not validate `tableName`; an undefined one silently becomes a normal (non-large) table | `GithubDbV2.ts:252-256` (`getTableSchema(...).find` → `undefined` → `isLargeTable` returns `false`) then `:293-299` |
| The db value is produced by antd, **not only** by clicking the db row | `rc-tree-select@5.23.0` `es/TreeSelect.js:317`: on every change, `formatStrategyValues(newRawValues, SHOW_PARENT, …)`; `es/utils/strategyUtil.js:22-31`: with `SHOW_PARENT` a key is dropped when **its parent is in the set**; `es/hooks/useCheckedKeys.js:18`: `conductCheck` adds the parent when all its children are checked. So checking `users` + `roles` + `access_log` one by one **also** yields `['iam']` — measured, not inferred: §7 probe I (`payloads = [["iam/users"],["iam"]]`) |
| Storing leaves only still displays one `iam` tag | same conduction (`useCheckedKeys.js:18`) runs on the controlled value, then `displayValues` applies `formatStrategyValues(SHOW_PARENT)` (`es/TreeSelect.js:265-292`) → the parent key survives, children are dropped. **This is the whole mechanism of §2 D3** — measured: §7 probes A and I (`tags = [iam]` while the value holds two leaves) |
| A tag's text is the node `title` (or `treeNodeLabelProp`), not the raw value | `es/TreeSelect.js:170-186` (`getLabel`), `:199-222` (`convert2LabelValues` refills the label from the node entity) |
| The tag tooltip is a **native `title` attribute** of rc-select's tag span | `rc-select` `es/Selector/MultipleSelector.js:76` (`title: getTitle(item)`) + `es/utils/commonUtil.js:23-33`. It can only be dropped by passing `tagRender` (`:87-104` renders a span **without** a title) |
| `treeNodeLabelProp` is a real, typed antd prop | `node_modules/antd/es/tree-select/index.d.ts:19` — `TreeSelectProps extends Omit<RcTreeSelectProps, …>`, and `rc-tree-select/es/TreeSelect.d.ts:86` declares it |
| Removing the collapsed `iam` tag clears the whole db even though the stored value is leaves | `rc-select/es/BaseSelect/index.js:337-345` (remove filters **display** values, so `'iam'` arrives) → `rc-tree-select/es/TreeSelect.js:446-462` does not filter raw values: it calls `onOptionSelect('iam', {selected:false})`, i.e. unchecks the node, which conducts to "no children checked" |
| `dbs` is read **synchronously** from `localStorage`, so it is available in a page's `useState` initializer | `packages/components/src/layout/App.tsx:15-17` |
| `getTablesByDbName` throws for a db the cached schema does not know | `layout/App.tsx:30-32` — `dbs[dbName].tables`, and `dbs` is `{}` when nothing was ever loaded (`:15` parses `'{}'`) |
| The two pages share **one** storage key | `constants.ts:23-24`; read at `Query/index.tsx:47`, `ViewPage/index.tsx:26`; written at `Query/index.tsx:104-107`, `ViewPage/index.tsx:107-110` |
| Neither page catches the fetch error — hence `Uncaught (in promise)` in the report | `Query/index.tsx:71-81`, `ViewPage/index.tsx:47-59` |
| `tablesRows` only ever grows: deselecting a table keeps its rows queryable | `Query/index.tsx:75-79`, `ViewPage/index.tsx:53-57` (both `prev => ({...prev, [key]: content})`) |
| Neither page has a single test file today | `ls pages/Query pages/ViewPage` → `index.tsx` only |
| `setupTests` seeds `dbm_dbs_schema` in an **old shape** (an array under `iam`, no `tables`), so `dbs['iam'].tables` is `undefined` there | `src/setupTests.ts:13-14`. Tests must supply their own `dbs`; do not trust the seeded value |

## 2. Decisions

Each one is the recommendation already accepted verbally; say so only if you disagree.

### D1 — persist **table-level** values; a db selection is a snapshot

Two representations exist and they are not equal: `['iam/users','iam/roles']` → "whole db?" is derivable
(from `dbs`), while `'iam'` → which tables is **not** derivable without asking `dbs`, and `dbs` is a cached
copy of a file that changes. Persisting the derivable-surplus form is the only one that stays correct when
the control's configuration changes; `'iam'` in storage is "whatever the widget happened to emit", i.e. UI
state, and that is what produced this bug (the third row of §1: the widget emits `'iam'` even for three
individual clicks).

Accepted consequence: a table added to the db later is **not** auto-selected. If we ever want
"follow the whole db", that is a new format with explicit element types (`db:iam`), not this one.

### D2 — expand at the single write point, with one definition

`onChange` hands back `['iam']`; it is expanded immediately, before `setState` and before
`localStorage.setItem`. Nothing else in either page is allowed to look at a raw value. One pure function,
`expandDbTableNames`, used by both the change handler and the one-time migration (D4).

It returns `{ tableNames, unresolved }`. `unresolved` holds db-level values the cached schema cannot
expand (unknown db, or a db with zero tables); they are **dropped from `tableNames`** and reported to the
user. Dropping is not "guessing a default": there is no table name to fetch, and fetching with
`undefined` is precisely the bug being fixed.

A change whose expansion leaves `unresolved` non-empty **does not touch state or storage at all** — it only
raises the warning. Otherwise clicking a db that the cached schema cannot expand (`tables: []`, or a stale
cache) would set the selection to `[]` and erase what the user already had, with the click looking like it
did nothing. Refusing is the loud option; silently clearing is the bug class this whole plan is about.

### D3 — keep `showCheckedStrategy: SHOW_PARENT` (the UI does not change)

Because rc-tree-select conducts checked keys up before displaying (§1 row 4), a stored value of
`['iam/users','iam/roles','iam/access_log']` renders as the single `iam` tag — exactly today's view. So the
display keeps the collapsed form while the state is canonical. **This is the one claim that must be pinned
by a test** (§4.4 case 1); if it does not hold, the fallback is `tagRender`, not a change of strategy.

Two accepted consequences:

- A db with exactly one table always shows as `iam` (same set, different wording).
- If a table is removed from the db later, the remaining leaves no longer cover it, so the tag degrades to
  `iam / roles` style tags instead of a single `iam`. Honest, and visible.

### D4 — one-time migration of the value already in the browser, never destructive

The owner's `localStorage` holds `["iam"]` right now; without a migration the page keeps 404-ing after the
code changes. On mount both pages: read the stored value → expand → use the result as the initial state →
write the expanded value back **only if** the shape actually changed **and** nothing is unresolved.

Concretely — one read of `localStorage`, one expansion, no second `getItem` and no `useMemo` (which would
recompute on every App re-render, because `layout/App.tsx:15` builds a fresh `dbs` object each time):

```ts
const [initial] = useState(() => {                       // lazy: runs once
  const stored = readSelectedTableNames();
  return { stored, ...expandDbTableNames(stored, dbs) };  // { stored, tableNames, unresolved }
});
const [selectedDbTableNames, setSelectedDbTableNames] = useState(initial.tableNames);
const [unresolvedDbs, setUnresolvedDbs] = useState(initial.unresolved);

useEffect(() => {                                        // mount only: the migration
  if (initial.unresolved.length > 0) return;             // no write while unresolved (D2, this section)
  if (JSON.stringify(initial.stored) === JSON.stringify(initial.tableNames)) return;
  writeSelectedTableNames(initial.tableNames);
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, []);
```

`unresolved.length > 0` ⇒ **no write**. Otherwise an empty/stale `dbs` cache would turn `["iam"]` into
`[]` and quietly destroy the saved selection — the failure being avoided is "user's choice disappears with
no explanation". The stored value survives and self-heals on the next mount once the schema is loaded
(navigating to Settings and back remounts the page, so a reload is not strictly required).

The effect is mount-only on purpose, with `react-hooks/exhaustive-deps` disabled for that one line —
without the comment the lint is unsatisfiable, since the point *is* to read the mount-time values. Giving it
`[initial, selectedDbTableNames]` instead would re-run it after every change, comparing the *mount-time*
stored value against the *current* selection — a no-op in the happy path, but it would rewrite storage from
a stale baseline. `onChange` already writes on every change; the effect exists only for the migration.

### D5 — no `tagRender`; the native tag tooltip stays

The tooltip is rc-select's own `title` attribute (the tooltip row of §1); the only way to remove it is `tagRender`,
which means re-implementing the tag and the `+ N …` overflow branch, and it would lose the standard
appearance. After D6 the tag carries a db prefix (`iam / users`), so a truncated label makes the tooltip
*useful* rather than redundant. Accepted: the tooltip can overlap the dropdown's first row; that is
browser placement we do not control.

### D6 — tag label gets the db prefix, via `treeNodeLabelProp`; the dropdown row is unchanged

Without a prefix, a leaf tag reads `users` — ambiguous across dbs. Child nodes get
`label: \`${dbName} / ${table.name}\``, parent nodes `label: dbName`, and the select gets
`treeNodeLabelProp="label"` (`getLabel` checks that prop first — the tag-text row of §1). The dropdown keeps rendering
`title`, so rows still read `users` under the `iam` group — no redundancy there.

### D7 — fetch with `Promise.allSettled`, rebuild `tablesRows` from scratch, surface failures

- Rebuilding instead of merging fixes the "deselected table is still queryable" bug (the `tablesRows` row of §1).
- `allSettled` rather than `all`: one deleted table must not blank out the other four. Rejected values are
  named in a dedicated error line, so the partial load is visible rather than silent.
- The load error gets **its own** state (`loadError`), not `result.err`: that field is owned by the code
  evaluator (`Query/index.tsx:83-99`) and is overwritten on every keystroke, so a load failure written
  there would vanish. A `cancelled` flag in the effect's cleanup drops stale responses.

### D8 — add the missing label, and an empty state

`/query` renders a bare `<TreeSelect>` (`Query/index.tsx:122-126`) with no label; once something is
selected the placeholder is gone and nothing on screen says what the control is for. `ViewPage` already has
`DB Tables Selector:` (`:178`). Both pages get that same line, and `/query` shows
`Please select at least one table.` instead of an empty result table when nothing is selected.

## 3. Landing points

| File | Change |
| --- | --- |
| `src/utils.ts` | New exports: `readSelectedTableNames()` / `writeSelectedTableNames(names)` (single owner of the shared key) and `expandDbTableNames(names, dbs)` returning `{ tableNames, unresolved }`. Pure, no React, no network. Drops db-level values into `unresolved` rather than inventing a table name |
| `src/utils.test.ts` | Cases in §4.3 |
| `pages/Query/index.tsx` | The D4 block verbatim (`useState` lazy init + `unresolvedDbs` + mount-only migration), a new `loadError` state, the mount-only migration effect (D4), the fetch effect rewritten per D7, `onChange` expanding before `setState` + `writeSelectedTableNames`, `treeData` nodes gaining `label` (D6), `treeNodeLabelProp="label"`, label line + empty state (D8) |
| `pages/ViewPage/index.tsx` | The same changes, minus D8's empty state (`renderTable` already guards `length > 0`, `:152`). The view-code effect (`:61-89`) and `renderTable` are untouched |
| `pages/Query/index.test.tsx` | **New file**, cases in §4.4 |
| `pages/ViewPage/index.test.tsx` | **New file**, one case per §4.5 — it guards against the two copies drifting |

**Left untouched**: `packages/github` (including `getTableRows`' signature and its own missing validation),
`constants.ts`, `layout/App.tsx`, the view-code loading path, `TreeSelect`'s `treeCheckable` /
`showCheckedStrategy` / `placeholder`, and every other page that reads the same key (`Settings/DbConnections`
only calls `removeItem`, `:68`).

## 4. Tests

### 4.1 Commands

```sh
cd packages/components
# NOT `npm run test -- --testPathPattern=...`: the outer script is `CI=true npm run test-cra`
# and the argument is eaten by the inner `npm run` (measured 2026-11-17 in
# docs/plans/2026-11-17-table-management-render-columns.md §4.1)
CI=true npx react-scripts test --watchAll=false --testPathPattern='(src/utils\.test|pages/(Query|ViewPage))'
npx tsc --noEmit --declaration false --declarationMap false --emitDeclarationOnly false
npx eslint src/utils.ts src/utils.test.ts src/pages/Query src/pages/ViewPage --ext .ts,.tsx
```

### 4.2 Fixture

- `dbs` for the tests: `{ iam: { name: 'iam', tables: [{ name: 'users', columns: [] }, { name: 'roles', columns: [] }] } }`
  cast to `types.DatabaseMap`. Do **not** rely on the value seeded in `setupTests.ts` (the `setupTests` row of §1).
- Component tests wrap in **both** providers: `AppContext.Provider` (`dbs`, `getTablesByDbName`,
  `getViewsByDbName`, `getViewByDbNameViewName` — `useAppContext` throws without it) and
  `CommonPageContext.Provider` with `{ appModes: [], githubDbV2 }`. Template:
  `pages/CreateDb/index.test.tsx:31-38`.
- `ViewPage` also needs a router: `<MemoryRouter initialEntries={['/_views/iam/v1']}>` +
  `<Routes><Route path="/_views/:dbName/:viewName" element={<ViewPage />} /></Routes>`
  (route shape from `layout/AppRoutes.tsx:44-51`).
- `localStorage` is a module-scope mock shared by all tests in a file (`src/setupTests.ts:7-38`): set the
  key in `beforeEach` and `removeItem` it in `afterEach`, or a previous test's selection leaks forward.
- CRA sets `resetMocks: true`: `jest.fn().mockResolvedValue(...)` must be set inside `it()` / `beforeEach`.

### 4.3 `src/utils.test.ts` (pure)

| # | Assertion |
| --- | --- |
| 1 | `expandDbTableNames(['iam/users'], dbs)` → `{ tableNames: ['iam/users'], unresolved: [] }` (a leaf passes through untouched) |
| 2 | `expandDbTableNames(['iam'], dbs)` → `['iam/users','iam/roles']` — this is the reported bug, at the unit level |
| 3 | `expandDbTableNames(['nope'], dbs)` → `{ tableNames: [], unresolved: ['nope'] }` — unknown db is reported, **not** turned into a table name |
| 4 | `expandDbTableNames(['empty'], dbs)` where `empty.tables === []` → `unresolved: ['empty']` (same rule: no table to name) |
| 5 | Dedupe: `expandDbTableNames(['iam','iam/users'], dbs)` → exactly the two leaves, `users` once |
| 6 | **Invariant**: every element of `tableNames` contains `/` for every input in cases 1-5 — the guard that keeps `undefined.data.json` unreachable (there is no runtime check in the fetch path on purpose, §6.4) |
| 7 | `readSelectedTableNames()` with no key → `[]`; `writeSelectedTableNames(['a/b'])` then read → `['a/b']` |

### 4.4 `pages/Query/index.test.tsx`

| # | Assertion |
| --- | --- |
| 1 | **Legacy migration + the display claim of D3**: storage holds `["iam"]`, `dbs` knows `iam` → `getTableRows` is called with `('iam','users')` and `('iam','roles')`, **never** with a `undefined`/empty second argument; `localStorage` is rewritten to the two leaves; and the selector still shows the single tag `iam` — assert `screen.getByTitle('iam')`, which pins both the collapse *and* the label coming from the node title (`rc-select` puts the label on the tag's `title`, §1) |
| 2 | Empty selection: storage absent → `getTableRows` not called at all, and `Please select at least one table.` is on screen (D8) |
| 3 | Unresolvable db: storage `["nope"]` → no fetch, a visible "cannot resolve" line, and `localStorage` **unchanged** (D4's no-write rule) |
| 4 | Partial failure: `users` resolves, `roles` rejects → the error line names `iam/roles` only, `getTableRows` was still called for `users`, and no `Uncaught (in promise)` is produced (D7's `allSettled`). What lands in `tablesRows` is not asserted: the default query code is `return [];`, so the table stays empty either way — this is the one D7 effect left to the manual check |

Boundary of this file, stated so it is not mistaken for coverage: **the click path inside the dropdown is
not simulated**. jsdom + rc-virtual-list + `testing-library/no-node-access` (which forbids
`document.querySelector` in this package) make checkbox clicks fragile. Cases 1/3 go through the same
`expandDbTableNames` the change handler uses, so the decision logic is pinned; what is *not* pinned is
"`onChange` calls `expand` before `setState`, and refuses to persist when `unresolved` is non-empty"
(the D2 rule) — that wiring is reviewed, not tested.

### 4.5 `pages/ViewPage/index.test.tsx`

One case, deliberately a duplicate of 4.4 case 1 (storage `["iam"]` → two table-level fetches, tag `iam`).
It exists only so a future edit to one page cannot leave the other on the old behaviour; if the two pages
diverge the plan's §5 fourth row is not met.

## 5. Acceptance

| Criterion | Gate |
| --- | --- |
| No request for `…/undefined.data.json` after selecting a db | §4.4 case 1 + 4.3 case 6 |
| Selecting a db loads every table of it | §4.4 case 1 |
| The selector still looks like it does today (one `iam` tag) | §4.4 case 1, §4.5 |
| Both pages behave the same | §4.4 + §4.5 |
| `localStorage` holds only `db/table` values | §4.4 case 1 (read back after mount) |
| A saved selection is never destroyed when the schema is unavailable | §4.4 case 3 |
| A deleted table no longer blanks the whole page, and is named in the UI | §4.4 case 4 |
| Deselecting a table removes it from `tablesRows` | **manual** (§6.3 explains why it is not a test) |
| Nothing else regressed | existing `Query`/`ViewPage` have no tests; the whole package is the safety net (`npm test -w packages/components`) |

Manual check after the fix, in this order:

1. reload `/query`, open the console → `localStorage.getItem('dbm_query_page_selected_table_names')` must
   already read table-level values (the migration ran on mount), and the Network panel shows exactly one
   request per table with no `undefined` in any URL;
2. in the code box type `return Object.keys(tablesRows).map((t) => ({ table: t }));` → the result table
   lists the loaded tables (this is how `tablesRows` is inspected; React state is not reachable from the
   console);
3. untick one table in the dropdown → that key disappears from step 2's output (D7's rebuild) and the tag
   for a partially selected db reads `iam / users` (D6);
4. tick the whole db again → one `iam` tag, and the selection is still table-level in `localStorage`.

## 6. Known boundaries

### 6.1 A single-table db always shows as the db name

`['iam/only']` conducts up to a fully-checked `iam`, so `SHOW_PARENT` displays `iam`. Same set, different
wording; no code path depends on the tag text.

### 6.2 Snapshot, not reference

A table added to the db later is not auto-selected (D1). The alternative — storing `db:iam` — is a format
change, not a tweak; it needs its own `unresolved`/render story for the prefix.

### 6.3 Deselecting is manual-verified only

Proving it in a test means driving the dropdown's checkboxes; see §4.4's boundary note. The behaviour is a
direct consequence of replacing `tablesRows` instead of merging into it, which is reviewable in one line.

### 6.4 No runtime guard in the fetch path

`expandDbTableNames` is the only writer of `selectedDbTableNames`, and it only emits `db/table` values
(§4.3 case 6). Adding a second check inside the fetch would create a second judgment point for the same
rule, which drifts. `packages/github` keeps its own missing validation — deliberately out of scope here
(the published `@db-man/github` has external consumers).

### 6.5 `unresolved` has two writers, and a stale one wins until the next mount

It is set by the mount migration (from the stored value) and by `onChange` (from the live value). Because the
tree's rows come from `dbs`, anything the user can click is normally resolvable; the exception is a db whose
`tables` is empty or whose schema entry is stale. In that case a click raises the warning and leaves the
selection alone (§2 D2). The mount-time value stays until the page is remounted, which is exactly when
D4's self-healing rewrite happens.

## 7. Verification of this plan's own claims (2026-11-18 23:25–23:40)

The owner asked "are you sure none of this is hallucinated?", so every claim was re-checked, and the ones
the whole design rests on were **measured** with a throwaway RTL probe
(`src/tmpProbeTreeSelect.test.tsx`, `antd` 5.21.5 / `rc-tree-select` 5.23.0 — 8 tests across two runs
(2.14 s for the first), deleted after the second). Quoted values below are that probe's `console.log`
output, not paraphrase.

| Claim | How checked | Result |
| --- | --- | --- |
| A value made only of leaves still shows **one collapsed `iam` tag** under `SHOW_PARENT` | probe A: `value={['iam/users','iam/roles']}`, `open`, `treeCheckable`, `SHOW_PARENT`, `treeNodeLabelProp="label"` | ✅ `tags = [{"text":"iam","title":"iam"}]`, and the db's own row reads `checked: true`. This is D3's mechanism, measured instead of inferred |
| …and in the **real controlled flow** (change fed back into `value`), the same holds after the second click | probe I: `useState` wrapper, click `users` then `roles` | ✅ `[I-after-users] tags = [iam / users]` → `[I] payloads = [["iam/users"],["iam"]]` → `[I-after-both] tags = [{"text":"iam"}]`. **Also proves the next row** |
| Ticking the tables **one by one** also emits `['iam']`, so this is not "the user clicked the wrong thing" | probe I, same run | ✅ the second click's payload is `['iam']`, not `['iam/users','iam/roles']` |
| The tag text comes from the node `title` / `treeNodeLabelProp`, not from the raw value | probe B (leaf `iam/roles`, **no** label prop) and probe C (`SHOW_CHILD` + label prop) | ✅ B: `tags = [{"text":"roles"}]` — a leaf would read `roles` without D6; C: two tags `iam / users` + `iam / roles` |
| A partially selected db therefore reads `iam / users` after D6 — i.e. **one intended visual change**, contradicting the first draft's "the UI must look the same" | probes E and I-after-users | ✅ `tags = [{"text":"iam / users"}]`. §0 and D6 were corrected; the first draft was self-contradictory here |
| Clicking the collapsed tag's × unchecks the whole db (it would have been the one way D3 breaks the ×) | probe D: click `.ant-select-selection-item-remove` on a `iam` tag whose value holds two leaves | ✅ `onChange payload = [[], [], {…, "triggerValue":"iam","checked":false}]` — the first argument is `[]`, so the db is cleared |
| Clicking the db row's checkbox emits `['iam']` | probe F (from `value={[]}`) | ✅ `onChange payload = [["iam"],["iam"],{…,"checked":true}]` |
| The §4.4 assertion recipe works | probe G: `screen.queryByTitle('iam')` on the collapsed tag | ✅ `true` — the label lands on the tag's `title` attribute, so `getByTitle` pins both the collapse and the label source |
| The tag tooltip is a native `title` and is removable only by `tagRender` | read `rc-select/es/Selector/MultipleSelector.js:76`, `:87-104`, `es/utils/commonUtil.js:23-33` | ✅ (read, not measured — nothing depends on it beyond D5's "we keep it") |
| `treeNodeLabelProp` is typed on antd's `TreeSelect` | `antd/es/tree-select/index.d.ts:19` + `rc-tree-select/es/TreeSelect.d.ts:86` | ✅ |
| `dbs` is synchronous, so a `useState` initializer may expand | `layout/App.tsx:15-17` | ✅ (corrects an earlier verbal claim that it was async). Also means `dbs` gets a **new identity on every App render**, which is why D4 uses a lazy `useState` instead of `useMemo` |
| `getTablesByDbName` throws for an unknown db | `layout/App.tsx:30-32` | ✅ so `expandDbTableNames` takes `dbs` and reads `dbs[dbName]?.tables`, never the throwing helper |
| Both pages lack `.catch` and both accumulate `tablesRows` | re-read `Query/index.tsx:71-81`, `ViewPage/index.tsx:47-59` | ✅ |
| Neither page has a test file | `ls pages/Query pages/ViewPage` | ✅ |
| Installed versions | `node -e require('rc-tree-select/package.json').version` → 5.23.0; antd 5.21.5 | ✅ |

**One probe was invalid and is reported as such**: an earlier run ticked the children with `value` hard-coded
to `[]`, which makes every click independent — it printed `["iam/users"]` then `["iam/roles"]` and would have
"disproved" the collapse claim. It proved nothing about accumulation; probe I (stateful wrapper) is the one
that counts. Recorded because the same mistake in the real test would silently mislead.

**Still unverified, and stated as such**: (a) the *browser* rendering (the probe measures jsdom; antd's CSS
could wrap or truncate differently — the manual check in §5 is where that gets settled); (b) that no third
reader of the shared storage key exists — checked with `grep -rn` across `src`: the two pages plus
`removeItem` in `Settings/DbConnections.tsx:68` and its test at `:49`; (c) the real GitHub requests, and
whether `allSettled`'s partial load behaves as expected against a live 404 (manual check, §5).

## 8. Implementation record

Implemented on 2026-11-18, following §2/§3 as written. Code is in **`8038651`** (6 files, +660/−44); this
document was committed separately, so the hash is the code change only. Not pushed, nothing released —
`@db-man/components` is published by `npm run release`, so the portal is unaffected until then.

Files, all in `packages/components`:

| File | State |
| --- | --- |
| `src/utils.ts` | +`readSelectedTableNames`, +`writeSelectedTableNames`, +`expandDbTableNames` / `ExpandedDbTableNames`. No React, no network, no `getTablesByDbName` (it throws for an unknown db — the pure function reads `dbs[name]?.tables` instead) |
| `src/utils.test.ts` | +8 cases: the six §4.3 cases plus the two `localStorage` ones |
| `src/pages/Query/index.tsx` | D4 block, `unresolvedDbs`, `loadError`, mount-only migration, D7 fetch, expanding `onChange`, `label` + `treeNodeLabelProp`, D8 label line and empty state |
| `src/pages/ViewPage/index.tsx` | The same, minus the empty state; the view-code effect and `renderTable` untouched |
| `src/pages/Query/index.test.tsx` | New, 4 cases (§4.4) |
| `src/pages/ViewPage/index.test.tsx` | New, 1 case (§4.5) |

Measured:

- Targeted suites: **3 suites / 22 tests** pass (`utils.test.ts` now holds 17, `Query` 4, `ViewPage` 1 — i.e.
  **13 new tests**). 4.1 s.
- Whole package: **51 suites / 401 tests** pass, 31.3 s. A first full run failed
  `TableManagementContainer › does not write dbcfg.json before the diff is confirmed` (12.4 s in, i.e. its
  own timeout under load); it passes in isolation (1.7 s) and on the second full run — pre-existing flake, no
  relation to this change.
- `tsc --noEmit`: clean. `eslint` on the six files: 0 errors, 1 warning —
  `react-hooks/exhaustive-deps` on `ViewPage/index.tsx`'s **view-code** effect (`githubDbV2` missing from
  its deps), which predates this change and which §3 says to leave alone.

Deviations from the plan, all small and deliberate:

1. **Empty selection clears the load state.** The D7 effect's first branch (`!githubDbV2 || nothing selected`)
   also does `setTablesRows({})` / `setLoadError('')`, so the "rebuild, never merge" rule holds for the
   zero-selection case too — otherwise deselecting everything would leave the previous rows queryable.
2. **The load error carries the reason**: `Failed to load table(s): iam/roles (Not Found)` rather than only
   the name. §4.4 case 4 asserts the name is present and that the *other* table is not named.
3. **`unresolved` is de-duplicated**, so a repeated db value produces one warning, not two.
