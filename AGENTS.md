# AGENTS.md

Guidance for AI coding agents (and humans) in this repo. Deliberately short — a map, not a manual.

## What this is

db-man — **"Use GitHub as a database"**. Public repo (`db-man/db-man`). A React web portal manages
data that is stored as files inside a GitHub repo.

## Layout

Monorepo on npm workspaces (`packages/*`); lerna 8 and nx 20 are available for versioning/caching.

| Package | Role |
|---|---|
| `packages/github` | `@db-man/github` — wraps the GitHub API as a database. **A built artifact: other packages consume its output, not its source.** |
| `packages/components` | `@db-man/components` — the web portal (Create React App). |
| `packages/cli` | `@db-man/cli` — CLI. |
| `packages/google` | `@db-man/google` — Google integration. |
| `packages/slack` | `@db-man/slack` — Slack bot. |

Docs: `DEVELOP.md` (workflow), `DOC.md` (how to create a database), `TODO.md`, `CHANGELOG.md`,
`docs/plans/` (plans — see Boundaries).

The portal's table page is deliberately "data first" — see
`docs/plans/2026-11-19-query-first-table-page.md`: one 44px band (`TableHeader`: crumb, table name,
tabs for the five actions, view switch), one flat sidebar entry per table linking straight to its rows,
filters on the column headers. Schema work (`Create Table`) is last in the sidebar and only on the db
page when the db is empty.

## Commands

Setup — order matters, `@db-man/components` depends on the built `@db-man/github`:

```sh
npm i
npm run build -w packages/github
npm start                        # dev server (== npm start -w packages/components)
```

After editing `packages/github` source, rebuild before the dev server can see it:

```sh
./rebuild_github.sh && npm start
```

| Task | Command |
|---|---|
| Test everything | `npm test` (== `npm run test --workspaces`) |
| Test one package | `npm run test -w packages/<pkg>` |
| Coverage (components; enforces `coverageThreshold`) | `npm run test:coverage -w packages/components` |
| Network test (github only) | `DBM_GH_TOKEN=... npm run tt -w packages/github` |
| Build everything / one package | `npm run build` / `npm run build -w packages/<pkg>` |
| Release | `npm run release` (test → build → `lerna publish`) |

Runners differ by package: `cli` / `github` / `google` / `slack` use `jest --detectOpenHandles`;
`components` uses `CI=true react-scripts test`, which does **not** collect coverage.

**Verify what you changed, not the whole tree.** A root `npm test` fans out all 40 `components`
suites at once, and they contend for CPU hard enough to inflate each suite's time several-fold
(measured here: one suite is 8.7 s on its own and 67.7 s inside a full run, and 27 of 33 timed
suites crossed 60 s — 33.7 minutes of suite time in one pass). Changed only `packages/github`?
`npm run test -w packages/github` — 8 suites, seconds — is the complete and sufficient check.
The whole tree is what CI runs.

## CI

`.github/workflows/test.yml` — on push to `main` and on every PR. Node 24, `npm ci`, builds
`packages/github`, runs `npm test`, then `npm run test:coverage -w packages/components`.
Env: `TZ=Asia/Shanghai`, secret `DBM_GH_TOKEN`. Coverage is only enforced in that last step.

`.github/workflows/cypress.yml` — on every push, runs `cypress-io/github-action` against
`packages/components` **without** `component: true`, so only `cypress/e2e/**` executes; component
specs (`src/**/*.cy.tsx`) never run on CI.

The other four workflows (`merge` / `split` / `validate` / `insights`) are `workflow_call` only —
nothing in this repo triggers them, but they are not dead. See Release.

## Release

Merging to `main` puts nothing live. Two consumers, two channels:

- **`db-man/split-table-db`** — the live data repo the portal points at by default. It calls all
  four reusable workflows as `db-man/db-man/...@main`, and each runs `npx @db-man/cli`. So a
  **workflow edit is live on merge while the CLI it calls is not**: adding a
  `npx @db-man/cli <newCommand>` line breaks downstream (against the old published CLI) with this
  repo's CI green. Change both together, or release first.
- **`db-man.github.io`** — the live portal, a thin shell around `@db-man/components` (`^0.1.x`).
  Its own `upgrade.yml` runs `npm i` weekly (Mon 00:00 UTC), so a published `@db-man/components`
  reaches the site with no edit in that repo; trigger that workflow to skip the wait.

`npm run release` = test → build → `lerna publish`; the root `publish` script then opens that
upgrade workflow.

## Gotchas

- **Test files are type-checked and compiled.** `packages/github/tsconfig.json` `include` is
  `./src/**/*.ts`, so `*.test.ts` lands in `dist/` and `es6/`. A type error in a test fails
  `npm run build`, and CI builds that package before testing it.
- **`@db-man/github` tests must mock two channels.** Mocking `./octokit` as `{ request }` alone is
  not enough — write paths go through `octokit(...).rest.repos.*` and throw `TypeError`. Supply
  `request` **and** `rest.repos.*`.
