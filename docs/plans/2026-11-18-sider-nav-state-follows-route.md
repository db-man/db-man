# The sidebar's open state follows the route, and a table page with no action still highlights its table

- Date: 2026-11-18
- Scope: `packages/components` only. **No change to `packages/github`**, so `./rebuild_github.sh` is not needed
- Status: **done 2026-11-18 — `8d38d52`** (`packages/components`). D1 (`getAnchorOpenKey` +
  route-following `useEffect`) and D2 (`selectedKeys` falling back to the table's key) are in; §4.1's
  three gates passed before the commit (§8). §5's browser check is a manual step, still open
- Approval: approved 2026-11-18
- Reported: 23:33 on 2026-11-18 — "点右侧 content 区域的 users 链接，左侧 users submenu 不会展开" (with screenshot of `/iam`)
- Related: `docs/plans/2026-11-18-create-entry-placement.md` — **implemented and committed while this plan
  was being written** (`864afea`, `ff68acb`, `7cafa81`, `c7247de`). It already rewrote the `items` array of
  the same file, so this plan builds on top of it (§6)
- Baseline: `c7247de`. Every line number below was re-checked against that commit; §3 also locates each
  change by symbol, because the block this plan edits is the last part of the file that has not moved
- Where: `packages/components/src/components/LeftSideMenu.tsx`,
  `packages/components/src/components/LeftSideMenu.test.tsx` (exists, committed in `864afea`),
  `packages/components/src/layout/AppRoutes.test.tsx`

---

## 0. Goal and non-goals

**Goal**: clicking a table anywhere — the right-hand list on `/:dbName`, a breadcrumb, a back button —
leaves the sidebar showing **where you are**: that table's group is open and marked current. Today it does
neither, so the click looks like it did nothing (§1 rows 1-2).

Two independently shippable changes (§2):

1. `openKeys` stops being a mount-time snapshot and becomes a function of the route.
2. `/:dbName/:tableName` (no action segment) stops asking for a menu key that does not exist.

**Non-goals** (deliberate):

- **No URL change, no route change.** `/:dbName/:tableName` stays a real page (`Table.tsx` lists its
  actions, `Table.tsx:8-21`; `AppRoutes.tsx:72-76` plans to split it later). Pointing the table links at
  `/:dbName/:tableName/list` instead is rejected in §2 D2: it would delete the only entry to that page
- **No `useLocation()` inside the sidebar.** It is exported from `lib.ts:12` and takes all of its state as
  props; reading the URL itself would give two components independent opinions about the current page
  (same argument as create-entry §2 D2)
- **No prefixing menu keys with `dbName`.** My first read of this said bare table names were a latent
  `Duplicated key` hazard. They are not: one `Menu` only ever renders the tables of one db, and D1 replaces
  the whole array on every route change, so nothing from another db survives (corrected in §7)
- **No change to the table action children** (`List` / `Create` / `Schema` / `Query` / `Insights`), to
  `Create Table`'s placement, or to the `Views` group
- **No persistence of open state** across reloads (no `localStorage`, no query param)

## 1. Facts this plan is built on

All measured on 2026-11-18 with throwaway RTL probes (three temp files under `src/layout/`, all deleted; §7
has the raw dumps).

| Fact | Evidence |
| --- | --- |
| Clicking a table on `/:dbName` does **not** open that table's group | `/iam` → click the `users` link → sider `textContent` is still `Create TableusersrolesViews`, `.ant-menu-submenu-open` count 0, no `List` link in the DOM |
| …and it does not highlight anything either | same probe: sider `.ant-menu-item-selected` count 0 |
| A full page load of the same URL **does** open it | `render(<AppRoutes />)` at `/iam/users` → `.ant-menu-submenu-open` = `users`, sider text `Create TableusersListCreateSchemaQueryInsightsrolesViews` |
| …but even then nothing is highlighted | same probe: sider `.ant-menu-submenu-selected` 0, `.ant-menu-item-selected` 0 |
| With an action segment, both open and highlight work | `/iam/users/list` → `users` `li` has `ant-menu-submenu-open ant-menu-submenu-selected`, and the `List` item has `ant-menu-item-selected` |
| Cause 1: `openKeys` is a `useState` initializer, i.e. it runs once per mount | `LeftSideMenu.tsx:37-52` — `useState<string[]>(() => …)`; the value is computed from props and never recomputed |
| The component does **not** remount on that navigation | `PageLayout` is the element of the parent route (`AppRoutes.tsx:25`); `/iam` → `/iam/users` only changes params of the same matched route, so the same `LeftSideMenu` instance is reused. The first measurement row above proves it independently: a remount would re-run the initializer with `tableName='users'` and open the group, which does not happen |
| Cause 2: with no action, `selectedKeys` holds a key that exists nowhere | `LeftSideMenu.tsx:64-68` builds `${dbName}-${tableName}-${action}`; `action` defaults to `''` (`:31`), giving `iam-users-`, while real keys are `iam-users-list` etc. (`:94-111`) |
| A parent key in `selectedKeys` **does** mark the SubMenu selected | raw antd `Menu`, `selectedKeys={['users']}` → `li.ant-menu-submenu ant-menu-submenu-inline ant-menu-submenu-selected` |
| A child key marks its parent selected too, via `childrenSelected` | same probe with `selectedKeys={['users-list']}` → parent gets `ant-menu-submenu-selected`; source: `rc-menu/lib/SubMenu/index.js:94,245` + `hooks/useKeyRecords.js:75-84` |
| `role="menuitem"` is on the **title `div`**, the classes are on the **parent `li`** | measured: title `DIV.ant-menu-submenu-title` with `aria-expanded="true"`; the `li` is `role="none"` and carries `ant-menu-submenu-selected`. Assertions must not put `toHaveClass` on the `menuitem` node (§4.2) |
| `aria-expanded` on the title is a usable open-state assertion | measured `"true"` when open and `"false"` when collapsed — the attribute is always present, not omitted (§7 probe G) |
| The `Table` page's own table list is not rendered when `tableName` is present | `Database.tsx:43` — `{!tableName && …}`, so `/iam/users` shows only `List of actions in table` |
| The right-hand list still links to `/:dbName/:tableName`, not `/list` | `Database.tsx:34` |
| `Table.tsx`'s own action links read lowercase `list` / `create`, so they cannot collide with the sidebar's `List` / `Create` | measured on `/iam` after clicking `users`: `getAllByRole('link', { name: 'List' })` is `[]` while a link `list` → `/iam/users/list` exists. Name matching is case-sensitive. The empty result is also a third reproduction of the bug — the sider contributed no `List` at all |
| `LeftSideMenu` has a test file now, with 4 cases (committed in `864afea`) | `src/components/LeftSideMenu.test.tsx` — fixture `iam` + one table `users`; helpers `renderMenu`, `CREATE_TABLE_NAME` |
| A mount costs **two** renders: the effect stores a fresh array with the same contents | measured on a copy of the component with D1 applied: a render counter reads 2 after one mount (§7 probe J) |
| The table SubMenu's accessible name is **`user users`**, not `users` | measured: `getByRole('menuitem', { name: 'users' })` → null, `{ name: 'user users' }` → found. `UserOutlined` renders `aria-label="user"` — the same trap create-entry §4.2 recorded for `PlusOutlined`. Every query on a table SubMenu must avoid the exact name (§4.2) |
| A plain item carries **no** `aria-expanded`; only a SubMenu title does | measured dump on the real component: `Create Table → null`, `users → "true"`, `List/Create/Schema/Query/Insights → null`, `roles → "false"`, `Views → "false"`. This is what makes §4.2's helper filter correct |
| `types.DatabaseMap` fixture already used by two test files | `AppRoutes.test.tsx:12-25`, `LeftSideMenu.test.tsx:9-22` |
| The repo already treats "verify what you changed" as the gate | `AGENTS.md` Commands — changed `components` only ⇒ the targeted run in §4.1 |

## 2. Decisions

### D1 — `openKeys` is derived from the route by a pure function, then replaced on route change

One exported helper, one initial value, one effect. The helper is the **only** definition of "which group
should be open", so the first render and every later navigation cannot disagree:

```ts
export const getAnchorOpenKey = (
  tables: ReadonlyArray<{ name: string }>,
  tableName: string,
  viewName?: string
): string => {
  if (viewName) return VIEWS_KEY;
  if (!tableName) return '';
  return tables.some(({ name }) => name === tableName) ? tableName : '';
};
```

```tsx
const tables = getTablesByDbName(dbName);
const anchorOpenKey = getAnchorOpenKey(tables, tableName, viewName);
const [openKeys, setOpenKeys] = useState<string[]>(() =>
  anchorOpenKey ? [anchorOpenKey] : []
);
useEffect(() => {
  setOpenKeys(anchorOpenKey ? [anchorOpenKey] : []);
}, [dbName, anchorOpenKey]);
```

Replacement, not merge: the open state means "where am I", so it should not accumulate. Behaviour contract —
**measured, not merely designed**: a copy of the component with D1/D2 applied passed all seven rows below
(§7 probe J), including the two that are easy to get wrong (a hand-opened group survives a same-anchor
navigation; a db change resets it).

| Event | `openKeys` |
| --- | --- |
| Navigate `/iam` → `/iam/users` | `['users']` (was `[]`) |
| Navigate `/iam/users` → `/iam/users/list` | unchanged — anchor is still `users` |
| Manually expand `roles` on `/iam/users/list` | `['users', 'roles']` |
| …then click `roles` → `List` | `['roles']` — `users` closes, because the route moved |
| Navigate back to `/iam` | `[]` |
| Navigate to a view route (`/_views/iam/v1`) | `['views']`, even if a table name is also present |
| Navigate to a table that is not in the schema | `[]` |

`dbName` **is** in the dependency list even though the effect body does not read it: switching db is a
different context and must reset any group the user opened by hand, including the case where both dbs have a
table of the same name (then `anchorOpenKey` does not change, and only `dbName` can trigger the reset).
`react-hooks/exhaustive-deps` accepts that extra dependency — measured with a throwaway file through this
repo's eslint config, which printed nothing (§7).

Known and accepted: on mount the effect runs once more and stores a fresh array with the same contents, so
one extra render happens — **measured: 2 renders per mount** (probe J). Comparing contents first would avoid
it; on a 5-item menu that is not worth the code (and `setOpenKeys(prev => …)` returning `prev` is the only way
React can bail out).

Rejected: **A2, non-controlled + remount** (`defaultOpenKeys` plus a `key` prop from `PageLayout`) — the
whole menu unmounts on navigation, losing the collapse animation and the sider's scroll position, and
`LeftSideMenu` is a public export (`lib.ts:12`) whose correctness would then depend on the caller passing a
key. **A3, controlled but merging** (`[…prev, anchor]`) — it never removes anything, so the state slowly
becomes a log of everywhere you have been, and a hand-opened group survives into the next db; that is the
opposite of "the menu shows where I am". **Reading `useLocation()` in the sidebar** — see §0.

### D2 — with no action segment, `selectedKeys` falls back to the table's own key

```tsx
} else {
  selectedKeys = tableName
    ? [action ? encodeTableActionKey(dbName, tableName, action) : tableName]
    : [];
}
```

`tableName` is exactly the SubMenu's key (`LeftSideMenu.tsx:89`), and rc-menu marks a parent selected when
its own key is in `selectedKeys` (§1). So `/iam/users` highlights `users` — the same highlight
`/iam/users/list` already produces one level down.

The `isCreateTablePage` branch (create-entry D2) stays first: that page has no `tableName`, and its flat item
must win when both could apply.

Rejected: **pointing the table links at `/:dbName/:tableName/list`** (`Database.tsx:34`) — it fixes the
highlight as a side effect but deletes the only visible route to the actions page (`Table.tsx`), which
create-entry §0 keeps on purpose. **Highlighting nothing** — that is the bug reported.

### D3 — no change to what "current" means for the `Views` group

`viewName` already wins over `tableName` in both places that decide state — the initializer (`:37-52`, which
D1 replaces) and `selectedKeys` (`:62-63`) — and a route cannot carry both. D1's helper keeps that order
(`if (viewName) return VIEWS_KEY` before the table lookup), which §4.3 case 4 pins. Left alone.

## 3. Landing points

| File | Change |
| --- | --- |
| `src/components/LeftSideMenu.tsx` | `useEffect` added to the React import; `getAnchorOpenKey` exported next to `VIEWS_KEY` (module scope, not in `lib.ts` — the public surface stays unchanged); `const tables = getTablesByDbName(dbName)` computed once and used by both the helper and `items` (the map at `:88` calls it again today); the `useState` initializer (`:37-52`) becomes the 3-line version in §2 D1 plus the `useEffect`; the `selectedKeys` else-branch (`:64-68`) gains the no-action fallback |
| `src/components/LeftSideMenu.test.tsx` | **Append** to the existing file (created by create-entry, `864afea`). New cases in §4.3/§4.4; the 4 existing cases keep their assertions, while the fixture gains a second table and `renderMenu` is lifted onto a `menuTree` helper so `rerender` works (§4.2) |
| `src/layout/AppRoutes.test.tsx` | Two cases appended (§4.5), after the two from `864afea`; its three original cases stay untouched |

**Left untouched**: `layout/PageLayout.tsx` (it already forwards `tableName`/`action`/`viewName`),
`layout/DbTableLayout/Database.tsx`, `layout/AppRoutes.tsx`, `lib.ts`, `pages/*`, `packages/github`.

## 4. Tests

### 4.1 Commands

```sh
cd packages/components
CI=true npx react-scripts test --watchAll=false --testPathPattern='(src/components/LeftSideMenu|src/layout/AppRoutes)'
npx tsc --noEmit --declaration false --declarationMap false --emitDeclarationOnly false
npx eslint src/components/LeftSideMenu.tsx src/components/LeftSideMenu.test.tsx \
  src/layout/AppRoutes.test.tsx --ext .ts,.tsx
```

Not `npm run test -- --testPathPattern=…`: `packages/components/package.json` defines `test` as
`CI=true npm run test-cra` (verified 2026-11-18), so an appended argument lands on the inner `npm run`
instead of on `react-scripts` — the same trap create-entry §4.1 records. Both files are in
`packages/components`, so the whole-tree `npm test` is CI's job, not the gate here (`AGENTS.md`).

The `tsc` line was run against this tree on 2026-11-18: exit 0, no diagnostics. The `npx react-scripts test
--testPathPattern=…` form and `npx eslint <file>` were exercised the same day against other files.

### 4.2 Fixture

- Add a second table to the `dbs` fixture in `LeftSideMenu.test.tsx`:
  `roles` with one column `'roleId'` — §4.4 case 4 needs two tables to prove that only one group opens.
  `AppRoutes.test.tsx` needs no change; its one-table fixture is enough for §4.5.
- **Extract the wrapper before using `rerender`.** Today `renderMenu` inlines the tree, so the result's
  `rerender` has nothing to re-render. Lift it to
  `const menuTree = (props) => (<AppContext.Provider …><MemoryRouter><LeftSideMenu dbName='iam' {...props} /></MemoryRouter></AppContext.Provider>)`,
  keep `renderMenu = (props) => render(menuTree(props))`, and call `rerender(menuTree({ tableName: 'users' }))`
  in §4.4 case 3/4. This refactor is the only edit to the existing helpers, and it must not change what the
  4 existing cases assert.
- Every render stays wrapped in `AppContext.Provider` + `MemoryRouter` (both files already do it).
- **Locate a SubMenu title by `textContent`, never by exact accessible name.** Every table and `Views` carries
  `UserOutlined`, whose `aria-label="user"` is prepended to the name: the table `users` is announced as
  `user users`, so `{ name: 'users' }` matches nothing (§1, measured). Use this helper, copied into each test
  file that needs it (this repo has no shared test-util module):

  ```ts
  const submenuTitle = (label: string) =>
    screen
      .getAllByRole('menuitem')
      .find(
        (e) => e.getAttribute('aria-expanded') !== null && e.textContent === label
      )!;
  ```

  `aria-expanded !== null` is what distinguishes a SubMenu title from a plain item (`Create Table` renders
  `expanded: null` — measured), and `textContent` leaves out the icon's `aria-label`. A regex such as
  `/users/` also works today, but it would silently match a table named `users_ref`.
- **Open state** lives on that title's `aria-expanded`:
  `expect(submenuTitle('users')).toHaveAttribute('aria-expanded', 'true')` — and `'false'` when collapsed.
  `ant-menu-submenu-open` is on the parent `li`, not on the `menuitem` node.
- **Selection** lives on the parent `li`:
  `expect(submenuTitle('users').closest('li')).toHaveClass('ant-menu-submenu-selected')`. `closest` is a DOM
  method, not `container.querySelector`.
- **A child item's selection** is asserted the same way:
  `expect(screen.getByRole('link', { name: 'List' }).closest('li')).toHaveClass('ant-menu-item-selected')`.
  For a **leaf** item the `li` *is* the `menuitem` node, so `toHaveClass` directly on the `menuitem`
  works there too (the committed case does that); for a **SubMenu** the title and its classes are on
  two nodes (§1), which is where the `li` is unavoidable. `closest('li')` trips
  `testing-library/no-node-access`, so both test files wrap it in a one-line `menuItemLi` helper with a
  single suppression — measured, §8.
- Child items are only in the DOM when the group is open (§1), so "is it open" can also be asserted
  behaviourally: `queryByRole('link', { name: 'List' })` is `null` when closed and present when open. Prefer
  this where the point is "the user can see it".
- **`List` (sidebar) and `list` (`Table.tsx:13,17` — the `['list','create']` array and the `{action}` label) are
  different names.** Name matching is case-sensitive —
  measured: on `/iam/users` a link `list` exists and `queryAllByRole('link', { name: 'List' })` returns `[]`.
  So §4.5 case 1 can use the plain name without qualifying it by container.
- CRA sets `resetMocks: true`; nothing here needs a mock.

### 4.3 `LeftSideMenu.test.tsx` — the pure function

`import LeftSideMenu, { getAnchorOpenKey } from './LeftSideMenu';` — the helper is a named export beside the
default one, and it is deliberately **not** added to `lib.ts`.

| # | Assertion |
| --- | --- |
| 1 | `getAnchorOpenKey(tables, 'users', undefined)` → `'users'` |
| 2 | `getAnchorOpenKey(tables, '', undefined)` → `''` |
| 3 | `getAnchorOpenKey(tables, 'no-such-table', undefined)` → `''` — a URL naming a missing table must not open anything |
| 4 | `getAnchorOpenKey(tables, '', 'v1')` → `'views'`; and `getAnchorOpenKey(tables, 'users', 'v1')` → `'views'` (view wins) |

### 4.4 `LeftSideMenu.test.tsx` — route-driven open state and the no-action highlight

| # | Assertion |
| --- | --- |
| 1 | `renderMenu({})` on a db page: `queryByRole('link', { name: 'List' })` is `null` — nothing is open without a table, unchanged from today |
| 2 | `renderMenu({ tableName: 'users' })`: `submenuTitle('users')` has `aria-expanded="true"` and the `List` link exists — the first-mount path still works (this is the `/iam/users` full-load case, §1) |
| 3 | **The regression**: `const { rerender } = renderMenu({})` → no `List`; `rerender(menuTree({ tableName: 'users' }))` → the `List` link exists. This is the effect doing its job on a props change, i.e. exactly what the reported click does |
| 4 | **Replacement, not accumulation**: `renderMenu({ tableName: 'roles' })` then rerender with `tableName: 'users'` → `getAllByRole('link', { name: 'List' })` has length 1, and `submenuTitle('roles')` has `aria-expanded="false"` |
| 5 | **The highlight**: `renderMenu({ tableName: 'users' })` → `submenuTitle('users').closest('li')` has `ant-menu-submenu-selected`; `getByRole('link', { name: 'List' }).closest('li')` does **not** have `ant-menu-item-selected` |
| 6 | No regression one level down: `renderMenu({ tableName: 'users', action: 'list' })` → the `List` item still has `ant-menu-item-selected` — this is the existing case `keeps selecting the table action when the prop is absent`, which must keep passing unchanged |
| 7 | A table that is not in the schema: `renderMenu({ tableName: 'ghost' })` → no `List` link, nothing selected |
| 8 | **A hand-opened group survives a same-anchor navigation**: `renderMenu({ tableName: 'users' })`, then `fireEvent.click(submenuTitle('roles'))` → both groups open; rerender with the same `tableName`, then with `action: 'create'` → `roles` still open; then rerender with `tableName: 'roles'` → `users` closes. This is the case that fails if the effect is ever given a wider dependency list |

**Which of these fail today** (so the executor can tell a real fix from a no-op): cases 3, 4, 5 and 8 fail;
1, 2, 6 and 7 pass and exist to catch regressions. Case 2 passing today is expected — a fresh mount already
computes the right value, which is why a full page load looks correct (§1). Case 3 is the reported click.

### 4.5 `AppRoutes.test.tsx` — through the real router

| # | Assertion |
| --- | --- |
| 1 | `/iam`: click `getByRole('link', { name: 'users' })`, then `await screen.findByRole('link', { name: 'List' })` succeeds, `submenuTitle('users')` has `aria-expanded="true"`, and its `closest('li')` has `ant-menu-submenu-selected`. This is the reported bug end to end, including the "layout does not remount" part |
| 2 | `renderAt('/iam/users')` (fresh mount): `submenuTitle('users')` has `aria-expanded="true"` **and** its `closest('li')` has `ant-menu-submenu-selected` — D1 and D2 together |

No `waitFor` on class names: `findByRole` waits for the DOM to contain the item, which is the observable
the user sees.

## 5. Acceptance

| Criterion | Gate |
| --- | --- |
| Clicking `users` in the content area opens the `users` group on the left | §4.5 case 1 |
| That click also marks the table as current | §4.5 case 1 (highlight asserted on the same navigation) |
| A directly loaded `/iam/users` still opens the group (no regression) | §4.5 case 2 |
| Navigating between two tables opens one group, not two | §4.4 case 4 |
| Expanding a group by hand still works until the next navigation | §4.4 case 8 (measured first in probe J) |
| `/iam/users/list` and the other action pages behave exactly as before | §4.4 case 6, plus `AppRoutes.test.tsx`'s existing cases |
| `Views` routes still open the `Views` group | §4.3 case 4 (helper) |
| No change to URLs, routes, `Database` links, or the `Create Table` item | §3 "left untouched" |

Manual check with `npm start` (no `./rebuild_github.sh`): `/iam` → click `users` → the group opens with
`users` highlighted; click `List` → still open, `List` highlighted, `users` still highlighted; click back to
`/iam` → everything collapses; load `/iam/users` directly → open and highlighted; open a second group by
hand on `/iam/users/list` → it stays open until you navigate.

## 6. Notes for the executor

- **create-entry is already in `main`** (`864afea`, `ff68acb`, `7cafa81`): the `Management` group is gone,
  `Create Table` is a flat top item (`LeftSideMenu.tsx:80-87`), `isCreateTablePage` exists (`:14`, `:33`,
  `:60-62`). Build on it. This plan touches only the `openKeys` block and the `selectedKeys` else-branch,
  which create-entry did not touch.
- **Order**: it builds on what is committed. `LeftSideMenu.test.tsx` already exists with 4 cases and
  `AppRoutes.test.tsx` already gained two; this plan appends to both and rewrites neither.
- **Line numbers are from `c7247de`.** They will drift as soon as someone edits this file; locate by symbol
  when they do: `useState<string[]>(() =>` is the block to replace;
  `encodeTableActionKey(dbName, tableName, action)` is the line to guard.
- **No commits without a fresh go-ahead.** Approval of this plan authorises the edits only; ask before each
  `git commit`, and stage only the files in §3 — the tree may hold other agents' work.
- If, after the change, a group visibly flickers on first paint, report it instead of adding a
  `useLayoutEffect` workaround: the initializer already computes the right value, so a flicker would mean
  the effect and the initializer disagree, which is a bug in `getAnchorOpenKey`, not a timing problem.

## 7. Verification log (2026-11-18, before this plan was handed over)

Probes: five temporary files — `src/layout/__probe_sider.test.tsx` (A-F), `src/layout/__probe_aria.test.tsx`
(G), `src/layout/__probe_names.test.tsx` (H), `src/components/__probe_impl.test.tsx` (J),
`src/components/__probe_helper.test.tsx` (K). All deleted; `git status` shows no trace of them. Fixture:
`iam` with `users` and `roles`, plus `other` with a table also named `users` for the cross-db case. `dump()`
is scoped to `.ant-layout-sider`, because an unscoped query first picked up the top nav's own menu.

| Probe | Setup | Result |
| --- | --- | --- |
| A | `/iam`, then `fireEvent.click(link users)` | before and after both `open: []`, `submenuSelected: []`, `itemSelected: []`, sider text `Create TableusersrolesViews` — **the reported bug, reproduced** |
| B | fresh mount at `/iam/users` | `open: ["usersListCreateSchemaQueryInsights…"]`, but `submenuSelected: []` and `itemSelected: []` — opens, highlights nothing |
| C | raw `Menu`, `selectedKeys={['users']}` | `submenuSelected: [{ text: "users", cls: "…ant-menu-submenu-selected" }]` — D2's mechanism confirmed |
| D | fresh mount at `/iam/users/list` | parent `li` has `-open -selected`, `List` has `ant-menu-item-selected` — the working baseline |
| E | raw `Menu`, `selectedKeys={['users-list']}` | parent `li` still gets `-selected` (the `childrenSelected` path) |
| F | raw `Menu`, open + selected | `role="menuitem"` on `DIV.ant-menu-submenu-title` with `aria-expanded="true"`; classes on the parent `LI` with `role="none"` — this is why §4.2 splits open/selection assertions across two nodes |
| G | raw `Menu`, `openKeys={[]}` vs `{['users']}` | collapsed titles carry `aria-expanded="false"` **explicitly** (not a missing attribute), open one `"true"`, the other still `"false"` — so §4.4 case 4 can assert the closed side |
| H | real `AppRoutes` on `/iam`, click `users`, dump every link | links are `Home / iam(1) / Create DB / Query / Settings / (repo icon) / Create Table / Home / iam / users / list / create`; `queryAllByRole('link', { name: 'List' })` → `[]`. Proves both the missing `List` (bug) and that `List` ≠ `list` (case-sensitive) |
| I | lint probe: the §2 D1 effect verbatim (`[dbName, anchorOpenKey]`, body reads only `anchorOpenKey`) | `npx eslint` with this package's config printed nothing, exit 0 — the extra dependency is not flagged, so no suppression comment is needed |
| J | **a copy of `LeftSideMenu` with D1/D2 applied** (`src/components/__probe_impl.test.tsx`), 13 assertions | all passed. First frame already open (asserted synchronously, before the effect can run); a mount costs **2** renders; `/iam` → `/iam/users` opens; `users` → `users/list` leaves the state alone and a hand-opened `roles` survives; an `action`-only change does not reset either; `users` → `roles` replaces (1 `List` link, `users` closed); `users` → `ghost` opens nothing; back to `/iam` collapses all; a `dbName` change with the same table name resets the hand-opened group; `views` wins over `tableName`; the no-action highlight lands on the `li`; `Create Table` still wins the selection. Naming: `{ name: 'users' }` → **null**, `{ name: 'user users' }` → found |
| K | the §4.2 `submenuTitle` helper, run against the **real, unmodified** component | works: dump `[Create Table→null, users→"true", List→null, Create→null, Schema→null, Query→null, Insights→null, roles→"false", Views→"false"]`, so `Create Table` is filtered out. Its selection branch **fails today** — on `tableName='users', action=''` the `users` title's `li` has no `ant-menu-submenu-selected` — which is precisely D2's bug, so the §4.4 case 5 assertion is a regression test, not a tautology |

**Correction to my own first reading of this bug** (stated so the executor does not re-derive it): I said the
bare-table-name menu keys (`key: tName`) were a shared hazard that D1 would have to fix. They are not. The
menu only renders one db's tables, and D1 replaces the array wholesale, so cross-db leakage cannot happen
through `openKeys`. The `Duplicated key` warning would need two identical table names inside one db, which
the schema cannot express.

**Two errors in this plan's own first draft**, found by measuring the design instead of trusting it (probe J
applied D1/D2 to a copy and ran 13 assertions):

