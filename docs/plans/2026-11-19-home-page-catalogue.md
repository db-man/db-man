# Give `/` a real first screen: a catalogue of what can be read, and one click to the rows

- Date: 2026-11-19
- Scope: `packages/components` only. **No change to `packages/github`**, so `./rebuild_github.sh` is not needed.
- Status: **implemented and committed in `6cbec39` — 2026-11-19**; §8.4 (the look) is still unverified
- Approval: approved 2026-11-19 (the owner said "开始"; D1's grouping order and D4's default-to-list
  were both settled in conversation beforehand)
- Baseline: `f09e9d5` **plus** the `schema-sync-after-create` work, which was uncommitted in the tree at 00:10
  on 2026-11-19 and landed as `261b7ba` before this plan was implemented. That other session was editing
  `layout/App.tsx` and `contexts/AppContext.ts` at the time, so **every reference below locates by symbol,
  not by line number**, and the line numbers given are advisory only. `layout/AppRoutes.tsx`,
  `layout/DbTableLayout/Table.tsx` and `layout/DbTableLayout/Database.tsx` — the three files this plan edits
  — were **untouched** by that session.
- Where: `packages/components/src/pages/Home/` (new), `src/layout/AppRoutes.tsx`,
  `src/layout/DbTableLayout/Table.tsx`, `src/layout/DbTableLayout/Database.tsx`,
  `src/layout/App.css`

---

## 0. Goal and non-goals

**Goal**: two changes, independently shippable, that together take "read the rows of a table" from three
clicks to one.

1. `/` stops being an empty `<Outlet />` and becomes a **catalogue of what can be read**: one group per
   database, views first, then tables, each row a direct link to where the data is.
2. `/:dbName/:tableName` with no action stops rendering `List of actions in table:` and goes straight to
   the list, which is the only sensible default for a table.

**Non-goals** (deliberate):

- **Not** hiding the 300px sider where there is no db. D6 of
  `docs/plans/2026-11-18-create-entry-placement.md` settled that as **no** for this round; `/` inherits it
  and therefore renders beside an empty sider (§7).
- **Not** removing or rearranging the top nav's db entries. Whether the nav keeps listing dbs once `/`
  lists them is a separate decision (§8).
- **Not** a "recently visited" block. It needs a new localStorage key and a write path; it is the natural
  second stage, and it must not be smuggled into this one (D8).
- **Not** any row count, "last updated", or data preview. Every one of those is a GitHub API call per
  table, which breaks the zero-request rule in §1 row 6.
- **Not** building a visual language. antd `List` + `Typography` only (D6).

---

## 1. Facts this plan is built on

