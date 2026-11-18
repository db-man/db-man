# Put the two creation entries in one navigation language: flatten `Management`, add a db-level Create Table, fix nav selection

- Date: 2026-11-18
- Scope: `packages/components` only. **No change to `packages/github`**, so `./rebuild_github.sh` is not needed
- Status: **implemented and committed — 2026-11-18** (see §8). Commits: `864afea` (sidebar),
  `ff68acb` (db landing page), `7cafa81` (top nav). Verification on the committed tree: 4 suites /
  15 tests green, `tsc --noEmit` clean, `eslint` clean
- Approval: approved 2026-11-18 (the owner said "开始实现"; D6 stayed **no**, as recommended)
- Related: the IA discussion at 23:19 on 2026-11-18 — `/create-db` and `/_management/iam/create` "sit far
  apart". This plan is scheme A of that discussion: keep the global/contextual split, fix what makes it
  read as two unrelated products
- Line-number baseline: `94592a4`, every line below re-checked with `grep -nE` on 2026-11-18
- Where: `packages/components/src/components/LeftSideMenu.tsx`,
  `packages/components/src/components/PageHeaderContent.tsx`,
  `packages/components/src/layout/PageLayout.tsx`,
  `packages/components/src/layout/DbTableLayout/Database.tsx`,
  `packages/components/src/layout/AppRoutes.test.tsx`

---

## 0. Goal and non-goals

**Goal**: a user who can find "Create DB" can also find "Create Table" without being told the URL. Both
read as "add a node to the schema tree I am looking at" — one at repo level, one at db level — instead of
one being a nav item and the other a hidden second click behind a single-child group.

Four concrete changes (§2 D1-D5), each independently shippable:

1. The db sidebar's `Management` group (one child, collapsed by default) becomes one flat item.
2. The db landing page (`/:dbName`) — which today lists tables and offers nothing else — gains the same
   action plus an empty state.
3. The top nav's `Create DB` moves next to the db entries it adds to, instead of being separated from them
   by `Query`.
4. `Create DB` / `Query` / `Settings` get a selected state; today they never highlight.

**Non-goals** (deliberate):

- **No URL change.** `/_management/:dbName/create` stays. It is printed in user-facing error strings
  (`pages/CreateTable/index.tsx:11`, `pages/TableManagement/index.tsx:14,22`), so renaming it to match
  `create-db` would break bookmarks and grep-able docs for zero user benefit (§1 row 9)
- **No unified `+ Create` dropdown.** Rejected in the discussion: a `Table` item there is meaningless
  without a current db, so the menu would need a disabled state to say what the sidebar already says
- **No new navigation region, no breadcrumb redesign.** `BreadcrumbWrapper` already renders
  `Home / iam` on `/_management/iam/create`, which is correct
- **No `<ul>` wrapper for the db landing list.** `Database.tsx:27-33` emits `<li>` inside a `<div>`, which
  is invalid HTML, but adding a list wrapper can change list styling; it is flagged here and left alone
  (`docs/plans/` discipline: one concern per change)
- **No change to `TableManagement`** (`/_management/:dbName/:tableName`), to the table action menu
  (`List` / `Create` / `Schema` / `Query` / `Insights`), or to `UserOutlined` being used as the icon for
  every table
- **No rename of the visible label** `Create DB` vs the page's `Create Database` h1 (`CreateDb/index.tsx:122`).
  Noted as a wart, not fixed here

## 1. Facts this plan is built on