- **`*.tt.ts` is not part of `npm test`.** Jest's default `testRegex` does not match it; it runs via
  `npm run tt`, needs a real `DBM_GH_TOKEN`, and hits the network — so it never runs on CI.
- **CRA sets `resetMocks: true`** (`packages/components`). Module-scope
  `jest.fn().mockImplementation(...)` is wiped before every test — put implementations inside
  `it()` / `beforeEach()`. For the same reason the jsdom shims in `src/setupTests.ts` are plain
  functions, not `jest.fn()`.
- **Jest 27 does not support the package `exports` field.** Subpaths declared only in `exports`
  (e.g. `@uiw/react-json-view/light`) fail to resolve; `packages/components/package.json`
  `jest.moduleNameMapper` works around it. CRA merges object-form config, so defaults survive.
- **This repo is public.** Everything committed — docs and notes included — is world-readable and
  permanent. No tokens, no personal filesystem paths, no third-party internal information.
- **A module-level `debounce` is painful to test — shorten it, don't fake time it.** `ListPage`
  builds `debounce(updateUrl, 500)` at module scope. Rather than mixing `jest.useFakeTimers()` with
  RTL's `waitFor`, mock the delay: `jest.mock('lodash.debounce', () => (fn) => jest.requireActual('lodash.debounce')(fn, 20))`.
  The real `updateUrl` and the real `window.location` stay in play, so tests can assert on the URL.
- **Pick column headers by element, not by text.** `th.textContent` is the plain name (the funnel is an
  icon button with no text), but the same word also appears in row cells and in the filter chips, so
  `getByText('Name')` throws "found multiple elements". Query `.ant-table-thead th` and match on
  `textContent`. The funnel itself is reachable as `getByRole('button', { name: 'Filter Name' })`.
- **`ListPage` fetches twice on mount.** Both `useEffect` blocks in it (`deps: []` and
  `deps: [props.tableName]`) call `getData`, so every mount issues the same request twice. Not a
  correctness bug, but it doubles the request count. `docs/plans/2026-10-07-components-ut-coverage.md`
  §3.9.8 has the fix; a test named `fetches the rows twice on mount` pins the current behaviour.
- **`coverage/coverage-summary.json` goes stale — read the stdout table instead.** CRA writes
  `coverage-final.json` + lcov + text + clover by default, not a *summary*. The summary file only
  appears when you ask for it (`--coverageReporters=json-summary`), so an old copy can sit in
  `coverage/` and answer with the numbers of a run from days ago. Either read the text table jest
  prints, or write to a scratch dir: `--coverageReporters=json-summary --coverageDirectory=/tmp/cov`.
  To measure a few files without paying for the full ~5 minute run, add `--testPathPattern`.
- **antd `Table` inserts a hidden measure row.** The first `tbody tr` is
  `.ant-table-measure-row` (`aria-hidden`, zero height), so indexing `tbody tr` is off by one and
  "expect N rows" fails at N+1. Query `tr.ant-table-row` instead. Related: `react-simple-code-editor`
  renders a contenteditable `div.npm__react-simple-code-editor__textarea`, not a `textarea`.
- **A filter lives inside the column header now, so a click there must not sort.** antd puts the
  sorter's `onClick` on the whole `<th>`; the funnel button and its popover both `stopPropagation`, and
  both are needed (React portals still bubble through the React tree). Widen the filterable set through
  `helpers.getFilterColumns` only — a hand-written second list is how a funnel appears on a column the
  filtering ignores.
- **The list's presentation mode (`table` / `image` / `random`) is `PageContext.view`, not `ListPage`
  state.** The switch renders in `TableHeader`, one level above the page component, so `ListPage` reads
  the value and `DbTablePage` owns it (and writes `?view=`). Tests render `ListPage` with `view` in the
  context object; seeding the URL in a `ListPage` test would not reach it.
- **Compare primary key values with `utils.isSamePrimaryKey`, never `===`.** A `NUMBER` primary
  key is the JSON number `1` in the data file but the string `'1'` in a URL query or a form field,
  so `1 === '1'` is false and the row is silently not found. Five call sites had this bug; the fix
  and the affected list are in `docs/plans/2026-10-09-github-api-surface-gaps.md` §3.1.1.
- **`utils.getRecordFileName` is the only definition of a record file name.** The split-table CLI
  used to build the name itself for `NUMBER` keys (`row[primaryKey] + ''`, unsanitised) while
  `GithubDb` looked up the sanitised one, so a `1e21` key was written to `1e+21.json` and read from
  `1e_21.json` — a row the portal could never open. Anything that turns a primary key into a path
  calls it; see `docs/plans/2026-10-09-github-api-surface-gaps.md` §3.1.2.
- `formatDate` depends on `TZ=Asia/Shanghai`; CI supplies it through `env`, not the test script.
- **`GithubDbV2` captures the schema at construction.** It reads `this.dbsSchema` in `getTableSchema`
  (`GithubDbV2.ts:246`, `:249`), and `DbTablePage.tsx:26` keeps one client in a `useRef` — so a schema
  refresh while that page is mounted is invisible to it. `CommonPageWrapper.tsx:24` escapes this only
  by constructing on every render. Anything that updates the schema from inside a table page must
  rebuild the client, not just the context (`setDbs`).