| First draft said | What the measurement showed | Fixed in |
| --- | --- | --- |
| §4.4 / §4.5 should assert `getByRole('menuitem', { name: 'users' })` | that query returns **null** on a real table SubMenu: `UserOutlined`'s `aria-label="user"` makes the name `user users`. 8 of the 11 assertions in that first run failed on this alone | §1 new row + §4.2 `submenuTitle` helper |
| §4.4 case 5: "`queryAllByRole('menuitem')` contains no element with `ant-menu-item-selected`" | that class never lands on a `menuitem` node (it is on the parent `li`), so the assertion passes even when a child **is** selected — a check that can never fail | §4.2 last bullet; case 5 now asserts on the `List` link's `li` |

That same probe also turned three design assumptions into measurements: a mount costs **two** renders (§2 D1
"known and accepted"), the effect does **not** fire when only `action` changes (so a hand-opened group
survives `/list` → `/create`), and a `dbName` change resets a hand-opened group even when the table name is
identical — the concrete justification for keeping `dbName` in the dependency list.

**Not verified, and stated as such**: the 300ms antd inline expand animation under the controlled prop (the
probes assert the settled DOM, not the transition), and how the highlight reads visually next to the `Create
Table` item. Both are in the §5 manual check.

## 8. Implementation log (2026-11-18, after approval)