| # | Fact | Evidence |
|---|---|---|
| 1 | `/` currently matches the layout route and renders **nothing** in the content area: the root route declares children only, with no `index` child and no redirect, so `PageLayout`'s `<Outlet />` is null | `src/layout/AppRoutes.tsx` — `<Route path="/" element={<PageLayout />}>` followed by `settings` / `query` / `dbName` etc., no `index`. Verified by reading the whole file, not by grep |
| 2 | The db landing page links each table **without an action segment** | `Database.tsx`, `renderTableList`: `<Link to={`/${dbName}/${tName}`}>{tName}</Link>` |
| 3 | That address renders a **transfer page**, not data: `List of actions in table:` plus bare `<li>` for `list` and `create` | `Table.tsx`, the `!params.action` branch |
| 4 | The sider offers **five** actions per table (List / Create / Schema / Query / Insights), while that transfer page offers **two** | `LeftSideMenu.tsx` items array vs `Table.tsx`'s `['list', 'create']` — the transfer page is a half-finished thing, not an intended design |
| 5 | The live database is **one db, 3 tables, 2 views**, and both tables and views carry a `description` | `raw.githubusercontent.com/db-man/split-table-db/main/db_files_dir/iam/dbcfg.json` → `description: "iam database"`, tables `users`(12 cols)·`roles`·`access_log`, views `roles_users_count`·`role_count`, each view `{name, description, query}` |
| 6 | The first screen can only read localStorage: `dbs` is one lazy snapshot in `App.tsx` state, seeded from `LS_KEY_DBS_SCHEMA`. Reading it issues no request | `App.tsx`: `useState<types.DatabaseMap>(() => JSON.parse(localStorage.getItem(LS_KEY_DBS_SCHEMA) \|\| '{}'))` |
| 7 | Column count is available for free; row count is not | `table.columns.length` is in the snapshot; rows live in `db_files_dir/<db>/<table>.data.json` and need the API |
| 8 | `if (!dbs) return <Settings />` is **dead code** and must not be used as the empty-state test | `useState` is seeded with `JSON.parse(... \|\| '{}')`, which is never falsy — `{}` passes the guard |
| 9 | `views` is optional on a db and `description` is optional on both tables and views | `node_modules/@db-man/github/dist/types.d.ts`: `DatabaseSchema.views?: DbView[]`, `DbView.description?`, `DbTable.description` |
| 10 | `getTablesByDbName` dereferences `dbs[dbName].tables` with **no guard**, so it throws for an unknown name | `App.tsx` provider value, and the same shape in `dbs.ts`. Home must only ever call it with keys taken from `Object.keys(dbs)` |
| 11 | The test that clicks a table from `/iam` asserts the transfer page is shown — **this plan breaks it on purpose** | `AppRoutes.test.tsx`: `opens and highlights the table group when its content link is clicked` expects `List of actions in table` |

---

## 2. Decisions

### D1 — `/` is a catalogue page, not a redirect

A redirect to "the first db" would have to pick a db, and picking one is a default chosen on the user's
behalf — the thing this repo has repeatedly declined to do. A catalogue is explicit: it names what exists
and lets the user choose. It also degrades correctly to 1 db (one group, not one full-screen card) and to
0 db (onboarding, D5).

### D2 — Group order inside a group: **views first, then tables**

A view is a presentation someone already configured — columns, filters, ordering — so it is closer to "a
thing I read" than a raw table is, and it is the only entry that assumes no schema knowledge. Tables follow
because they are where the occasional schema work starts. Within each group the two lists are separated by
a `Typography.Text type='secondary'` sub-heading, not by a collapse: at 3 tables and 2 views a collapse
hides content for no gain.

### D3 — Every row links straight to where the data is

| Row kind | Link |
|---|---|
| view | `/_views/<db>/<viewName>` |
| table | `/<db>/<tableName>/list` |

Tables deliberately do **not** link to `/<db>/<tableName>`: that address is the transfer page (fact 3), and
even with D4 turning it into a redirect, linking to the final URL keeps the browser history clean — one
entry, no bounce.

### D4 — `/:dbName/:tableName` with no action redirects to `list`

Implemented in `Table.tsx` in place of the `List of actions in table:` block:

```tsx
{!params.action && <Navigate to='list' replace />}
```

`to='list'` is **relative** on purpose: `Table` is rendered inside the `:tableName` route, so the router
resolves it against the current location and produces `/<db>/<table>/list` without this file knowing the
parent's shape. `replace` is required — without it the transfer URL stays in history and Back re-enters the
redirect.

The `List of actions in table:` markup and its two `<li>`s are **deleted**, not kept as a fallback: the
sider already exposes all five actions (fact 4), and a table's default face should be its rows.

### D5 — Empty state is keyed on `Object.keys(dbs).length === 0`

Not on `!dbs` (fact 8). The empty state is a short paragraph plus the existing `Create DB` action, and it
is the same screen a brand-new visitor reaches, which is what today's blank page fails to provide.

### D6 — Presentation: antd `List` inside `Typography`, no new tokens

```tsx
<Typography.Title level={4}>{dbName}</Typography.Title>
<Typography.Text type='secondary'>{dbSchema.description}</Typography.Text>
<List
  size='small'
  dataSource={rows}
  renderItem={({ title, subtitle, href }) => (
    <List.Item>
      <Link to={href}>{title}</Link>
      {subtitle && <Typography.Text type='secondary'>{subtitle}</Typography.Text>}
    </List.Item>
  )}
/>
```