- **Every GitHub request is sent with `cache: 'no-store'`** (`packages/github/src/octokit.ts`). GitHub
  serves Contents API reads with `cache-control: private, max-age=60` — files *and* directory listings
  — so without it a read right after a write can return the pre-write tree. Do not remove it, and do
  not replace it with `cache: 'no-cache'`: the `ETag` is not a content hash (three different
  directories returned the same one), so conditional requests would not be correct.
- Doc drift: root `DEVELOP.md` quotes `"test": "TZ=Asia/Shanghai lerna run test"`, but the real root
  script is `npm run test --workspaces`. `README.md` links `packages/insights`, which does not exist.

## Boundaries

- **No code before an approved plan.** A change that spans more than one package, alters a public
  API, changes a data format or a file-name rule, adds a CLI command or a workflow step, or needs
  more than one stage starts with a plan, following the location and lifecycle rules below — not
  with an edit. Exempt, and they may go straight to the change: one-file fixes, docs-only edits,
  dependency bumps, read-only investigation. Say in one line which exemption you are taking, so the
  next reader can check the call.
- **Approval is a field, not a feeling.** A new plan carries `- Approval: pending`. While that line
  reads that way the plan is a proposal: read it, ask, revise it — do not implement it. Only after
  the user gives an explicit go-ahead (a bare `approved`, or its one-word equivalent) does the line
  become `- Approval: approved YYYY-MM-DD`, and only then are the plan's own stages in scope —
  nothing beyond them. A mode switch in the tool, a reply that could be read either way, or a plan
  you wrote yourself is **not** approval.
- **`- Status:` is progress, never permission.** `reproduced, not fixed`, `Stage 1 done` and their like
  describe how far the work has got; they say nothing about whether you may start. Two fields, two
  meanings — do not collapse them, and never back-fill an approval into the status line.
- Plans live in `docs/plans/YYYY-MM-DD-<topic>.md`. **Each plan belongs to its task: read others
  freely, but do not edit or merge someone else's** — add your own file instead.
- **A live plan is a work order; a finished one is a record.** While stages remain, keep the plan
  true for the next executor: update the `- Status:` block (what is done, plus the commit hash),
  and if one of its decisions gets reversed, add a dated blockquote above that section
  (`> **YYYY-MM-DD revised: …**`) instead of rewriting it — the old text and any rejected option
  stay, or the next person proposes them again. Once every stage is done the plan is **frozen**:
  no retro-edits, a later reversal starts a new plan, and at most a one-line pointer is added to
  the old header. Re-amending finished plans on every reversal is what would make the
  `YYYY-MM-DD-` prefix meaningless. Precedents: `2026-10-09-github-api-surface-gaps.md` §2.1 (old
  comparison kept as §2.1.2) and §2.3 (live, amended in place, old text kept);
  `2026-10-09-primary-key-val-type.md` (finished — status block only, body untouched).
- **A plan enters the repo in its own commit, after the work it records.** Never put
  `docs/plans/*.md` in a commit that touches code. The `- Status:` back-fill quotes that commit's hash,
  so it can only be written once the commit exists; a plan swept into the code commit has no later
  commit left to ride, and the result is either a stray modified plan that no other session is allowed
  to touch, or a tracked plan sitting in `main` claiming "uncommitted" long after it shipped. Order:
  land the code → back-fill `- Status:` → commit the plan alone (`docs: ...`), and ask for that commit
  separately — one "commit" from the owner covers the code only. A plan committed before it is
  implemented is the exception (it buys little: another agent reads the working tree anyway); its
  back-fill then costs its own `docs:` commit, so say so when proposing it.
  Precedent for the shape that works — plan first lands already back-filled: `94592a4`, `c7247de`,
  `ff4a637`, `f09e9d5`, `0aa2a39`. The six that broke it: `25f1b01`, `261b7ba`, `8898a71`, `fc3f148`
  (plan swept into the code commit — two left a dirty plan behind, two left a shipped plan still
  reading "uncommitted") and `2d58862`, `814fc41` (plan committed before its work landed — the
  back-fill was never made, so `371f6b3` and `141be4b` shipped work their plans still call unfinished).
- Plans are written in English, for a downstream executor, and must be self-contained: exact
  commands, paths, mock shapes, and acceptance criteria.
- Multiple agents may work in this tree at the same time. Stage and commit only the files you
  changed — do not sweep someone else's in-flight edits into your commit. If files you did not
  touch show up as modified, leave them alone and say so.
- **One edit may reach a frozen plan: a language change.** On 2026-11-17 every plan in
  `docs/plans/` was translated from Chinese to English in a single pass, finished plans included,
  at the owner's direction. Translation changes no decision, so it is the one exception to the
  freeze above — and it is not licence to retro-edit anything else.