| Fact | Evidence |
| --- | --- |
| `Create DB` is a top-nav item, visible on every page under the `/` layout | `PageHeaderContent.tsx:60-63` (the item itself; `:59` is `Query`), rendered by `PageLayout.tsx:22` |
| `Create Table` exists in exactly one place: the db sidebar's `Management` submenu | `LeftSideMenu.tsx:109-121` |
| That submenu is **collapsed** on its own page, so its child is not in the DOM at all | `LeftSideMenu.tsx:39-42` (`!tableName` → `openKeys: []`); measured on `/_management/iam/create`: the sider's `textContent` is `usersViewsManagement` and `getByText('Create Table')` is `null` (temporary RTL probe, 2026-11-18, deleted) |
| The sidebar renders on `/_management/:dbName/create` — the page is reachable, just not signposted | same probe: sider text `usersViewsManagement`; `PageLayout.tsx:25-33` gates on `dbName && dbs[dbName]`, both present |
| A **layout** route's `useParams()` sees its child's params, which is why `PageLayout` has a `dbName` at all | measured: a `path="/"` layout over `path="_management/:dbName/create"` logs `LAYOUT params = {"dbName":"iam"}`, and `useMatch('/_management/:dbName/create')` there returns a match (react-router 6.27). Source reading alone suggests the opposite — do not trust that reading |
| The top nav has **no** selected state on `/create-db`, `/query`, `/settings` | `PageHeaderContent.tsx:46` `selectedKeys={[params?.dbName || '']}`; on those paths `params.dbName` is `undefined`, so the key is `''`, which matches no item |
| `defaultSelectedKeys={['home']}` is dead, not a fallback | `PageHeaderContent.tsx:45-46` puts both props on one `<Menu>`; measured: `selectedKeys={['']}` + `defaultSelectedKeys={['home']}` renders **zero** `.ant-menu-item-selected` |
| antd menu items carry `role="menuitem"`, so role queries work in tests | `rc-menu/es/MenuItem.js:165` `role: role === null ? 'none' : role \|\| 'menuitem'`; measured in both `horizontal` and `inline` mode |
| The selected class name is `ant-menu-item-selected` | measured: `className = "ant-menu-item ant-menu-item-selected ant-menu-item-only-child"` |
| `{ type: 'divider' }` inside `items` renders a divider | typed: `node_modules/antd/es/menu/interface.d.ts:20` `ItemType = T \| SubMenuType \| MenuItemGroupType \| MenuDividerType \| null`; handled at `rc-menu/es/utils/nodeUtil.js:48`; measured: `.ant-menu-item-divider` present in both modes |
| **An icon changes the accessible name**: `{ name: 'Create Table' }` does **not** match an item with `icon={<PlusOutlined />}` | measured: exact query `false`, `/Create Table/` `true`; the icon renders `role="img" aria-label="plus"` (`@ant-design/icons@5.5.1`), so the name is “plus Create Table”. All §4 assertions on icon-bearing items use a regex |
| A db named `settings` / `query` / `create-db` is already shadowed by those routes, **regardless of declaration order** | measured: declaring `:dbName` **before** `settings` still renders the Settings page for `/settings` — v6 ranks a static segment above a dynamic one (`matchRoutes` scoring), it does not take order |
| Nothing links to `/_management/:dbName/create` except that one submenu item | `grep -rnE "_management/" src` → the only link to the **create** route is `LeftSideMenu.tsx:117`. `SchemaPage.tsx:194` links to the `:tableName` variant (schema management), `AppRoutes.tsx:53,61` are the declarations, the rest are doc strings: `CreateTable/index.tsx:11`, `TableManagement/index.tsx:6,14,22`, `SchemaPage.test.tsx:176` |
| The db landing page lists tables and offers no action and no empty state | `Database.tsx:22-46` — `renderTableList()` is bare `<li><Link>` |
| `Create DB` writes a db **into the current repo**, it does not create a repo | `CreateDb/index.tsx:52` `githubDbV2.createDatabaseSchema(dbConfig)` → `GithubDbV2.ts:441-448` `createFile({ path: getDbConfigPath(name) })`, and `getDbConfigPath` is `${repoPath}/${dbName}/dbcfg.json` (`:187-189`) |
| The two entries are therefore adjacent levels of one tree: repo → db → table | §0 goal + the row above; a db with zero tables is a legal schema (`CreateDb/index.tsx:18-22`, `tables: []`) |
| `/_management/:dbName/create` is reachable even though `/_management/:dbName/:tableName` also exists | `AppRoutes.tsx:52-67`; the static `create` segment outranks `:tableName`, so a table literally named `create` is shadowed — pre-existing, untouched |
| `LeftSideMenu` is part of the package's public surface | `src/lib.ts:12` — any prop added must be optional |
| Neither `PageHeaderContent` nor `LeftSideMenu` nor `Database` has a test file today | `ls src/components/*.test.tsx` shows neither of the first two; `layout/` has only `AppRoutes.test.tsx` and `BreadcrumbWrapper.test.tsx` |
| `AppRoutes.test.tsx` already provides the harness this plan needs | `AppRoutes.test.tsx:12-42`: `dbs` fixture + `AppContext.Provider` + `MemoryRouter` (`useAppContext` throws without the provider, `:9-11`) |
| `PlusOutlined` exists in the installed icon package and is unused in `src` today | `node_modules/@ant-design/icons/es/icons/PlusOutlined.js`, package version 5.5.1; `grep -rn PlusOutlined src` → no hits |
| `react-router` 6.27 provides `useMatch` for exactly this "am I on this URL" question | `node_modules/react-router/package.json` `"version": "6.27.0"` |