Landed in `8d38d52`, 3 files, +302/−32: `LeftSideMenu.tsx` (D1 + D2, exactly §2),
`LeftSideMenu.test.tsx` (fixture gains `roles` and a second db, `renderMenu` lifted onto `menuTree`, 14 new
cases), `AppRoutes.test.tsx` (2 new cases). Nothing outside §3 touched.

Gates (§4.1), all green:

| Gate | Result |
| --- | --- |
| `npx react-scripts test --testPathPattern='(src/components/LeftSideMenu\|src/layout/AppRoutes)'` | 24 passed, 2 suites |
| `npx tsc --noEmit --declaration false --declarationMap false --emitDeclarationOnly false` | exit 0 |
| `npx eslint` on the three files | exit 0 |

**Discriminating power, measured A/B** — with `git show HEAD:…/LeftSideMenu.tsx` swapped back in and the new
tests kept, **10 failed / 13 passed**: the four `getAnchorOpenKey` cases, `opens the group when the route
changes after mount`, `replaces the open group instead of accumulating groups`, `keeps a group opened by hand
until the route moves`, `marks the table as current when the route has no action segment`, and both
`AppRoutes` cases. That is exactly §4.4's "which of these fail today" list plus the missing export. The
implementation was restored afterwards (md5 verified against the backup) and the suite went back to green.

