# Make the data the page: one-row header, flat table list in the sidebar, filters on the column headers

- Date: 2026-11-19
- Approval: approved 2026-11-26 (variant C2 chosen 2026-11-19)
- Scope: `packages/components` only. **No change to `packages/github`**, so `./rebuild_github.sh` is not needed
- Status: **implemented 2026-11-26 in `9be3b72`**, not pushed. The four places where the implementation
  left the text below are in §8
- Supersedes: `docs/plans/2026-11-18-create-entry-placement.md` §2 **D1** (flatten `Management` into a
  top-of-sidebar `Create Table` item) and **D2** (the db landing page gains the same button). D3 and D4 of
  that plan (top-nav ordering, nav selected state) stay in force
- Related: `docs/plans/2026-11-18-sider-nav-state-follows-route.md` owns `getAnchorOpenKey` and the
  open-state tests this plan rewrites
- Line-number baseline: `0207c2b`; every line below re-checked with `grep -nE` on 2026-11-19
- Where: `packages/components/src/layout/PageLayout.tsx`,
  `packages/components/src/layout/DbTableLayout/Database.tsx`,
  `packages/components/src/components/LeftSideMenu.tsx`,
  `packages/components/src/pages/DbTablePage/` (new `TableHeader.tsx`, new `tableActions.ts`,
  `DbTablePage.tsx`, `ListPage/index.tsx`, `ListPage/helpers.ts`),
  `packages/components/src/contexts/page.ts`, `packages/components/src/layout/App.css`

---

## 0. Goal and non-goals

**Goal**: reading rows is one click, and nothing sits between the top of the window and the data except
one 44px band. Schema work (create table, create db) stays reachable but stops occupying prime position.

Measured on the owner's screenshot of `/iam/users/list` at 1863px wide, the table's first row currently
starts **~222px** below the top nav: breadcrumb 34 + title 44 + six filter inputs 112 + view switch 32.
After this change it starts **44px** below, and the filter inputs live where the columns are.

Three consequences, in the owner's words: 管理 schema「极少数才会去」, 查数据「是我每天都在做的事」.

**Non-goals** (deliberate, each one is a thing this plan does *not* do):

- **No URL change.** `/:dbName/:tableName/:action` keeps its shape, and `/_management/:dbName/create` keeps
  its path (it is printed in user-facing error strings, see the 11-18 plan §1 row 9). Bookmarks and the
  cypress specs keep working
- **No `⋯` overflow menu.** Offered as variant b/c during review, declined. `Ref tables` / `GitHub Link`
  stay in the existing bottom `NavBar`
- **No top-nav restructure.** `Create DB` / `Query` / `Settings` keep their places; moving `Create DB` out
  of the primary bar is a separate decision
- **No change to the db landing page's `<li>` list**, and no `<ul>` wrapper — that invalid-HTML wart is
  still flagged, still unfixed, still one concern for another change
- **No change to `TableManagement`** (`/_management/:dbName/:tableName`) or `CreateTable`
- **No query engine.** Tables are still whole-file fetches; nothing here adds SQL or server-side filtering
- **No committed HTML/binary assets.** The review mockup stays outside the repo; the layout is specified
  in text below (§2 D1)

---

## 1. Facts this plan is built on

| Fact | Evidence |
| --- | --- |
| The table page stacks four bands above the rows | `PageLayout.tsx:45-49` (breadcrumb) → `DbTablePage.tsx:129-131` (h1) → `ListPage/index.tsx:500-518` (filters) → `ListPage/index.tsx:519-539` (view switch) |
| The h1 leads with the action, not the table | `DbTablePage.tsx:129-131` renders `{action} {dbName}/{tableName}` — hence `list iam/users` |
| The sidebar gives every table five children, and they are collapsed by default | `LeftSideMenu.tsx:119-145` (`children`), `getAnchorOpenKey` at `:37-51` returns `''` when no table is named |
| `Create Table` is pinned to the top of the sidebar | `LeftSideMenu.tsx:111-118` |
| The page's nav links render *after* the table | `DbTablePage.tsx:133-134` — `<PageComponent />` then `<NavBar />`, so on a long list they are below the fold |
| The set of filterable columns is defined **twice** | `helpers.ts:64-74` (`getFilteredData` appends `createdAt` / `updatedAt`) and `ListPage/index.tsx:502-506` (the render does the same by hand) |
| Filtering is a `Record<string,string>` written to `?filter=` | `ListPage/index.tsx:84` (state), `:215-225` (`handleFilterChange`), `helpers.ts:140-172` (`getInitialFilter`), `:199-217` (`updateUrl`) |
| The view switch keeps its state inside `ListPage` | `ListPage/index.tsx:108-110` (initial value from URL), `:519-539` (`Segmented`, writes `?view=`) |
| An antd column title accepts a node, so a funnel can ride in it | `ListPage/index.tsx:335-348` — `title: column.name` is plain; `:386-399` push `createdAt` / `updatedAt` the same way |