## 2. Decisions

Each one is the recommendation from the 23:19 discussion; say so only if you disagree.

### D1 — the sidebar gets **one flat item**, at the top, with a divider after it

`Management` → `Create Table`, `icon: <PlusOutlined />`, `label: 'Create Table'` (no `+` in the string: the
icon is the `+`, and the text then matches the page's own `<h1>Create Table</h1>`, `CreateTableForm.tsx:122`).
Followed by `{ type: 'divider' }`, then the tables, then `Views`, unchanged.

Placed at the **top**, not the bottom: the sider is `height: 100%` (`LeftSideMenu.tsx:69`), so a db with
twenty tables pushes a bottom item below the fold and would need sticky positioning to stay visible. The
current position (last) is what makes it invisible today; keeping it last would preserve the bug.

Rejected: keeping the group (a group with one child costs a click and carries no information);
moving it to the bottom behind a sticky footer (CSS work for a worse position).

### D2 — selected state comes from an optional `isCreateTablePage` prop

`PageLayout` computes `const isCreateTablePage = Boolean(useMatch('/_management/:dbName/create'))` and
passes it down; `LeftSideMenu` adds `isCreateTablePage?: boolean` (default `false`) and seeds
`selectedKeys` with `['create-table']` when it is true.

Why a prop rather than `useLocation()` inside the sidebar: `LeftSideMenu` is re-exported from `lib.ts:12`
and today takes all of its state as params-shaped props; a boolean keeps that shape, keeps one source of
"where am I" (the route match in `PageLayout`), and is testable by passing a prop. Optional + defaulted ⇒
non-breaking for any consumer.

Rejected: `useLocation()` inside the sidebar (two components then parse the URL independently);
adding a marker path segment such as `/_management/:dbName/create-table` (§0: no URL change).

### D3 — the db landing page gets the same action, as a primary button, plus an empty state

In `Database.tsx`, when `!tableName`: a `<Button type="primary" icon={<PlusOutlined />}>Create Table</Button>`
whose `onClick` calls `navigate('/_management/' + dbName + '/create')` — the page already has `dbName` from
`useParams` and no navigation hook.

`navigate` instead of `<Link>`: `<Button>` inside `<Link>` and `<Link>` inside `<Button>` both nest one
interactive element in another; `Button` has no `to`, so the handler is the honest wiring.

Below the list, when `getTablesByDbName(dbName).length === 0`, one line: `This db has no tables yet.`
`CreateDb` accepts `tables: []` (§1), so the empty db is a reachable state, and today it renders
`List of tables in DB:` followed by nothing.

Rejected: putting the button only on the sidebar (that is the current single-entry problem); a button on
`/` too (home is the db level; creation belongs to the level it creates into).

### D4 — `Create DB` moves next to the db entries, ahead of `Query`

Order becomes `Home | <db>… | Create DB | Query | Settings`.

Rationale: the item adds to the immediately preceding list; `Query` between them is what makes the two
creation entries read as unrelated. Accepted cost: with many dbs `Create DB` drifts right and can fall into
the `…` overflow — exactly what `Settings` already does today, so it is not a new failure mode.

Rejected: an icon-only `+` (loses the word `DB`, and next to a list of db names it is ambiguous — a `+`
could mean "add a db" or "add a table"); moving `Query` after `Create DB` instead (that keeps a page next
to an action and leaves the db list orphaned from its `+`).

### D5 — `selectedKeys` becomes a pure function of `(pathname, dbName)`

```ts
export const getSelectedNavKey = (pathname: string, dbName?: string) => {
  if (pathname.startsWith('/create-db')) return 'create-db';
  if (pathname.startsWith('/query')) return 'query';
  if (pathname.startsWith('/settings')) return 'settings';
  return dbName || 'home';
};
```

`defaultSelectedKeys` is deleted in the same edit: it is dead code while `selectedKeys` is controlled
(§1), and two sources of "which item is current" is the bug this decision removes.

No new ambiguity: a db named `settings`, `query` or `create-db` is already unreachable as a db page — a
static segment outranks `:dbName` in v6 (§1), so `/settings` is the Settings page no matter how the routes
are ordered. `/_management/settings/create` cannot match `/settings` either, because the function only
inspects the first segment, so a db named `settings` still highlights correctly on its own `_management`
page.

### D6 — **(optional; recommended: no)** stop rendering the 300px sider where there is no db

Measured: on `/create-db` the sider exists with empty content (§1 probe), leaving a blank 300px column.
Hiding it is `{dbName && dbs[dbName] ? <Sider …/> : null}` in `PageLayout.tsx:25`.

Recommended **no** for this round: it changes the frame of `/query`, `/settings` and `/` as well, it is
cosmetic, and it makes the three stages below non-independent. Say yes and it becomes a fifth stage.

## 3. Landing points

| File | Change |
| --- | --- |
| `src/components/LeftSideMenu.tsx` | `isCreateTablePage?: boolean` prop; `PlusOutlined` import (**no** `MenuDividerType` import: the literal is contextually typed by `items`); `selectedKeys` gains `['create-table']` when the prop is true; the `management` submenu (`:109-121`) is replaced by one flat item + `{ type: 'divider' }` at the top of `items` |
| `src/layout/PageLayout.tsx` | `useMatch` import, `isCreateTablePage` computed once, passed to `<LeftSideMenu>` (`:27-32`) |
| `src/layout/DbTableLayout/Database.tsx` | `useNavigate`; primary `Create Table` button; `This db has no tables yet.` when the table list is empty. `renderTableList` keeps its current markup (§0) |
| `src/components/PageHeaderContent.tsx` | `getSelectedNavKey` exported (named) next to the `withRouter(PageHeaderContent)` default export, and the inner component exported too so it can be rendered with explicit `params`; `selectedKeys={[getSelectedNavKey(location.pathname, params?.dbName)]}`; `defaultSelectedKeys` removed; `create-db` item moved ahead of `query` (`:60-63`); `useLocation` import |
| `src/components/PageHeaderContent.test.tsx` | **New file**, cases in §4.3 |
| `src/components/LeftSideMenu.test.tsx` | **New file**, cases in §4.4 |
| `src/layout/DbTableLayout/Database.test.tsx` | **New file**, the click-target case in §4.5 — the button navigates through `useNavigate`, so there is no `href` to assert |
| `src/layout/AppRoutes.test.tsx` | Three cases appended (§4.5); the existing three stay untouched |

**Left untouched**: `layout/AppRoutes.tsx` (no route change), `BreadcrumbWrapper` (`BreadcrumbWrapper.tsx`
already renders `Home / iam` there), `pages/CreateTable/*`, `pages/CreateDb/*`, `pages/TableManagement/*`,
`constants.ts`, `packages/github`.

## 4. Tests

### 4.1 Commands

```sh
cd packages/components
# NOT `npm run test -- --testPathPattern=...`: the outer script is `CI=true npm run test-cra`
# and the argument is eaten by the inner `npm run` (docs/plans/2026-11-17-table-management-render-columns.md §4.1)
CI=true npx react-scripts test --watchAll=false --testPathPattern='(src/components/(PageHeaderContent|LeftSideMenu)|src/layout/AppRoutes|src/layout/DbTableLayout/Database)'
npx tsc --noEmit --declaration false --declarationMap false --emitDeclarationOnly false
npx eslint src/components/PageHeaderContent.tsx src/components/LeftSideMenu.tsx \
  src/layout/PageLayout.tsx src/layout/DbTableLayout/Database.tsx --ext .ts,.tsx
```

The `tsc` line was run against the unchanged tree on 2026-11-18 and printed no diagnostics; the
`npx react-scripts test --testPathPattern=…` form was exercised the same day (the `npm run test --
--testPathPattern` short form is eaten by the inner `npm run`). The pattern itself will only resolve once
the new files exist, so run it after stage 1 creates the first one.

The three files touched are all in `packages/components`, so the full-tree `npm test` is not the gate
(see the "Verify what you changed" note in `AGENTS.md`); CI runs it anyway.

### 4.2 Fixture

- `dbs` as in `AppRoutes.test.tsx:12-25` (`iam` with one table `users`), plus a second entry
  `empty: { name: 'empty', description: '', tables: [] }` for §4.5 case 3.
- Every render wraps in `AppContext.Provider` — `useAppContext()` throws without it
  (`AppRoutes.test.tsx:9-11`). `getViewsByDbName` / `getViewByDbNameViewName` must be supplied even though
  these tests never read them (any db reaches `getViewsByDbName(dbName)` at `LeftSideMenu.tsx:103`).
- `PageHeaderContent` and `LeftSideMenu` render `<Link>`, so they need a router: `MemoryRouter`, no
  `Routes` needed when `params` is passed explicitly (that is why §3 exports the inner component).
- `PageHeaderContent` calls `localStorage` for the repo link (`:14-17`); the `setupTests.ts` mock covers it.
- Selection assertions use the `menuitem` role and `toHaveClass('ant-menu-item-selected')` — rc-menu puts
  `role="menuitem"` on the `<li>` (`rc-menu/es/MenuItem.js:165`, measured in both `inline` and `horizontal`).
  No `container.querySelector`: node access is what the existing component tests avoid.
- **Items with an icon need a regex name.** `PlusOutlined` renders `role="img" aria-label="plus"`, so that
  item's accessible name is `plus Create Table` and an exact `{ name: 'Create Table' }` matches **nothing**
  (measured). Every §4 query on an icon-bearing item uses `{ name: /Create Table/ }`; items without an
  icon (`Create DB`, `iam(1)`) may use exact strings.
- The `Database` click test renders the component directly under `<Routes>` with a sentinel sibling route
  (`path="/_management/:dbName/create"` → `<div>CREATE TABLE TARGET</div>`), so the navigation target is
  pinned without `CommonPageWrapper`, a token, or any network call. Click with `fireEvent.click` — the
  repo's existing form (`components/EditableTable/index.test.tsx:74`).
- CRA sets `resetMocks: true` (`AGENTS.md`); nothing here needs a mock, so no `jest.fn()` at module scope.

### 4.3 `src/components/PageHeaderContent.test.tsx`

| # | Assertion |
| --- | --- |
| 1 | `getSelectedNavKey` table: `('/create-db', undefined)` → `'create-db'`; `('/query', undefined)` → `'query'`; `('/settings', undefined)` → `'settings'`; `('/iam/users/list', 'iam')` → `'iam'`; `('/_management/iam/create', 'iam')` → `'iam'`; `('/_views/iam/v1', 'iam')` → `'iam'`; `('/', undefined)` → `'home'`; `('/demos', undefined)` → `'home'` |
| 2 | Rendered on `/create-db` with `params={{}}`: `getByRole('menuitem', { name: 'Create DB' })` has `ant-menu-item-selected`. This is the case that fails today |
| 3 | Rendered on `/iam/users/list` with `params={{ dbName: 'iam' }}`: the `iam(1)` item is selected **and** `Create DB` is not — the guard against D5 lighting up two items |
| 4 | Ordering (D4): `getAllByRole('menuitem')` reads `Home, iam(1), Create DB, Query, Settings` |

### 4.4 `src/components/LeftSideMenu.test.tsx`

| # | Assertion |
| --- | --- |
| 1 | `dbName="iam"`: `getByRole('menuitem', { name: /Create Table/ })` exists (regex — the item carries `PlusOutlined`, §4.2), and `getByRole('link', { name: /Create Table/ })` has `href="/_management/iam/create"`. Two queries, one because D1 made it a direct child and one because the URL must not change |
| 2 | `queryByText('Management')` is `null` — pins the flattening, and would fail if the group came back |
| 3 | `isCreateTablePage`: the `/Create Table/` item has `ant-menu-item-selected`, and no table action item does |
| 4 | Without `isCreateTablePage`, `dbName="iam" tableName="users" action="list"`: the `List` item is selected and `Create Table` is not — the sidebar's existing behaviour is unchanged |

### 4.5 `src/layout/AppRoutes.test.tsx`

| # | Assertion |
| --- | --- |
| 1 | `/iam`: `getByRole('button', { name: /Create Table/ })` is on screen next to the existing table links (existing case 3 keeps asserting the links). **No `href` assertion** — D3 wires a `Button` to `navigate()`, so the target is pinned by §4.6 instead |
| 2 | `/iam/users/list`: `getByRole('menuitem', { name: /Create Table/ })` still exists — D1's item survives a nested route |
| 3 | `/empty`: `This db has no tables yet.` is on screen **and** the button is still present — the empty state adds a line, it does not replace the action |

### 4.6 `src/layout/DbTableLayout/Database.test.tsx`

| # | Assertion |
| --- | --- |
| 1 | `render(<Database />)` at `/iam` inside `<Routes>` with a sentinel route for `/_management/:dbName/create` (§4.2); `fireEvent.click(getByRole('button', { name: /Create Table/ }))` → the sentinel text is on screen. This is the only assertion that the button goes where the sidebar item goes |

## 5. Acceptance

| Criterion | Gate |
| --- | --- |
| `Create Table` is reachable by clicking in the sidebar without expanding anything | §4.4 case 1, case 2 |
| Nothing in the sidebar is called `Management` any more | §4.4 case 2 |
| The db landing page offers `Create Table` and says so when the db is empty | §4.5 case 1, case 3 |
| That button goes to the same URL the sidebar item does | §4.6 case 1 |
| Being on `/_management/:dbName/create` highlights the sidebar item | §4.4 case 3 (prop) + manual check (routing hands it the prop) |
| `Create DB`, `Query`, `Settings` highlight when they are the current page | §4.3 case 2, plus §4.3 case 1 for the other two keys |
| Only one top-nav item is ever selected | §4.3 case 3 |
| Top-nav order is `Home, <db>…, Create DB, Query, Settings` | §4.3 case 4 |
| URLs unchanged; existing links and error strings still resolve | §4.4 case 1 (href) + `AppRoutes.tsx` untouched |
| Nothing else regressed | `CI=true npx react-scripts test --testPathPattern='(components|layout)'` before handing over — the broad run. Other tasks may have suites in flight in the same tree; run it, and report their failures instead of fixing them |

Manual check with `npm start` (no `./rebuild_github.sh` needed): open `/iam` → the button is next to the
table list; click it → `/_management/iam/create` renders with the sidebar's first item highlighted and no
`Management` group; open `/create-db` → `Create DB` is highlighted in the top nav; open `/query` and
`/settings` → each highlights its own item and nothing else.

## 6. Notes for the executor

- **Stages, in this order, each shippable on its own**: (1) D1+D2 sidebar flatten and its selection prop
  — this is the change that fixes the reported complaint; (2) D3 landing page; (3) D4+D5 top nav order
  and selection. Run §4.1 after each stage, not once at the end.
- **No commits without a fresh go-ahead.** The approval line above authorises the edits, not the commits:
  ask before each `git commit`, and stage only the files listed in §3 (other agents may have edits in
  flight — see `AGENTS.md` Boundaries).
- **This ships to users via `@db-man/components` only.** `db-man.github.io` is a thin shell that upgrades
  weekly (`AGENTS.md` Release), so nothing here touches the reusable workflows and no CLI release is
  involved: a `lerna publish` of `components` is the whole delivery.
- If D1's item turns out to collide visually with the sider's collapse trigger, report it rather than
  redesigning the sider. The trigger is `position: fixed; bottom: 0` with `paddingBottom: triggerHeight` on
  the sider (`node_modules/antd/es/layout/style/sider.js:30-33,47-50`), so a **bottom**-placed item would
  sit under it — which is the second reason D1 puts the item at the top.

## 7. Verification log (2026-11-18, before this plan was handed over)

Every fact in §1 was checked against the installed source or a throwaway render probe (probes were deleted;
`git status` clean for them). Four claims from the first draft of this plan were **wrong** and are corrected
in place — listed here so the executor does not reintroduce them:

| First draft said | What the probe showed | Now |
| --- | --- | --- |
| "`/settings` wins because `AppRoutes.tsx` declares it before `:dbName`" | Declaring `:dbName` **first** still renders Settings for `/settings` — v6 ranks by segment specificity, not order | §1 row 11, D5 |
| "assert `{ name: 'Create Table' }`" | `false` for an item with `icon={<PlusOutlined />}`; the icon's `aria-label="plus"` joins the name. `/Create Table/` matches | §4.2 bullet 4, §4.4 |
| "the landing button: assert `href="/_management/iam/create"`" | D3 uses `Button` + `navigate()`, so there is no `href` — the assertion could never pass | §4.5 case 1, new §4.6 |
| "`PageHeaderContent.tsx:59-64` is the `Create DB` item" | `:59` is the `Query` item; the `Create DB` item is `:60-63` | §1 row 1, §3 |

Probes run (RTL, `react-scripts test`, each a temp file under `src/layout/`, deleted after):

1. Layout route over `_management/:dbName/create` → `LAYOUT params = {"dbName":"iam"}`, `useMatch` returns a
   match. This is the mechanism behind the sidebar rendering at all.
2. `/iam`, `/_management/iam/create`, `/create-db` through the real `AppRoutes` → sider texts
   `usersViewsManagement`, `usersViewsManagement`, `""`; `getByText('Create Table')` `null` on all three
   (the submenu is collapsed, so its child is not mounted).
3. antd `Menu`, both modes → `role="menuitem"` on items, `ant-menu-item-selected` on the selected one,
   `.ant-menu-item-divider` for `{ type: 'divider' }`, and a trailing `li role="none"` empty item that
   `getAllByRole('menuitem')` ignores.
4. `selectedKeys={['']}` + `defaultSelectedKeys={['home']}` → zero selected items, i.e. the default prop is
   dead and `/create-db` currently highlights nothing.
5. Icon item accessible name: exact `false`, regex `true`; `.anticon-plus` has `aria-label="plus"`
   `role="img"`.

**Not verified, and stated as such**: the browser-level look of the flattened sidebar, the `…` overflow
behaviour of the top nav with many dbs, and whether the empty-state line reads well next to the table list.
Those are the manual checks in §5.

## 8. Implementation record (2026-11-18)

All three stages are done in one pass and committed as `864afea` (sidebar), `ff68acb` (db landing
page) and `7cafa81` (top nav). Files: `LeftSideMenu.tsx`, `PageLayout.tsx`, `DbTableLayout/Database.tsx`,
`layout/App.css`, `PageHeaderContent.tsx` (modified); `LeftSideMenu.test.tsx`,
`PageHeaderContent.test.tsx`, `DbTableLayout/Database.test.tsx` (new); `AppRoutes.test.tsx` (2 cases added).

Verification:

| Check | Result |
| --- | --- |
| `CI=true npx react-scripts test --watchAll=false --testPathPattern='(src/components/(PageHeaderContent\|LeftSideMenu)\|src/layout/AppRoutes\|src/layout/DbTableLayout/Database)'` | 4 suites, **15 tests green** |
| `npx tsc --noEmit --declaration false --declarationMap false --emitDeclarationOnly false` | no diagnostics |
| `npx eslint` on the 7 source/test files | no findings |
| `--testPathPattern='(components\|layout)'` (55 suites) | 54 pass; `TableManagementContainer › does not write dbcfg.json before the diff is confirmed` failed **only** in the parallel run and passes alone (1.7 s). No import path exists from `pages/TableManagement` to any file this plan touched (`grep` returns nothing), so this is the full-run contention `AGENTS.md` documents, not a regression |
| Existing behaviour kept | `AppRoutes.test.tsx`'s original 3 cases untouched and still green |

Deviations from the stages above, each deliberate:

1. **The empty state replaces the heading, it is not appended below it.** D3 said "below the list"; in
   practice `List of tables in DB:` followed by nothing and then `This db has no tables yet.` reads as a
   contradiction, so `Database.tsx` renders the hint **instead of** the heading + list when the db has no
   tables. §4.5 case 3's assertion (hint present, button present) still holds; `Database.test.tsx` also
   asserts the heading is gone.
2. **One line of CSS was added** — `.dbm-create-table-action { margin-bottom: 10px }` in `layout/App.css`.
   §3 did not list that file. Without it the `<Button>` and the following text node share a line, because
   "List of tables in DB:" is a bare text node, not a block. Matches the file's existing 10px convention.
3. **`tablesOfSelectedDb` moved from inside `renderTableList` to the component body** so the empty check
   can read it once instead of calling `getTablesByDbName` twice.
4. **Case mapping shifted**: §4.5 asked for three cases in `AppRoutes.test.tsx`; two were added there
   (button present on `/iam`; sidebar item selected on `/_management/iam/create` — the latter closes the
   "routing hands the prop over" row of §5 without a browser). §4.5's nested-route case is covered by
   `LeftSideMenu.test.tsx` case 4 (querying the item proves it exists while `tableName` is set), and its
   `/empty` case by `Database.test.tsx` case 2 — both avoid mounting `ListPage`, which would issue network
   calls from jsdom.

Left for the manual pass (§5): the browser-level look, the `…` overflow with many dbs, and whether the
flattened item at the top of the sider reads right next to the table list.
