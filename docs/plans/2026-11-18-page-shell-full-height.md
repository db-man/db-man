# The page shell is only as tall as its content, so the sidebar stops mid-viewport — make it full height and take the container background from the theme

- Date: 2026-11-18
- Scope: `packages/components` only. **No change to `packages/github`**, so `./rebuild_github.sh` is not needed
- Status: **Stage 1 done in `25f1b01` — §3 both files landed, §4.1 green (2 suites / 13 tests). §5 manual check still
  outstanding**
- Approval: approved 2026-11-18 (go-ahead given at 23:55, including D2's `theme='light'` for the sider)
- Reported: 23:47 on 2026-11-18 — screenshot of `localhost:3000/iam`, red box drawn over the area under the sidebar:
  "红色框中，为什么左侧菜单没有延伸到这里，而是黑色的"
- Related: `docs/plans/2026-11-18-sider-nav-state-follows-route.md` — it edits `LeftSideMenu.tsx` and both test files;
  this plan touches **none** of them (§6)
- Baseline: `c7247de`, working tree clean except three untracked files: the two `2026-11-18-*` plans and
  `packages/components/src/components/__probe_impl.test.tsx` (another agent's probe — **leave it alone**)
- Where: `packages/components/src/layout/PageLayout.tsx`,
  `packages/components/src/layout/PageLayout.test.tsx` (does not exist yet)

---

## 0. Goal and non-goals

**Goal**: the sidebar's painted column reaches the bottom of the viewport on every page, instead of stopping where the
page's content happens to stop and leaving a black band below it. The band is not a clipping bug — the shell is
literally only ~444 px tall (§1) while the viewport is 923 px, and what shows through is `body`.

One change, two parts (§2):

1. **Height** — the root `<Layout>` gets `minHeight: '100vh'`, so the flex chain below it stretches the sider to the
   viewport instead of to the content.
2. **Colour** — the two `className='site-layout-background'` (a class that **does not exist in this repo**, §1) are
   replaced with the real thing: the sider becomes antd's `light` sider (whose background *is* `colorBgContainer`) and
   the content gets `token.colorBgContainer` inline.

Without part 2 the height fix alone still leaves a colour seam: the sider's own `siderBg` is a hard-coded `#001529`,
and its 48 px `padding-bottom` shows that navy edge below the `#141414` menu (§1).

**Non-goals** (deliberate):

- **No sticky / independently scrolling sidebar.** That is the better end state (§2 D1, option B) but it changes scroll
  behaviour, needs the fixed `trigger` reconciled with `position: sticky`, and cannot be verified in jsdom. It is left
  for its own plan once this one is in
- **No change to the header.** The 30 px `Header` keeps antd's `headerBg: #001529`. A dark navy top bar over a `#141414`
  body is a normal look; only the 48 px navy *sliver* under the menu was the bug
- **No change to `LeftSideMenu.tsx`** (another plan is editing it right now), no change to menu items, keys, or routing
- **No removal of `Content`'s `minHeight: 280`.** It becomes redundant once the shell is 100vh, but deleting it changes
  how a short page looks in a short window, and that is not what was reported
- **No `100dvh`.** `100vh` is what antd's own demos use; a tool that is desktop-first should not have a sidebar that
  resizes when a mobile browser's address bar collapses
- **No `cssVar` / design-token switch.** Reaching the token from JS (`theme.useToken()`) is one call and does not change
  how every other antd component is styled
- **No fix for `App.tsx`'s `document.body.style.backgroundColor = 'black'`,** which has no `else` branch (`App.tsx:18-22`).
  Once the shell is 100vh the body is never visible, so the leftover black is unreachable in practice. §1 row 9 keeps
  the fact on record

## 1. Facts this plan is built on

Verified on 2026-11-18 against `c7247de` and the installed `antd@5.21.5`. Library rows cite
`node_modules/antd/es/...` because that is where the behaviour actually lives.

| # | Fact | Evidence |
| --- | --- | --- |
| 1 | `.site-layout-background` is **not defined anywhere in this repo** — it is a leftover from an antd v4 demo | `grep -rn site-layout-background packages/components/src` returns only the two usages (`PageLayout.tsx:28,46`); `src/layout/App.css` (39 lines, the only global stylesheet) has no such selector |
| 2 | The root `<Layout>` has no height constraint of any kind | `PageLayout.tsx:23` — bare `<Layout>` |
| 3 | antd's `.ant-layout` is `display:flex; flex:auto; flex-direction:column; min-height:0; background:bodyBg` — a content-sized box, not a viewport-sized one | `node_modules/antd/es/layout/style/index.js:21-26` |
| 4 | With a sider present the row is `flex-direction:row`, so the sider is a flex item whose height comes from `align-items:stretch` — i.e. it equals the **row's** height, and the row's height is its content's | same file `:31`; the sider's own style sets no `height` (`layout/style/sider.js:24-29` sets only `position`, `minWidth`, `background`, `transition`) |
| 5 | Therefore the sider is ~444 px tall on `/iam` while the viewport is 923 px: 30 px header + breadcrumb + `Content`'s `minHeight:280` + 24 px bottom padding | `PageLayout.tsx:39,50`; measured on the reported screenshot — the sider's own background stops at **48 %** of the viewport height, and everything below it is `#000` |
| 6 | What shows below the sider is `bodyBg` = `colorBgLayout`, which the dark algorithm makes pure black | `layout/style/index.js:91`; `theme/themes/dark/colors.js:42` — `colorBgLayout: getSolidColor(colorBgBase, 0)` = `#000000` |
| 7 | The sider's own background is a hard-coded navy and does **not** follow the theme | `layout/style/index.js:98` — `siderBg: '#001529'`; `Sider.js:46` — `theme = 'dark'` is the default |
| 8 | The menu inside is `#141414`, not navy — so the 48 px strip between the menu's end and the sider's end shows raw `#001529`. That strip is the thin navy edge in the screenshot | `theme/themes/dark/colors.js:41` — `colorBgContainer: getSolidColor('#000000', 8)`; `themes/dark/colorAlgorithm.js` — `lighten(8)` on black = `#141414`. Sider `padding-bottom: triggerHeight` (48) at `layout/style/sider.js:30-32` |
| 9 | `App.tsx` paints `body` black when the dark theme is on, with no `else`, so switching back to light leaves it black until reload | `App.tsx:18-22` |
| 10 | `theme='light'` on a sider sets **both** the sider background and the trigger background to `colorBgContainer` | `layout/style/index.js:104-105` — `lightSiderBg: colorBgContainer`, `lightTriggerBg: colorBgContainer`; applied at `layout/style/sider.js:102-110` |
| 11 | The theme switch is already available: `theme` is imported in the app and `theme.useToken` is a public API | `node_modules/antd/es/theme/index.d.ts:13`; `App.tsx:4` imports `theme` for `darkAlgorithm` |
| 12 | `PageLayout` is **not** part of the public surface, so changing its markup breaks no consumer | `src/lib.ts` exports `App`, `AppRoutes`, `LeftSideMenu`, `PageHeaderContent` … but not `PageLayout` |
| 13 | `PageLayout` has no test file; the three existing layout assertions live in `AppRoutes.test.tsx` | `ls packages/components/src/layout/` — `AppRoutes.test.tsx` is the only test there |
| 14 | jsdom has no layout engine, so "the sider is as tall as the viewport" **cannot** be asserted in a unit test | CRA's `react-scripts test` runs jsdom; `getBoundingClientRect()` returns zeros. This is why §4 pins DOM/style facts and §5 does the real check |
| 15 | The app's dark theme comes from `ConfigProvider` + `darkAlgorithm`, and `localStorage.dbm_is_dark_theme` decides which | `App.tsx:40-47`, `constants.ts` |

## 2. Decisions

### D1 — the root `<Layout>` carries `minHeight: '100vh'`

```tsx
<Layout style={{ minHeight: '100vh' }}>
  <Header className='header' style={{ height: '30px', lineHeight: '30px' }}>
```

That is the whole height fix. The chain that follows is what makes it work, and it is worth stating because it is the
part that can silently stop working later:

1. `.ant-layout` is `flex: auto` (row 3), so the inner `<Layout>` — the one that holds sider + content — grows to fill
   `100vh − 30px`;
2. that inner layout is `.ant-layout-has-sider` → `flex-direction: row` (row 4);
3. the `<Sider>` is a flex item with no `height` of its own, so `align-items: stretch` gives it the row's height.

Consequence, accepted: when the content is **taller** than the viewport, the whole page scrolls and the sidebar scrolls
away with it. That is fine here — a sider that sticks would be D1-rejected option B.

Rejected: **`<Sider style={{ height: '100vh' }}>`** — the header is above it, so sider + header = `100vh + 30px` and
every page gains a 30 px scrollbar. **`height: 100%` on `html`/`body`/`#root`** — three rules in two files that must
stay in sync, and `#root` is generated by `index.html`, so the constraint would live outside the component that needs
it. **Wrap the app in a third `<Layout>`** — same effect as the inline style, more markup.

### D2 — the sider becomes antd's `light` sider; the content gets `token.colorBgContainer` inline

```tsx
import { Layout, theme } from 'antd';
…
const { token } = theme.useToken();
…
<Sider width={300} theme='light' collapsible>
…
<Content
  style={{
    margin: 0,
    minHeight: 280,
    background: token.colorBgContainer,
  }}
>
```

Why `theme='light'` rather than a background colour: an antd sider has **two** backgrounds — the box itself
(`siderBg`, hard-coded `#001529`) and the trigger pinned inside it (`triggerBg`, `#002140`). Row 10 shows `theme='light'`
repoints both of them at `colorBgContainer` with one prop, which is exactly "make this column the same colour as the
menu inside it, following the theme". Setting `style={{ background: token.colorBgContainer }}` fixes only the box and
leaves a navy trigger floating at the bottom of a `#141414` column.

The name is the one awkward thing about this decision, and it is why the plan asks for a yes/no: in a dark theme,
`theme='light'` renders `#141414`, which reads like a contradiction. It is antd's name for "use the container colour
rather than the hard-coded nav colour", and the alternative (custom `trigger` node) is strictly more code for the same
result.

Rejected: **define `.site-layout-background` in `App.css`** — the antd v4 demo rule is `background: #fff`, which turns
the whole shell white in the dark theme. Any `@media (prefers-color-scheme)` workaround duplicates a decision antd
already made from `localStorage`. **Keep the class name as a marker with no rule** — that is the status quo, and row 1
shows it is what misled us into thinking the seam was themed. **Hard-code `#141414`** — breaks the light theme.
**`theme.useToken()` for the sider too, plus a custom trigger** — see above. **Introduce `cssVar`** — see §0.

Note: the `Content` background does not add a visible card, because `PageLayout` gives `Content` no padding; the gap
between sider and content stays the 24 px the inner layout already has (`PageLayout.tsx:39`), painted with `bodyBg`.
That matches the antd demo this layout was copied from, and it is what makes the two columns read as two panels in both
themes.

### D3 — the exact lines that change

| Line (today) | Becomes |
| --- | --- |
| `PageLayout.tsx:3` `import { Layout } from 'antd';` | `import { Layout, theme } from 'antd';` |
| `PageLayout.tsx:19` (after `useParams`) | `const { token } = theme.useToken();` |
| `PageLayout.tsx:23` `<Layout>` | `<Layout style={{ minHeight: '100vh' }}>` |
| `PageLayout.tsx:28` `<Sider width={300} className='site-layout-background' collapsible>` | `<Sider width={300} theme='light' collapsible>` |
| `PageLayout.tsx:45-51` `<Content className='site-layout-background' style={{ margin: 0, minHeight: 280 }}>` | `<Content style={{ margin: 0, minHeight: 280, background: token.colorBgContainer }}>` |

Nothing else in the file moves. `App.css` needs no edit — it never had the rule (row 1).

## 3. Landing points

| File | Change |
| --- | --- |
| `src/layout/PageLayout.tsx` | D3, five lines. No prop, no export, no route change |
| `src/layout/PageLayout.test.tsx` | **New file.** Six cases, §4.2 — the first test file for this component |

**Left untouched**: `src/layout/App.css`, `src/layout/App.tsx`, `src/layout/AppRoutes.tsx`,
`src/components/LeftSideMenu.tsx`, `src/components/LeftSideMenu.test.tsx`, `src/layout/AppRoutes.test.tsx`,
`src/setupTests.ts`, `packages/github`.

## 4. Tests

### 4.1 Commands

```sh
cd packages/components
CI=true npx react-scripts test --watchAll=false --testPathPattern='(src/layout/PageLayout|src/layout/AppRoutes)'
npx tsc --noEmit --declaration false --declarationMap false --emitDeclarationOnly false
npx eslint src/layout/PageLayout.tsx src/layout/PageLayout.test.tsx --ext .ts,.tsx
```

Not `npm run test -- --testPathPattern=…`: the outer script is `CI=true npm run test-cra` and the argument is eaten by
the inner `npm run` (`2026-11-18-sider-nav-state-follows-route.md` §4.1 records the same trap). `AppRoutes` is in the
pattern on purpose: it is the only existing coverage of this layout, and its three cases must stay green.

### 4.2 `PageLayout.test.tsx` — what a unit test can and cannot prove

jsdom computes no layout (row 14), so nothing here asserts a pixel height. These cases pin the **DOM and style facts**
that the CSS chain depends on; §5 is where the layout itself is checked.

Fixture — mirror `AppRoutes.test.tsx:12-42` (same `dbs` shape, same `appContextValue`), plus a `Route` so `useParams`
actually yields a `dbName`:

```tsx
const renderShell = (initialEntries = ['/iam'], wrapper = (n: React.ReactNode) => n) =>
  render(
    wrapper(
      <AppContext.Provider value={appContextValue}>
        <MemoryRouter initialEntries={initialEntries}>
          <Routes>
            <Route path='/:dbName' element={<PageLayout />} />
          </Routes>
        </MemoryRouter>
      </AppContext.Provider>
    )
  );
```

- The `Route` matters: rendering `<PageLayout />` bare leaves `dbName` `undefined`, the sider renders empty, and case 6
  could not see a menu.
- `wrapper` exists only for case 5 (dark theme). Keep the default identity function so the other five read normally.
- No mock is needed; `setupTests.ts` already shims `matchMedia` / `ResizeObserver`, and CRA's `resetMocks: true` does not
  affect anything here (§1 row 14 aside, this is the same trap `AGENTS.md` describes — do not add a module-scope
  `jest.fn()`).

| # | Assertion |
| --- | --- |
| 1 | **The height constraint exists**: `container.firstElementChild` (the root `Layout`) has class `ant-layout` and `toHaveStyle({ minHeight: '100vh' })` |
| 2 | **The sider is the container-coloured variant**: `screen.getByRole('complementary')` has class `ant-layout-sider-light` and **not** `ant-layout-sider-dark` — D2's mechanism, stable across antd versions because the class comes from the `theme` prop (`Sider.js:154`). The role works because antd's `Sider` renders `<aside>` |
| 3 | **The content has an opaque background**: `screen.getByRole('main')` `toHaveStyle({ backgroundColor: '#ffffff' })` — the default light token, since no `ConfigProvider` wraps it. `Content` renders `<main>`, hence the role. If an antd bump changes `colorBgContainer`, this is the line to update; that is a fair price for proving the background is not `transparent` (which is the bug) |
| 4 | **The dead class is gone**: `container.querySelectorAll('.site-layout-background')` has length 0 — a guard against the seam coming back |
| 5 | **It follows the theme**: same render with `<ConfigProvider theme={{ algorithm: theme.darkAlgorithm }}>` as `wrapper` → `screen.getByRole('main')` `toHaveStyle({ backgroundColor: '#141414' })`, and the `complementary` element still has `ant-layout-sider-light`. This is the case that would have caught the `App.css { background: #fff }` shortcut (§2 D2) |
| 6 | **Nothing inside the shell was disturbed**: `within(screen.getByRole('complementary')).getByRole('menu')` resolves, and so does `screen.getByRole('link', { name: 'Create Table' })` — the sider still holds the real menu |

Case 2 and 5 both depend on `lightSiderBg === colorBgContainer` (row 10). If that token ever diverges, case 5 is the one
that fails first and says so.

**Query style — amended during execution (§7.1).** The file as landed uses role queries wherever a role exists
(`complementary` / `main` / `menu`), because this package lints test files with `plugin:testing-library/react` and
`querySelector` trips `testing-library/no-node-access`. Two lines keep `container` and carry an
`eslint-disable-next-line` with its reason on the spot: case 1 (the root `Layout` is a bare `div` — no role, no test id)
and case 4 (an *absence* assertion, which no query expresses). Do not "fix" those two by giving the root a `data-testid`
without also amending this plan — the shell should not grow a test hook to satisfy a lint rule.

The pre-existing `DistinctColumn.test.tsx` trips the same rule today (`3 problems`), so this is not a gate CI enforces —
but a new file should not add to the pile.

### 4.3 `AppRoutes.test.tsx` — no new cases, must stay green

Its three existing cases render the real routes through `PageLayout`; they cover "the shell still mounts, the settings
page and the not-found branch still work". Run it, do not edit it (the sider-nav plan appends to this file).

## 5. Acceptance

| Criterion | Gate |
| --- | --- |
| The sidebar's background reaches the bottom of the viewport on `/iam` | §5 manual check — **the primary gate**, because no test can see it (row 14) |
| …and on a page with almost no content (`/settings`, `/query`) | same |
| No black band appears between the menu and the bottom of the window | same |
| The 48 px navy edge under the menu is gone (sider and menu are the same `#141414`) | same; §4.2 case 2/5 pin the mechanism |
| Switching to the light theme gives a white sidebar and white content on `#f5f5f5` | manual check with the theme toggle; §1 row 10 is why no test can cover it |
| Deleting the last table so the menu gets short does not re-open the gap | manual check — the shell height no longer depends on menu size |
| Every existing route and menu behaviour is unchanged | §4.1's `AppRoutes` run |

Manual check — `npm start` (no `./rebuild_github.sh`, `packages/github` is untouched):

1. `/iam` in dark theme → the whole left column is one colour from under the header to the bottom of the window; the red
   box in the report is gone. Content is the same `#141414`, separated by a 24 px darker gutter.
2. Resize the window shorter and taller → the column follows, no band appears.
3. `/settings` and `/query` → same, even though their content is short.
4. Toggle to the light theme (settings page) and reload → sider and content white, gutter `#f5f5f5`, no navy anywhere.
5. Collapse the sider with the trigger → the trigger sits at the bottom of the column, not floating in the middle of the
   viewport.

## 6. Notes for the executor

- **Read `2026-11-18-sider-nav-state-follows-route.md` before touching anything.** That plan is live, another agent is
  editing `LeftSideMenu.tsx`, `LeftSideMenu.test.tsx` and `AppRoutes.test.tsx`, and `src/components/__probe_impl.test.tsx`
  is an untracked probe from that work. This plan edits **only** `PageLayout.tsx` and adds one new test file, so the two
  do not collide — keep it that way.
- **No commits without a fresh go-ahead.** Approval of this plan authorises the two files in §3 and nothing else; ask
  before any `git commit`, and stage only those files.
- **If the gap survives D1 in the browser, do not start guessing.** Check in this order: (1) does the root layout really
  carry `min-height: 100vh` in the inspector; (2) is the inner layout still `flex: auto` — a `height` on any ancestor
  would break the chain; (3) is `#root` (from `public/index.html`) given a fixed height by something added later. Report
  what you find instead of stacking `!important`.
- **Do not "improve" `Content`'s `minHeight: 280` away while you are in there.** It is listed as a non-goal for a
  reason: the diff should be five lines, and a diff that also changes short-page behaviour cannot be reviewed against
  the report.
- If the light-theme check (§5.4) shows a navy `trigger` still, the `theme` prop did not reach the `Sider` — check that
  `theme='light'` is on the `Sider` and not on the `Menu`, which takes `theme` as well but means something else.

## 7. Verification log (2026-11-18, before this plan was handed over)

Read-only investigation; no file was modified. Every row of §1 was produced by pointing a tool at the thing itself.

| Check | How | Result |
| --- | --- | --- |
| Is `site-layout-background` defined? | `grep -rn` across `packages/components/src` | two usages, zero definitions — row 1 |
| Does antd give `.ant-layout` a height? | `node_modules/antd/es/layout/style/index.js:21-26` | no; it is `flex: auto` with `min-height: 0` — row 3 |
| Is the sider's height set anywhere? | `layout/style/sider.js:24-29` | no `height`; only `position`/`minWidth`/`background` — row 4 |
| Why is the strip navy? | `layout/style/index.js:98` (`siderBg: '#001529'`) vs `themes/dark/colors.js:41` (`colorBgContainer` = black lightened 8 %) | menu `#141414`, sider box `#001529` — rows 7-8 |
| Is `#141414` right, or is it a guess? | computed from `colorAlgorithm.js` — `TinyColor('#000000').lighten(8).toHexString()` = `#141414` | confirmed, not recalled — row 8 |
| Does the trigger have its own colour? | `layout/style/sider.js:102-110` | yes; `theme='light'` repoints it too — row 10 |
| How tall is the shell on `/iam`? | measured on the reported screenshot (2940×1846): the sider's background ends at y≈889, i.e. **48 %** of the viewport | ~444 px of 923 px — row 5. This is a measurement off the report, not a browser session |
| Is `PageLayout` exported? | `cat src/lib.ts` | no — row 12 |
| Is `useToken` real in this version? | `node_modules/antd/es/theme/index.d.ts:13` + `useToken.js` present | yes — row 11 |

**Not verified, and stated as such**: the height chain in a real browser. The reasoning in §2 D1 is CSS-spec reasoning
about antd's own rules, not an observation — which is exactly why §5, not §4, is the gate for it. Also unverified: how
the `#141414` column looks next to the `#001529` header (accepted in §0), and whether the trigger's arrow stays legible
on `#141414` in the light theme.

### 7.1 Executed 2026-11-18 23:58 — what landed and what it cost

**Files changed** (nothing else; `git status` at the time also showed `LeftSideMenu.tsx` / `LeftSideMenu.test.tsx` /
`AppRoutes.test.tsx` modified by the concurrent sider-nav task — not touched, not staged):

| File | Change |
| --- | --- |
| `packages/components/src/layout/PageLayout.tsx` | D3's five lines, plus two explanatory comments: one above the root `Layout` (why 100vh) and one above the `Sider` (why `theme='light'` in a dark theme). No other line moved |
| `packages/components/src/layout/PageLayout.test.tsx` | New, 6 cases as amended in §4.2 |

**Commands** (§4.1), from `packages/components`:

| Command | Result |
| --- | --- |
| `CI=true npx react-scripts test --watchAll=false --testPathPattern='(src/layout/PageLayout\|src/layout/AppRoutes)'` | **2 suites / 13 tests passed** in 5.2 s. Note the count: `AppRoutes` had grown from 3 cases to 7 by the concurrent task while this plan was being executed, and all of them pass against the new shell |
| `npx tsc --noEmit --declaration false --declarationMap false --emitDeclarationOnly false` | exit 0 |
| `npx eslint src/layout/PageLayout.tsx src/layout/PageLayout.test.tsx --ext .ts,.tsx` | exit 0 |

**One self-inflicted detour, recorded so it is not repeated**: the first run of the new file failed 2 of 6 cases with
`Unable to find an accessible element with the role "complementary"` — and the DOM dump printed an empty `<body />`.
The cause was not roles: cases 2 and 3 had lost their `renderShell()` call when the file was rewritten from
`querySelector` to role queries, so nothing was mounted at all. A throwaway probe
(`src/layout/__probe_shell.test.tsx`, deleted, `git status` clean of it) confirmed the role path works: `aside` count 1,
`screen.queryAllByRole('complementary').length` 1, `body.contains(container)` true. **Lesson: an empty `<body />` in a
role-query failure means the render never happened — check the `render` call before suspecting the query.**

**Not done here**: the §5 manual check (needs a browser — `npm start` with the dark theme on). Landed as `25f1b01`,
staged as three files only: `PageLayout.tsx`, `PageLayout.test.tsx`, this plan. The other ~20 modified files in the tree
at that moment belong to concurrent tasks and were neither staged nor touched.