**One case added beyond §4.4**: `drops a hand-opened group when the db changes under the same table name`,
with a second db (`other`) holding the same table names. §2 D1 justifies `dbName` in the dependency list on
the grounds that nothing else can signal that reset, but without a test a later cleanup could delete that
"unused" dependency and stay green. Checked the same way: with `[dbName, anchorOpenKey]` reduced to
`[anchorOpenKey]` the case fails, so it is a real guard rather than a comment.

Two deviations from the body, both because a measurement disagreed with the plan:

| Plan said | Reality | Resolution |
| --- | --- | --- |
| §4.2: putting `toHaveClass('ant-menu-item-selected')` on a `menuitem` node "would pass unconditionally, because that class never lands there" | true only for a **SubMenu** title. For a leaf item the `li` *is* the `menuitem`, which is why the committed case asserting it on `getByRole('menuitem', { name: 'List' })` passes. The rule is still "assert on the `li`" — it is correct for both shapes — but for the opposite reason | §4.2 bullet rewritten |
| §4.2: `closest('li')` is "a DOM method, not `container.querySelector`", implied lint-safe | `eslint-config-react-app` enables `testing-library/no-node-access`, which flags it (6 errors). No ARIA attribute reports "this group is current", so the parent lookup is unavoidable | one-line `menuItemLi` helper per test file, single `eslint-disable-next-line`, with the reason in the docstring |

Also observed and **not** caused by this change: rc-menu emits `An update to ForwardRef inside a test was not
wrapped in act(...)` once per menu mount. Measured by mounting the pre-change component in isolation (1
warning) and the new one the same way (1 warning) — identical, so D1's extra render does not add to it. No
`act` wrapper or suppression was added: it is test-environment noise from `useKeyRecords`, not a defect in
this change.

Not done here, by design: no push, no release, and the §5 manual check in a browser.