---

## 2. Decisions

### D1 — One band: crumb, title, tabs and view switch share 44px

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Home / iam  users   List Create Schema Query Insights   [Table|Image|Random] │ 44px
├──────────────────────────────────────────────────────────────────────────┤
│ id▾  name▾  userCode▾  avatar▾  tags▾  photos▾  address▾  …                │ table header
│ 1    老陈    chen       img     admin   3       北京市朝阳区                │ rows
```

- `Home / <db>` keeps the crumb, at 12px muted. **The trailing `/ list` segment goes**: the `List` tab sits
  on the same line, and two `list`s side by side read as a bug. This is the only information removed; if the
  owner wants it back it costs ~24px of muted text and nothing else
- The h1 is the table name. The db name is no longer in it — it is in the crumb, the top nav and the sidebar
- New `TableHeader.tsx` renders the band. `PageLayout` stops rendering `BreadcrumbWrapper` **on table action
  routes only** (`useMatch('/:dbName/:tableName/:action')`), so `/settings`, `/create-db`,
  `/_management/...` and `/_views/...` keep the breadcrumb they have today. `BreadcrumbWrapper` itself is
  untouched, so `BreadcrumbWrapper.test.tsx` does not move. Note the extra 16px top margin that
  `BreadcrumbWrapper` carries (`:14`) disappears with it on these routes

### D2 — The five actions leave the sidebar and become tabs; the sidebar's tables go flat

- New `tableActions.ts` exports the **single** list of page-level actions:
  `[{action:'list',label:'List'}, {action:'create'}, {action:'schema'}, {action:'query'}, {action:'insights'}]`
  plus `getActiveTab(action)`. Both `TableHeader` and `LeftSideMenu` read this one array — today the five
  items exist only as literals inside `LeftSideMenu.tsx:123-144`, which is why a second copy would drift
- Sidebar table entries render `<Link to={'/' + dbName + '/' + tName + '/list'}>` and have **no children**.
  Clicking a table name goes to its rows, which is the whole point of the change
- `get` / `update` are **not** tabs. They need a primary key from the URL, so they are row-level actions and
  stay where they are (`ListPage/index.tsx:410-426` Actions column). When the URL names `get` or `update`,
  `getActiveTab` returns `list` so a tab is always lit

### D3 — Filters move onto the column headers

- **The data pipeline does not change.** `filter` state, `?filter=`, `getFilteredData`, `getFilteredSortedData`
  and the debounced `updateUrl` all stay. Only the `<Input>` moves: from a `Row`/`Col` grid at the top of the
  page into a `Popover` opened by a funnel next to the column's title
- **Popover, not antd's `filterDropdown`.** `filterDropdown` routes through `filteredValue` and the `filters`
  argument of `Table.onChange`, which `handleTableChange` (`:227-251`) currently ignores. Wiring it would put
  the filter write on the same path as sorting and pagination — a much larger change for the same pixels
- Funnel visibility comes from **one** definition: a new `getFilterColumns(columns)` in `helpers.ts` returns
  `[...filterCols(columns), createdAt, updatedAt]`, and `getFilteredData` (`:58-85`), the render
  (`:502-506`, deleted) and the new title renderer all call it. Today's two hand-written copies are exactly
  the kind of drift that produces a funnel for a column the filter ignores
- A funnel with a non-empty value turns primary-coloured. Above the table, a 24px chip row appears **only
  when at least one filter is set** (`name: alice ×`, `Clear all`); with no filters it renders nothing, which
  is what keeps the gain at 44px. Chips are the answer to "the input is no longer always visible"

### D4 — The view switch moves into the band, which means `view` moves into the page context

- `Segmented` leaves `ListPage` and renders in the band's right end. Its state (`Table` / `Image` / `Random`)
  moves from `ListPage`'s `useState` (`:104-106`) to the value `DbTablePage` already builds for `PageContext`,
  so `ListPage` reads `view` / `setView` from context instead of local state. `PageComponentType`
  (`pages.ts:9-11`) does not change
- Cost, stated plainly: `PageContextType` gains two fields, `ListPage/index.test.tsx`'s single `context`
  object (`:47-57`) gains two, and **five tests** that used the `switchView` helper have to seed `?view=`
  through `window.history.replaceState` instead of clicking. They already know how — three of them do it today
- Cheaper fallback, if that plumbing is not worth 28px: leave `Segmented` in `ListPage` as its own 28px row,
  which puts the header back at 72px. I recommend paying the 28px price in code, not in pixels

### D5 — `Create Table` moves to the bottom of the sidebar and stays a menu item

- It moves below the tables and below `Views`, still rendered inside `Menu`'s `items` so it keeps
  `role="menuitem"` (keyboard traversal and the existing assertions both depend on that role). Only its
  position and its styling (`className` for the outlined look) change
- Placing it inside `items` rather than as a sibling `<div>` is deliberate: a button after the `Menu` would
  be skipped by arrow-key navigation

### D6 — The db landing page keeps a Create Table button only when the db is empty

- With D5, `/iam` would show two `Create Table` buttons at once (the page's and the sidebar's). The page's
  button survives **only** in the empty state, where it is the one thing a new user needs; when the db has
  tables the page is just the list (`Database.tsx:45-62`)
- This keeps the 11-18 plan's discoverability goal exactly where it applies — a db with nothing in it — and
  drops the duplicate where it does not

### D7 — `Views` keeps its submenu; `getAnchorOpenKey` shrinks to one group

- Views can grow without bound and a flat list of them would push everything else off the sider, so the
  group stays collapsible
- With tables flat, `getAnchorOpenKey(tables, tableName, viewName)` becomes
  `viewName ? VIEWS_KEY : ''` — the `tables` argument and the "is this table in the schema" check go away.
  Keep it **as a function** (both the `useState` initial value and the route-following effect call it; that
  single definition was the point of the 11-18 plan), only the signature changes

---

## 3. What changes, file by file

| File | Change |
| --- | --- |
| `pages/DbTablePage/TableHeader.tsx` **(new)** | 44px band: crumb `Home / db`, `h1` table name, five tabs from `tableActions`, `Segmented` on the right. NavBar's `Ref tables` / `GitHub Link` stay in the footer |
| `pages/DbTablePage/tableActions.ts` **(new)** | `TABLE_ACTIONS` and `getActiveTab(action)`; the only definition of the five page-level actions |
| `layout/PageLayout.tsx:45-49` | Skip `BreadcrumbWrapper` when `useMatch('/:dbName/:tableName/:action')` matches; the sider render condition (`:34-42`) is unchanged |
| `pages/DbTablePage/DbTablePage.tsx` | Replace the `h1` (`:129-131`) with `<TableHeader />`; own `view` state and expose it through the existing `PageContext` provider (`pageInfo()`) |
| `contexts/page.ts` | `PageContextType` gains `view: string` and `setView: (v: string) => void` |
| `components/LeftSideMenu.tsx` | Tables flat (`:119-145` loses `children`); `Create Table` moves from `:111-118` to the last item; `getAnchorOpenKey` loses its `tables` parameter; `selectedKeys` marks the table for every action (`:87-99`) |
| `pages/DbTablePage/ListPage/index.tsx` | Delete the filter `Row`/`Col` block (`:500-518`) and the `Segmented` (`:519-539`); add the funnel to each filterable column's `title` (`:336-348`, `:386-399`); add the chips row; `view` / `setView` come from context; drop now-unused imports (`Row`, `Col`, `Segmented`) |
| `pages/DbTablePage/ListPage/helpers.ts` | Add `getFilterColumns`; `getFilteredData` uses it instead of its inline copy (`:64-74`) |
| `layout/DbTableLayout/Database.tsx:45-62` | Button renders only in the empty branch; non-empty branch is heading + list |
| `layout/App.css` | `.dbm-table-filter` (`:31-33`) becomes unused → delete; `.dbm-create-table-action` (`:36-38`) kept for the empty state |

---

## 4. Test migration

The existing suites pin the current shape closely. This is the full list of what moves; nothing is
*silently* deleted.

**`components/LeftSideMenu.test.tsx`**

| Test | Line | Action |
| --- | --- | --- |
| `renders Create Table as a flat item pointing at the create-table page` | 111 | keep; add that it is the last item |
| `no longer groups it under a Management submenu` | 122 | keep |
| `selects Create Table only when told that page is current` | 128 | keep |
| `keeps selecting the table action when the prop is absent` | 142 | **rewrite** — no child items exist; assert the table's own item is selected for `list` **and** `schema` |
| `getAnchorOpenKey`: `returns the table name when the route names a table` | 154 | **delete** — no table groups |
| `getAnchorOpenKey`: `returns nothing when the route names no table` | 158 | keep |
| `getAnchorOpenKey`: `returns nothing when the route names a table that is not in the schema` | 162 | **delete** — that check leaves the function |
| `getAnchorOpenKey`: `lets a view route win over a table route` | 166 | keep, rename to "only a view route opens a group" |
| `opens nothing on a db page` | 173 | keep |
| `opens the table group on first mount when the route names a table` | 179 | **delete** |
| `opens the group when the route changes after mount` | 186 | rewrite against a view route |
| `replaces the open group instead of accumulating groups` | 199 | **delete** — at most one group can open |
| `opens nothing when the route names a table that is not in the schema` | 209 | **delete** |
| `keeps a group opened by hand until the route moves` | 218 | keep, reworded to Views |
| `drops a hand-opened group when the db changes under the same table name` | 238 | keep, reworded to Views |
| selection pair (table as current / missing table) | 255, 268 | keep both |

Net: 4 deleted, 2 rewritten, 2 reworded, 8 unchanged.

**`layout/DbTableLayout/Database.test.tsx`**

| Test | Line | Action |
| --- | --- | --- |
| `navigates to the create-table page of the current db` | 56 | **rewrite** — on a db with tables, assert **no** `Create Table` button |
| `links a table straight to its rows` | 64 | keep |
| `offers the same action for a db with no tables` | 73 | keep |

**`pages/DbTablePage/DbTablePage.test.tsx`**

| Test | Line | Action |
| --- | --- | --- |
| `expect(getByText('list iam/users'))` | 113 | **rewrite** — assert `h1` is `users`, five tabs exist with the right `href`s, `List` is active |
| — | — | **add** — on `/iam/users/schema`, `Schema` is active; on `/iam/users/get`, `List` is active |

**`pages/DbTablePage/ListPage/index.test.tsx`** (894 lines)

| Test | Line | Action |
| --- | --- | --- |
| `context` object | 47 | add `view: 'table_view'`, `setView: jest.fn()` |
| filter input via `getAllByRole('textbox')[0]` | 238, 816 | **rewrite** — click the column's funnel, then type into the popover input |
| arrow-key guard on a focused input | 703 | **rewrite** — the guard is unchanged, but no textbox exists on mount any more; focus the popover input after opening it |
| `switchToImage` / `switchView('Image View')` | 440, 476, 504 | **rewrite** — seed `?view=image_view` with `replaceState` |
| `switchView('Random View')` | 542, 569 | **rewrite** — seed `?view=random_view` (some already do) |
| — | — | **add** — funnel turns primary when its filter is set; chips row appears only when a filter is set and clears it |

---

## 5. Risks

| Risk | Assessment |
| --- | --- |
| Filters become less discoverable | Real. Mitigated by the funnel sitting in every filterable column's own header plus the chips row. This is the trade the owner accepted when choosing C2 over C1 |
| Narrow windows | The band is a flex row: crumb + title + 5 tabs + segmented ≈ 640px. Below that it must wrap, and a wrapped band is no longer 44px. Mitigation: allow wrap and accept the loss under ~1000px viewport, or hide the crumb under `@media (max-width: 1100px)`. Decide during implementation, do not silently clip |
| `get` / `update` URLs light up `List` | Intentional (D2). A `get` page shows the band of its list, which matches where the link came from |
| Two `Create Table` entries still exist | One in the sidebar (D5), one in the empty state (D6). They never render together, because the empty-state button exists only when the sidebar list is empty |
| `ListPage` gaining context fields | Compile-checked; the only runtime risk is a test rendering `ListPage` without the new fields, which fails loudly rather than silently |

---

## 6. Verification

```sh
npm run test -w packages/components -- --testPathPattern="LeftSideMenu|Database|DbTablePage|ListPage"
npx tsc --noEmit --emitDeclarationOnly false -p packages/components
```

`--emitDeclarationOnly false` is required: `packages/components/tsconfig.json` sets that option for the
`lib/` build, and `tsc` refuses `--noEmit` alongside it. Lint is not a gate here — CI runs `npm test` and
`test:coverage` only, and the repo is not `eslint`-clean under `react-app` (existing test files trip
`testing-library/no-node-access`).

Coverage is only enforced by CI's `test:coverage` step, so the targeted run above is the right local gate
(see `AGENTS.md`: verify what you changed). Manual pass: `/iam/users/list` (band, funnel, chips),
`/iam/users/schema` (tab), `/iam/users/get?…` (`List` tab lit), `/iam` (no duplicate button), an empty db
(button present), `/_views/iam/active_users` (breadcrumb unchanged, Views group opens).

---

## 7. Follow-ups (not this change)

1. `Database.tsx`'s `<li>` inside a `<div>` is still invalid HTML — unchanged since the 11-18 plan
2. The db landing page's table list is still a bare `<li>` list; with the sidebar flat, this page is close to
   redundant and is the natural next candidate for a table-of-tables with row counts (that needs N fetches,
   so it is a separate decision)
3. Top nav still mixes db targets with schema actions (`Create DB`); untouched here
4. `ListPage` fetches twice on mount (`AGENTS.md` gotcha) — unaffected, still unfixed

---

## 8. Where the implementation differs from §2–§4

Recorded so the next reader does not have to reconstruct it from the diff.

1. **`view` is seeded from the URL by `DbTablePage`, not by `ListPage`.** §4 said the five `switchView`
   tests should seed `?view=` "because they already know how". Once the state moved up (D4), `ListPage`
   no longer reads the URL, so seeding it there would have tested nothing: the tests now hand `view` in
   through the context object (`ui({ view: IMAGE_VIEW })`). The URL → state mapping is covered once, in
   `DbTablePage`, which owns it.
2. **`get` / `update` are covered by a unit test, not by a rendered page.** §4 asked for "on
   `/iam/users/get`, `List` is active". Rendering `GetPage` needs a `getRow` stub and adds nothing to
   the tab rule, so `tableActions.test.ts` pins `getActiveTab('get') === 'list'` instead, and the tab
   rendering itself is covered by the `schema` case.
3. **`LeftSideMenu` lost its `action` prop.** With one entry per table, no sidebar decision depends on
   the action; keeping the prop would have been dead weight. `PageLayout` stopped passing it.
4. **The view labels are `Table` / `Image` / `Random`.** The band is a `flex` row that has to hold a
   crumb, a title, five tabs and the switch at ~1000px; `Table View` cost ~60px more for no new
   information. The `?view=` values are unchanged, so URLs and deep links are unaffected.

Two smaller judgement calls, for the record: `getFilterColumns` drives the funnels and the filtering,
but the filter object is still *seeded* from `filterCols` only — seeding `createdAt` / `updatedAt` would
put two empty pairs in every `?filter=` a user ever writes. And the funnel is a `<button>` that stops
its own click: the whole `<th>` is antd's sorter target, so without that, opening a filter would re-sort
the table.