This also fixes an existing defect: `Database.tsx` and `Table.tsx` both emit `<li>` with no `<ul>` around
it, which is invalid HTML that the browser silently repairs.

### D7 — The secondary line is the item's own `description`, falling back to the column count

`description` is the author's own words ("The count of users for each role") and costs nothing; `12 columns`
is the fallback when a table has no description. Both come from the snapshot (facts 5, 7). Showing `12
columns` when a description exists would be noise.

### D8 — No "recently visited" in this plan

It is the single most valuable addition for a user who mostly reads rows, but it needs a new storage key, a
write path on every table visit, and a prune rule. Adding it here would turn a two-file change into a
state-management change. Listed in §8 as the agreed next stage.

---

## 3. Landing points

| File | Change |
|---|---|
| `src/pages/Home/index.tsx` | **New.** `useAppContext()` → `Object.keys(dbs)`; map each db through D2/D3/D5/D6/D7. No effects, no state, no requests. |
| `src/pages/Home/index.test.tsx` | **New.** §4.3. |
| `src/layout/AppRoutes.tsx` | Add `<Route index element={<Home />} />` as the **first child** of the `/` route. `index` is a react-router v6 keyword and needs no `path`. |
| `src/layout/DbTableLayout/Table.tsx` | Replace the `!params.action` block with `<Navigate to='list' replace />` (D4). Import `Navigate` from `react-router-dom`. |
| `src/layout/DbTableLayout/Database.tsx` | Append `/list` to the table link (D3). Keeps the landing page from taking a redirect hop. |
| `src/layout/App.css` | One rule for the catalogue's bottom action strip, only if the buttons sit on the same line as text (same problem `create-entry-placement` §8 hit with `.dbm-create-table-action`). Add it **only if** the browser shows it; do not pre-emptively. |

No change to `PageLayout`, `PageHeaderContent`, `LeftSideMenu`, or anything under `packages/github`.

---

## 4. Tests

### 4.1 Commands

```sh
cd packages/components
CI=true npx react-scripts test --watchAll=false --testPathPattern='pages/Home'
CI=true npx react-scripts test --watchAll=false --testPathPattern='AppRoutes|Database'
npx tsc --noEmit -p packages/components/tsconfig.json
```

Not `npm run test -w packages/components -- --testPathPattern=...`: the outer script is
`CI=true npm run test-cra` and the argument is eaten by the inner `npm run`
(`docs/plans/2026-11-17-table-management-render-columns.md` §4.1).

### 4.2 Fixture

One fixture with **two** dbs, because the multi-db case is the reason D1 exists and a one-db fixture cannot
tell a group from a page:

- `iam`: `description: 'Identity and access management'`, views `[{name:'role_count', description:'Users per role'}]`,
  tables `[{name:'users', columns:[12 items]}, {name:'roles', columns:[]}]`
- `shop`: `description: ''`, **no `views` key at all** (fact 9 — the optional field must not throw),
  one table with no `description` (to exercise D7's fallback)

`resetMocks: true` is on in `packages/components`, so any `jest.fn()` implementation goes inside
`it()` / `beforeEach()`, never at module scope.

### 4.3 `src/pages/Home/index.test.tsx`

| # | Case |
|---|---|
| 1 | Renders one heading per db, in `Object.keys` order |
| 2 | Views come before tables **within a group** — assert document order, not just presence (compare `compareDocumentPosition`, or collect all links per group and check the array) |
| 3 | A table row links to `/<db>/<table>/list`; a view row links to `/_views/<db>/<viewName>` |
| 4 | A db with no `views` key renders its tables and does not throw |
| 5 | A table without `description` shows `<n> columns`; a table with one shows the description |
| 6 | `dbs = {}` renders the onboarding text and a `Create DB` link, and renders **no** group heading |
| 7 | No `fetch` / octokit call happens (the whole screen is the snapshot — this is fact 6 as an assertion) |

### 4.4 `src/layout/AppRoutes.test.tsx`

- `opens and highlights the table group when its content link is clicked` currently expects
  `List of actions in table` (fact 11). After D4 the click lands on `/iam/users/list`, which renders
  `DbTablePage` and therefore wants a token and a network. Change it to assert the **sidebar outcome** it
  was really written for (group expanded, `ant-menu-submenu-selected`), and assert the transfer text is
  **absent**; mock `pages/DbTablePage/DbTablePage` so the list body is a stub.
- Add one case: `renders the catalogue at "/"` — a `users` link exists and its `href` ends with
  `/list`.
- Leave `renders "db not found" when the db has no schema` and `lists the tables of the db when the route
  only has a dbName` as they are; `/foo` and `/iam` are unaffected.

### 4.5 `src/layout/DbTableLayout/Database.test.tsx`

One new assertion: the table link's `href` ends with `/list`.

---

## 5. Acceptance

| # | Observable |
|---|---|
| 1 | `/` shows the `iam` group with its 2 views and 3 tables, no blank area, no spinner |
| 2 | Clicking `users` on `/` lands on `/iam/users/list` in **one** click |
| 3 | Loading `/iam/users` directly ends on the list too, and Back does not bounce |
| 4 | `dbs` cleared in localStorage → `/` shows the onboarding text and `Create DB`, not a blank page |
| 5 | The 300px sider is still there and still empty on `/` (D6 of the previous plan is unchanged) |
| 6 | No network request is issued while `/` renders |

---

## 6. Notes for the executor

- The catalogue needs a max content width. Without the sider there is nothing to stop a 3-row list from
  stretching across a 1600px window; `maxWidth: 720` on the page container is enough and keeps the eye at
  the left edge, aligned with the `Create DB` strip.
- Do not add a `key` on the group wrapper only — react will reuse list rows across groups if the row keys
  are bare table names, and `users` can exist in two dbs.
- `getTablesByDbName` / `getViewsByDbName` throw for an unknown db (fact 10). Reading them through
  `Object.keys(dbs)` makes that unreachable; do not "fix" the provider in this plan.
- The other session is editing `App.tsx` and `AppContext.ts` in the same working tree. Do not stage or
  commit those files as part of this change, and re-read them before editing anything near the provider.

---

## 7. Known consequence: the empty sider stays

`/` renders inside `PageLayout`, so it inherits the 300px sider and the empty gutter to its left. D6 of
`create-entry-placement` chose to leave it. This plan does not reopen that decision, but the catalogue is
the first screen where the cost is visible: on `/` the sider holds nothing while the catalogue holds the
only content. If the catalogue ships and the sider still looks like a hole, that is the moment to revisit
D6 with a concrete screen to point at — not before.

---

## 8. Implementation record (2026-11-19, landed as `6cbec39`)

### 8.1 What landed

| File | What changed |
|---|---|
| `src/pages/Home/index.tsx` | New. `useAppContext()` → `Object.keys(dbs)`; per db: title, description, `Views` list, `Tables` list, action strip. No effects, no state, no requests. |
| `src/pages/Home/index.test.tsx` | New. 7 cases. |
| `src/layout/AppRoutes.tsx` | `<Route index element={<Home />} />` as the first child of the `/` route (D1). |
| `src/layout/DbTableLayout/Table.tsx` | The `!params.action` branch is now `<Navigate to='list' replace />` (D4); the transfer markup is gone, and with it that file's bare `<li>`. |
| `src/layout/DbTableLayout/Database.tsx` | Table links carry `/list` (D3). |
| `src/layout/App.css` | `.dbm-home`, `.dbm-home-db`, `.dbm-home-group`, `.dbm-home-actions` — the 720px cap from §6. |

Staged as exactly these eight paths. The tree also held `docs/plans/2026-11-18-page-shell-full-height.md`,
a status backfill belonging to the concurrent task; it was neither staged nor touched.

### 8.2 Deviations from this plan

1. **§4.3 case 7 ("no fetch / octokit call") was dropped, not implemented.** The assertion cannot be
   written here: `Home` never imports the GitHub client, so mocking it would be vacuously true, and jsdom
   has no `fetch` to spy on. The first attempt used `container.querySelector('.ant-spin')`, which
   `eslint` rejects (`testing-library/no-container`) — adding a lint exemption to keep a weak assertion
   was the wrong trade. Zero requests is a structural property of this component (its only input is the
   context), and it is now stated in the component's doc comment instead of pretended as a test.
2. **D6's second half was not executed.** D6 says the catalogue "also fixes" the bare `<li>` in
   `Database.tsx`; §3's landing-point table lists only the link change for that file. §3 won, so
   `Database.tsx` still emits `<li>` with no `<ul>` around it. `Table.tsx`'s half is gone for free because
   the whole block was deleted. **Needs a decision:** fix `Database.tsx`'s list too, or leave it.
3. **`1 column`, not `1 columns`.** Discovered while writing the test: the naive `${n} columns` reads
   "1 columns". `subtitleOf` now has three branches — `no columns` / `1 column` / `n columns`. Not in the
   plan; recorded because the fixture asserts the singular.
4. **§4.1's `tsc` command was wrong.** `npx tsc --noEmit -p packages/components/tsconfig.json` fails with
   `TS5053: Option 'emitDeclarationOnly' cannot be specified with option 'noEmit'` — that tsconfig sets
   `emitDeclarationOnly`. The working form is
   `npx tsc -p packages/components/tsconfig.json --noEmit --emitDeclarationOnly false`.

### 8.3 Verification

| Check | Result |
|---|---|
| `pages/Home` alone | 1 suite / 8 tests green (2.3 s) |
| `AppRoutes` + `DbTableLayout/Database` + `pages/Home` | 3 suites / 18 tests green |
| `src/(pages|layout)` — the changed surface | **25 suites / 227 tests green** |
| `tsc --noEmit --emitDeclarationOnly false` | no diagnostics |
| `eslint` on the 6 touched files | exit 0, no output |
| dev server (`localhost:3000`) | bundle rebuilt; `No database yet` and `no tables or views yet` are present in it, so the new code is what the browser is running |

**Contract change, on purpose:** `AppRoutes.test.tsx › opens and highlights the table group when its
content link is clicked` used to assert the transfer screen; it now asserts that screen is **absent** and
that the stubbed list page is rendered. The test's real subject — the sidebar group opening and marking
itself current — is unchanged. `DbTablePage` is stubbed with a string-returning component, because a
`jest.mock` factory is hoisted above the imports and cannot reference the `React` binding.

### 8.4 Not verified

- The browser's actual look: spacing of the two group labels, whether the 720px cap reads well beside the
  empty 300px sider (§7), and whether `.dbm-home-actions` needs its own rule at all. These need eyes, not
  a probe.
- The dev server's hot reload of `App.css` — a hard refresh may be needed before judging §7.

---

## 9. Next stages (explicitly out of scope here)

1. **Recently visited** (D8). Unlocks "continue where I left off", the single biggest win for someone who
   mostly reads rows. Needs one key, one write on table visit, one prune rule.
2. **Top nav vs catalogue.** `PageHeaderContent` lists every db as a nav item, and `/` now lists them too.
   With 1 db that is 100% overlap; with many it is a nav that overflows into antd's `…`. Candidate: drop
   the db entries from the nav and keep Home / Create DB / Query / Settings. This reverses part of D4 in
   `create-entry-placement` — it needs its own decision, not a drive-by edit.
3. **`Database.tsx` as a real db landing page.** It currently shows a `Create Table` button and a bare
   list. Once `/` owns the catalogue, the db landing page is arguably redundant — but it is the target of
   every top-nav db link, so removing it is a navigation change, not a cleanup.
