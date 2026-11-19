# Make a create actually show up: sync the schema in memory, and stop trusting GitHub's 60-second HTTP cache

- Date: 2026-11-18
- Scope: `packages/github` **and** `packages/components`. The `packages/github` edit is a built
  artifact — `./rebuild_github.sh` is required before the dev server can see it
- Status: **stage 1, 2, 3 and the `CreateDb` half of 4/5 implemented and green, committed in
  `261b7ba` (see §9). The `CreateTableForm` half is parked on D7 and its page is untouched**
- Approval: approved 2026-11-19 (owner: "开始") — for the stages listed above only. **D7 is still open**
- Related: `docs/plans/2026-11-18-create-entry-placement.md` (the IA half of the same discussion: where
  the two Create entries live). That plan owns `LeftSideMenu.tsx`, `PageHeaderContent.tsx`,
  `PageLayout.tsx`, `DbTableLayout/Database.tsx` and their tests — **this plan does not edit any of them**
- Baseline: clean tree at `c7247de` (2026-11-18). The `create-entry-placement` work revision 1 was
  drafted against has since been committed (`ff68acb`, `7cafa81`, `c7247de`); **every line number
  below was re-verified against `c7247de`**, not against the earlier dirty tree
- Revision: 2 — six factual corrections and one newly found blocking question (D7) after an evidence
  audit of revision 1. See §8 for what was wrong and what is still unverified
- Where: `packages/github/src/octokit.ts` (+ new `octokit.test.ts`),
  `packages/components/src/contexts/AppContext.ts`, `packages/components/src/layout/App.tsx`,
  `packages/components/src/pages/Settings/helpers.ts`,
  `packages/components/src/pages/CreateDb/index.tsx`,
  `packages/components/src/pages/CreateTable/CreateTableForm.tsx`,
  `packages/components/src/pages/Settings/DbConnections.tsx`, and their tests

---

## 0. Goal and non-goals

**Goal.** Today `Create` on `/create-db` commits `dbs/<name>/dbcfg.json` and stops. The top nav, the
left menu and every page read `dbs` from a localStorage snapshot (`LS_KEY_DBS_SCHEMA`) that only
`reloadDbsSchemaAsync()` refreshes — and that function ends in `window.location.reload()` after 3 s.
So the user must click a second button called `Reload DBs Schema`, and that button is the only path to
the library they just created.

After this change: **Create commits, re-reads the schema, updates React state, and the new db appears
in the top nav without a page reload.** The two `Reload DBs Schema` buttons disappear; the manual
action survives in Settings, where connection and sync belong.

There are **two independent defects** here, and it matters which is which:

| # | Defect | Fixed by |
| --- | --- | --- |
| 1 | A GitHub Contents GET may be answered from the browser's HTTP cache for 60 s after a write, so a re-read can return the pre-write tree | D1 only (`octokit.ts`) |
| 2 | Even with a fresh read, nothing puts the result into React state without a full page reload | D2 + D4 |

A **third** defect surfaced during the revision-2 audit, and it is not a bug in the same sense: a table
created from the `Create Table` **Form** tab has no `columns` field (`types.ts:80` requires one), so it
is rejected by the sync before any of the above matters. It blocks the table half of the goal and is
left open as **D7** for the owner to decide.

D1 is a correctness fix and can ship alone (stage 1). D2/D4 are the UX fix. **Do not merge them into
one stage** — if stage 1 lands alone, the old button still works and nothing regresses.

**Non-goals** (deliberate):

- No URL, route or visible-label changes. `/_management/:dbName/create` stays; `Create DB` stays the
  nav label while the page h1 says `Create Database` (`CreateDb/index.tsx:122`) — noted elsewhere
- No change to `DbTablePage`'s `useRef(new GithubDbV2(...))` (`DbTablePage.tsx:26-27`). That instance
  caches `dbsSchema` internally (`GithubDbV2.ts:152`, read at `:246` and `:249`) and would not see a
  schema update while mounted. The create flow never has a `DbTablePage` mounted, so it is out of
  scope — recorded in `AGENTS.md` instead (§3.7)
- No `409`-specific message for `createTableSchema` (`GithubDbV2.ts:461-473`). Real, separate
- No column editor on the `Create Table` form. Whether that page should collect `columns`, submit
  `columns: []`, or lose its Form tab is **D7**, and this plan does not decide it
- No optimistic local merge of the just-created schema, no auto-retry, no polling (§2, D6)
- No change to `App.tsx:25` (`if (!dbs) return <Settings />;`). That branch is dead — `JSON.parse('{}')`
  is truthy — but turning it into a real empty-state check changes where a brand-new user lands. Not
  here
- No editing of the four files owned by `2026-11-18-create-entry-placement.md`

## 1. Facts this plan is built on

| Fact | Evidence |
| --- | --- |
| GitHub answers Contents API reads with a 60-second private cache directive | measured 2026-11-18: `GET /repos/db-man/db-man/contents/AGENTS.md` → `cache-control: private, max-age=60, s-maxage=60`, `etag: "d9d4ae80…"` |
| **Directory** listings carry the same directive | measured the same day on `/contents`, `/contents/docs`, `/contents/packages` — all three returned `cache-control: private, max-age=60, s-maxage=60`, and the bodies differ (19 entries vs 1 entry `plans`), so this is not a measurement artefact |
| A real browser does reuse those entries | DevTools Network, `/create-db`, two `Reload DBs Schema` clicks: `dbs.json` **200 (disk cache) 1 ms**, `db_files_dir%2Fiam%2Fdbcfg.json` **200 (disk cache) 1 ms** (×2), against `db_files_dir` **200 2.1 kB 424 ms** for the uncached one. `1 ms` means the CORS `OPTIONS` preflight did not even run |
| The disk cache survives `window.location.reload()` | same capture: `(disk cache)` hits appear after a page reload, so the old "3 s then reload" ending does not clear it |
| `ETag` is **not** a content hash and not the branch head | three different directories returned the identical `54a54807…`; `main` head was `3fd2ea59…`. The generation rule is unknown — do not build anything on it |
| RFC 9111 requires invalidation of the **target URI only** | §4.4 verbatim: "A cache MUST invalidate the target URI … when it receives a non-error status code in response to an unsafe request method"; other URIs are `MAY`. So `PUT …/contents/dbs/x/dbcfg.json` does **not** have to invalidate `GET …/contents/dbs` |
| octokit's browser build honours `cache` and allows a fetch override | `@octokit/rest@18.12.0` → `@octokit/request@6.2.8`; `dist-web/index.js:27` `const fetch = requestOptions.request && requestOptions.request.fetch \|\| globalThis.fetch`; `:29-30` `fetch(requestOptions.url, Object.assign({…}, requestOptions.request))`. The option reaches that point through `@octokit/core/dist-node/index.js:79` `request: Object.assign({}, options.request, { hook })`. `@octokit/types` `RequestRequestOptions.d.ts:16` declares `fetch?: Fetch` |
| The current client passes no fetch and no cache option | `octokit.ts:14` — `const octokit = (auth: string) => new Octokit({ auth });` |
| Every schema read goes through that one factory | `GithubV2.ts:177` (`getRawContentByPath`, the single reader behind `listDir` / `getFileRawContent` / `getFileContentAndSha`) and `:573` (`getDbsCfg` → `getFileRawContent`) |
| `dbs` is computed, not stored | `App.tsx:15-17` parses localStorage into a `const` inside the component body; `AppContext.Provider` at `:27`. There is no setter — see `AppContext.ts:5-13` |
| 11 non-test modules call `useAppContext()`; **6** of them read `dbs` | `grep -rln 'useAppContext()' packages/components/src --include=*.tsx --include=*.ts \| grep -v test \| wc -l` → 11. `dbs` is destructured in `PageLayout.tsx:17`, `DbTableLayout/Database.tsx:13`, `IframePageWrapper.tsx:9`, `PageHeaderContent.tsx:38`, `Query/index.tsx:45`, `ViewPage/index.tsx:24`. All 11 re-render when the provider value changes, and none of them needs an edit |
| `LS_KEY_DBS_SCHEMA` is read in 7 places across 5 non-test modules | `App.tsx:16`, `CommonPageWrapper.tsx:31`, `DbTablePage.tsx:35` + `:75`, `dbs.ts:22` + `:24`, `example/DbConnectionsExample.tsx:6`. Not all of them are client construction — `dbs.ts` reads per call |
| `CommonPageWrapper` rebuilds its client on every render | `CommonPageWrapper.tsx:24` assigns `githubDbV2Ref.current = new GithubDbV2({…})` **in the render body**, reading `LS_KEY_DBS_SCHEMA` at `:31`. One state change upstream → new client with the new schema |
| The write path is a plain Contents PUT | `GithubDbV2.ts:441-448` (`createDatabaseSchema` → `createFile`), `:461-473` (`createTableSchema` → `saveFile`), path from `GithubDbV2.ts:187` ¹ |
| `validateDbsSchame` throws before it reports | `helpers.ts:72-77`: pushes `Missing table columns`, then unconditionally calls `table.columns.forEach` → `TypeError`. Already recorded in `docs/plans/2026-10-07-components-ut-coverage.md:560` |
| `reloadDbsSchemaAsync` has exactly three callers | `CreateDb/index.tsx:71-78`, `CreateTableForm.tsx:71-78`, `DbConnections.tsx:76` |
| `DbTable.columns` is **required**; `DatabaseSchema.description` is required | `packages/github/src/types.ts:80` (`columns: DbColumn[]`, no `?`), `:110-115` |
| `CreateTableForm` submits an object with **no `columns` field** | `CreateTableForm.tsx:18-22` (`defaultFormValues = { name, description, tables }`) cast at `:46-48`; `createTableSchema` appends it verbatim (`GithubDbV2.ts:461-473`). **This is why the table half of D4 is blocked — see D7** |
| That `TypeError` escapes `reloadDbsSchemaAsync` with nothing to catch it | `helpers.ts:72-77` pushes `Missing table columns` and then calls `table.columns.forEach` unconditionally; the call site at `:171` is **outside** any `try`, and all three callers invoke the function without `await` → unhandled rejection, page unchanged, no message |
| `createFile` and `saveFile` fail differently on a second click | `createFile` rejects a `sha` outright (`GithubV2.ts:393-397`) and GitHub answers 422 when the path exists (`:377`); `createTableSchema` uses `saveFile` with a freshly read `sha` (`GithubDbV2.ts:461-473`), so a second click **succeeds and appends the table twice** |

¹ `GithubDbV2.ts:187` `getDbConfigPath`; the produced path is `dbs/<name>/dbcfg.json`
(`GithubDbV2.test.ts:168`).

## 2. Decisions

### D1 — every GitHub request from `@db-man/github` is sent with `cache: 'no-store'`

One file, five lines:

```ts
// packages/github/src/octokit.ts
import { Octokit } from '@octokit/rest';

/**
 * GitHub answers Contents API reads with `cache-control: private, max-age=60`.
 * Every read in db-man happens because the user just asked for it — often right
 * after a write — so a 60 s window that can answer with the pre-write tree is
 * never acceptable here. `no-store` neither reads nor populates the cache.
 */
export const noStoreFetch: typeof fetch = (input, init) =>
  fetch(input, { ...init, cache: 'no-store' });

const octokit = (auth: string) =>
  new Octokit({ auth, request: { fetch: noStoreFetch } });

export default octokit;
```

Why the custom fetch rather than passing `request: { cache: 'no-store' }`: the latter also
type-checks (`RequestRequestOptions` has `[option: string]: any`) and would work, but it relies on
octokit spreading arbitrary request options into the `fetch` init — an implementation detail. `fetch`
is the documented extension point (the type comment says "Custom replacement for built-in fetch
method"). Prefer the documented seam.

`noStoreFetch` is exported **only** so `octokit.test.ts` can call it; nothing else imports it.

### D2 — `dbs` becomes React state, and the provider gains `setDbs`

`contexts/AppContext.ts:5-13` gains one field:

```ts
setDbs: (dbs: types.DatabaseMap) => void;
```

`layout/App.tsx`:

```ts
const [dbs, setDbs] = useState<types.DatabaseMap>(() =>
  JSON.parse(localStorage.getItem(LS_KEY_DBS_SCHEMA) || '{}'),
);
```

- The lazy initialiser replaces the per-render `JSON.parse`.
- `setDbs` is added to the provider value at `:27-43`. The value object is already rebuilt on every
  render; that is pre-existing and not made worse.
- localStorage stays the **storage** of the snapshot (`LS_KEY_DBS_SCHEMA` is read in 7 places across
  5 non-test modules — §1), React state becomes the **rendering** source. Both are updated by D3's
  sync function, in that order — localStorage first, so a client built during the re-render sees the
  new value.
- `App.tsx:25` stays untouched (§0).

### D3 — `helpers.ts` splits into `validateDbsSchema` / `syncDbsSchemaAsync` / `reloadDbsSchemaAsync`

New/changed exports, all in `pages/Settings/helpers.ts`:

```ts
export const validateDbsSchema = (dbsSchema: types.DatabaseMap): string[]
export const syncDbsSchemaAsync = (
  token: string, owner: string, repoName: string,
): Promise<types.DatabaseMap>
export const reloadDbsSchemaAsync = (
  token: string, owner: string, repoName: string, messageApi: MessageInstance,
): Promise<void>          // signature unchanged
```

- `validateDbsSchema` is the old body of `validateDbsSchame` (`:57-102`, note the typo is corrected)
  returning the `errors` array instead of calling `message.warning` itself and returning a boolean.
  Two bugs are fixed while it is open: `tables` may be missing (`:67-68` would throw on
  `tables.forEach`) and `columns` may be missing (`:72-77` throws on `columns.forEach`). In both cases
  push the error and `return` from that db's callback — do **not** fall through to the inner loop.
- `syncDbsSchemaAsync` does: build a `GithubV2` client → `getDbsCfg()` → read `repoPath` / `dbModes`
  → `loadDbsSchemaAsync` → `validateDbsSchema` → write the three localStorage keys
  (`LS_KEY_GITHUB_REPO_PATH`, `LS_KEY_GITHUB_REPO_MODES`, `LS_KEY_DBS_SCHEMA`) → return the map. On
  any failure it **throws** and writes nothing (validation runs before the writes). Its error messages
  are the existing strings — `Failed to get dbs.json! Reason: …`, `Repo path not found in dbs.json!`,
  `DB modes not found in dbs.json!`, the 404 explanation from `loadDbsSchemaAsync:45-47`, and
  `errors.join('\n')` for a bad schema.
  This is one deliberate behaviour change: today `LS_KEY_GITHUB_REPO_PATH` is written at `helpers.ts:149`
  **before** the schema is loaded, so a later failure leaves a half-updated snapshot. After D3 no key
  is written unless the whole read validates. No test pins the old half-write (the cases at `:147` and
  `:165` assert only `REPO_MODES` / `DBS_SCHEMA`), but call it out in the commit message — it is the
  kind of thing that looks like a regression to whoever reads the diff.
- `reloadDbsSchemaAsync` becomes a thin wrapper: `try { await syncDbsSchemaAsync(...) }`, catch →
  report, return. Three user-facing messages exist today and **all three** must survive; revision 1
  named only two and would have silently dropped the first:

  | Today | Where | Where it goes |
  | --- | --- | --- |
  | `messageApi.info('Start loading DBs schema...')` | `helpers.ts:121` | stays at the top of the wrapper, before the `try` |
  | `messageApi.info('Finish loading DBs schema! Will reload window in 3s!')` + 3 s `window.location.reload()` | `:178-181` | unchanged, on the success path |
  | `messageApi.error('DB schema is invalid! Will not save to localStorage!')` | `:172` | into the `catch`, on the `InvalidDbsSchemaError` branch |

  `syncDbsSchemaAsync` itself emits **no** message — that is what makes it reusable by D4, where the
  reporting is different. **The reload stays in the wrapper**: switching connection changes
  token/owner/repo, and every client in the tree was built from the old ones, so a full reset is the
  honest action.

The catch must keep the two error classes apart, because they already behave differently:

| Failure | Reporting |
| --- | --- |
| Schema read/parse failed | `errMsg(err.message, err)` |
| Schema is structurally invalid | `message.warning(errors.join('\n'), 20)` **and** `messageApi.error('DB schema is invalid! Will not save to localStorage!')` |

Distinguish them with one exported marker rather than string matching:

```ts
export class InvalidDbsSchemaError extends Error {
  constructor(public readonly errors: string[]) { super(errors.join('\n')); }
}
```

`syncDbsSchemaAsync` throws that type for validation failures and a plain `Error` for everything else;
`reloadDbsSchemaAsync` tests `instanceof`. This is the smallest thing that keeps `errMsg` (console +
`message.error`) away from the "invalid schema" path, which is what the current tests pin.

### D4 — the create page commits, then syncs, with two separate error domains

**Scope warning.** The `CreateDb` half is ready to implement. The `CreateTableForm` half is **blocked
by D7**: that page submits a `DbTable` with no `columns` field, so no choice of validator makes it a
valid table. Do not implement the table half before D7 is answered.

`CreateDb/index.tsx:45-69` becomes:

```ts
const { setDbs } = useAppContext();                 // new import

const handleFormSubmit = async () => {
  const dbConfig = { ...formValues } as types.DatabaseSchema;

  // 1. Refuse to commit something the sync would reject seconds later.
  const errors = validateDbsSchema({ [dbConfig.name]: dbConfig });
  if (errors.length) { setErrorMessage(errors.join(' ')); return; }

  const token = localStorage.getItem(constants.LS_KEY_GITHUB_PERSONAL_ACCESS_TOKEN) || '';
  const owner = localStorage.getItem(constants.LS_KEY_GITHUB_OWNER) || '';
  const repo = localStorage.getItem(constants.LS_KEY_GITHUB_REPO_NAME) || '';

  setSaveLoading(true);
  try {
    const _result = await githubDbV2?.createDatabaseSchema(dbConfig);   // commit domain
    if (!_result) return;

    messageApi.success(
      <CommitSuccessMessage message="Database schema created." url={_result.commit.html_url} />,
      10,
    );

    try {                                                                // sync domain
      const dbsSchema = await syncDbsSchemaAsync(token, owner, repo);
      setDbs(dbsSchema);
      if (!dbsSchema[dbConfig.name]) {
        messageApi.warning('Committed, but the GitHub directory listing does not show this database yet. Retry from Settings → Reload schema in a minute.', 10);
      }
      changeBothFormAndJsonEditor(defaultFormValues);                    // no duplicate submit
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unknown error';
      messageApi.warning(`Committed to GitHub, but the local schema was not refreshed: ${reason}`);
      changeBothFormAndJsonEditor(defaultFormValues);                    // cleared: a 2nd click would 422
    }
  } catch (err) {
    console.error('createDatabaseSchema, err:', err);
    setErrorMessage('Failed to create database schema on server!');
  } finally {
    setSaveLoading(false);
  }
};
```

`CreateTableForm` reuses the skeleton — `createTableSchema(dbName, tableConfig)`, `Table schema
created.`, `Failed to create table schema on server!`, visibility check
`!dbsSchema[dbName]?.tables.some(t => t.name === tableConfig.name)` — **except the
`validateDbsSchema({ [dbConfig.name]: dbConfig })` line, which cannot be carried over**: an object
`{ name, description, tables }` is not a database and has no `columns`, so `validateDbsSchema` would
reject every submit. What replaces it is D7.

Four rules, each with a reason:

1. **Two `try` blocks, not one.** This is *not* a fix for an existing bug — today
   `reloadDbsSchemaAsync` is a separate button handler and never throws (all four failure paths
   `return`). The reason is forward-looking: D4 is the first change that puts a second,
   independently-failing step inside the submit handler, and a throw from it must not be reported as
   "create failed".
2. **Validate before committing — on `CreateDb` this is goal-critical, not a nicety.** The form
   allows `description: ''` (`CreateDb/index.tsx:93-99`) and `validateDbsSchema` rejects that
   (`helpers.ts:64-66`); validation is all-or-nothing over the whole map (`helpers.ts:171-176`), so
   committing an empty description means the sync refuses to save **any** db and the nav never gains
   the new one. The pre-commit check is what makes the goal hold for the most likely input.
3. **The visibility check is a check, not a fallback.** It never invents an entry; it says out loud
   that the commit is not visible yet (GitHub-side propagation, which has no guarantee).
4. **Clear the form on both sync outcomes — for two different reasons.** `CreateDb` writes with
   `createFile`, which refuses a `sha` (`GithubV2.ts:393-397`) and gets `422` from GitHub when the
   path already exists (`:377`), so a second click surfaces as "Failed to create…".
   `CreateTableForm` writes with `saveFile` at a freshly read `sha` (`GithubDbV2.ts:461-473`), so a
   second click **succeeds and appends the same table twice**. Both are worse than clearing.

Token/owner/repo are read inside the handler exactly as the deleted `handleReloadDbsSchema` did
(`CreateDb/index.tsx:73-75`) — same keys, same `|| ''` shape (that is the existing style, not a new
fallback: an unconfigured connection still ends in a GitHub 401, as it does today).

### D5 — delete the two buttons; put one manual trigger in Settings

- Remove `handleReloadDbsSchema`, the `Reload DBs Schema` `<Button>` and the `{' | '}` separator from
  `CreateDb/index.tsx:71-78,133-135` and `CreateTableForm.tsx:71-78,133-135`.
- Remove the now-unused imports in both files: `Text`/`Typography` (`CreateDb:3,16`,
  `CreateTableForm:3,16`) and `reloadDbsSchemaAsync` (`:11` in both).
  **`constants` stays in `CreateDb`** — revision 1 said to drop it, but D4's submit handler reads the
  three localStorage keys itself (`:73-75`), so the import is still needed. `CreateTableForm` keeps
  its `constants` too, because its button is parked with D7.
- Add to the `DbConnections` button row (`DbConnections.tsx:195-203`, next to Export / Import / Reset):

  ```tsx
  <Tooltip title="Re-read dbs.json and every dbcfg.json from GitHub, then reload the page.">
    <Button onClick={handleReloadSchema}>Reload schema</Button>
  </Tooltip>
  ```

  `handleReloadSchema` reads the three localStorage keys and calls `reloadDbsSchemaAsync(...,
  messageApi)` — the existing behaviour, unchanged, now reachable from where connection lives. This
  is also the documented recovery path for out-of-band edits made on github.com.

### D6 — alternatives considered and rejected

| Option | Why not |
| --- | --- |
| `request: { cache: 'no-store' }` on the Octokit options | Works, but depends on an undocumented spread of request options into the fetch init. Keep as a fallback only if `tsc` rejects the `typeof fetch` assignment (see §6) |
| `cache: 'no-cache'` (conditional request) | Needs `ETag` to change exactly when content changes. Measured: three different directories return the **same** `ETag`, so the semantics are unknown. Rejected on evidence |
| `?t=${Date.now()}` cache buster | Changes the URI, which changes GitHub's own cache key and ETag for every request, wastes rate limit, and pollutes logs |
| Fake the new entry into the local map, then sync later | Creates a truth that does not exist on GitHub; the next reload silently contradicts it. Exactly the "fallback" shape this repo avoids |
| Auto-retry / poll until visible | Turns a 1-second propagation delay into N requests against the user's rate limit, and hides the fact that the directory listing is behind |
| `window.dispatchEvent(new CustomEvent(...))` instead of `setDbs` | Keeps the create pages off `AppContext` (cheaper tests) but hides the coupling in a global event bus |
| Keep `reloadDbsSchemaAsync` on the create pages (3 s reload) | With D1 in place this is now *correct* — the reload would fetch fresh. It is still rejected: full page flash, the commit-success message is thrown away, and the user waits 3 s. Correctness is D1's job; this is a UX choice |
| Read file contents from `download_url` | Raw CDN, ~5 min cache. The field is right there in the API response — a trap worth naming |

### D7 — (OPEN — blocks the `CreateTableForm` half of D4) what the table form actually submits

Not decided, and deliberately left to the owner. This is not an implementation detail: it decides
whether the goal can hold *at all* on that page.

Facts, all read against `c7247de`. **None of them was produced by running the app** — this is a code
reading, and §5 step 9 is how it gets confirmed in one minute:

| Fact | Evidence |
| --- | --- |
| `DbTable.columns` is required | `packages/github/src/types.ts:80` — `columns: DbColumn[]`, no `?` |
| The form produces no `columns` | `CreateTableForm.tsx:18-22` (`defaultFormValues = { name, description, tables }`) cast at `:46-48` |
| `createTableSchema` appends it verbatim to `dbcfg.json` | `GithubDbV2.ts:461-473` |
| The sync then throws `TypeError` | `validateDbsSchame` pushes `Missing table columns` and immediately calls `table.columns.forEach` (`helpers.ts:72-77`) |
| Nothing catches it | the call at `helpers.ts:171` is outside any `try`, and all three callers invoke without `await` → unhandled rejection, page unchanged, no message |

Consequence: **a table created from the Form tab cannot appear in the UI today**, for a reason that
has nothing to do with D1's cache. The JSON tab can still produce a valid table, which is presumably
why this has gone unnoticed. D3's validation fix does not help — it turns the `TypeError` into a
clean "invalid schema, nothing saved", which still leaves the table invisible.

Candidate answers (none chosen):

| Option | Consequence |
| --- | --- |
| A. The form collects `columns` | Largest change: a column editor UI plus its tests. Out of proportion for this plan |
| B. Submit `columns: []` | One line. `validateDbsSchema` accepts it: `[]` is truthy so the guard at `:72` does not fire, and `forEach` over `[]` is a no-op. **Whether a zero-column table renders sanely on the list page is not verified** — check `/iam` before choosing this |
| C. Drop the Form tab, JSON only | Removes the broken half instead of fixing it. Changes the page's affordance |

This plan's goal only requires *a* visible table after Create, so B is the smallest thing that makes
the goal reachable; A is the honest end state but a separate piece of work. Either answer changes
what lands in the user's `dbcfg.json`, hence the open status.

## 3. Landing points

### 3.1 `packages/github/src/octokit.ts` (D1)

Replace `:14`. Keep the file's existing "why `@octokit/rest` instead of `octokit`" comment block
(`:3-12`) — it still explains a real choice.

### 3.2 `packages/github/src/octokit.test.ts` (new, D1)

```ts
import octokit, { noStoreFetch } from './octokit';

describe('noStoreFetch', () => {
  it('sends every request with cache: no-store and keeps the rest of the init', async () => {
    const spy = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}'));
    await noStoreFetch('https://api.github.com/x', { method: 'GET' });
    expect(spy).toHaveBeenCalledWith(
      'https://api.github.com/x',
      expect.objectContaining({ method: 'GET', cache: 'no-store' }),
    );
    spy.mockRestore();
  });
});
```

No network: `fetch` is replaced. `jest.mock('./octokit')` in `Github.test.ts:4` / `GithubV2.test.ts:4`
keeps working with an added named export (automock covers it).

### 3.3 `packages/components/src/contexts/AppContext.ts` (D2)

Add `setDbs` to the interface at `:5-13`. Nothing else.

### 3.4 `packages/components/src/layout/App.tsx` (D2)

`useState` import; `dbs` at `:15-17` becomes state; `setDbs` added to the provider value at `:27-43`.

### 3.5 `packages/components/src/pages/Settings/helpers.ts` (D3)

`:8-55` `loadDbsSchemaAsync` unchanged (it already produces the 404 message).
`:57-102` `validateDbsSchame` → exported `validateDbsSchema`, pure, two `return`s added.
`:115-182` `reloadDbsSchemaAsync` → wrapper + new `syncDbsSchemaAsync` + `InvalidDbsSchemaError`.
`saveConnectionToLocalStorage` (`:104-113`) unchanged.

### 3.6 `CreateDb/index.tsx`, `CreateTable/CreateTableForm.tsx` (D4, D5)

`CreateDb`: `:3` imports, `:11` helper import, `:13` constants, `:16` `Text`, new
`useAppContext()` at `:25`, `:45-69` submit, `:71-78` deleted, `:133-135` deleted.

`CreateTableForm`: same line numbers, `githubDbV2.createTableSchema(dbName, tableConfig)` at `:52` —
**but only after D7 is answered**; until then, land the `CreateDb` half and leave this page alone.

### 3.7 `pages/Settings/DbConnections.tsx` + `AGENTS.md` (D5)

Button row at `:195-203`. Then one Gotchas entry in `AGENTS.md`:

> **`GithubDbV2` caches the schema at construction.** `DbTablePage.tsx:26` holds one in a `useRef`, and
> `GithubDbV2` reads `this.dbsSchema` at `:246` / `:249`. A schema update while that page is
> mounted is invisible to it. `CommonPageWrapper.tsx:24` is safe only because it re-constructs on every
> render. Anything that refreshes the schema from inside a table page must rebuild the client too.

## 4. Tests

### 4.1 Commands

```sh
# stage 1 (packages/github): 8 existing suites + the new octokit suite
npm run test -w packages/github

# then, because @db-man/github is a built artifact
./rebuild_github.sh

# stages 2-5 (packages/components) — note the nested-npm form is required
cd packages/components
CI=true npx react-scripts test --watchAll=false \
  --testPathPattern='(pages/Settings/(helpers|DbConnections)|pages/CreateDb|pages/CreateTable)'
npx tsc --noEmit --declaration false --declarationMap false --emitDeclarationOnly false
npx eslint src/pages/Settings/helpers.ts src/pages/Settings/DbConnections.tsx \
  src/pages/CreateDb/index.tsx src/pages/CreateTable/CreateTableForm.tsx \
  src/layout/App.tsx src/contexts/AppContext.ts --ext .ts,.tsx
```

`npm run test -- --testPathPattern=…` does not work here: the outer script is
`CI=true npm run test-cra` and the argument is eaten (`docs/plans/2026-11-17-table-management-render-columns.md`
§4.1). CI's gate is `npm run test:coverage -w packages/components` (~5 min); run it once before
handing over, not on every iteration.

### 4.2 Mock shapes

`CreateDb/index.test.tsx:13-20` and `CreateTableForm.test.tsx:8-15` currently mock the helper module
with a factory returning **only** `reloadDbsSchemaAsync`. With D4 the pages import
`syncDbsSchemaAsync` **and** `validateDbsSchema`; a factory missing either yields `undefined` and a
`TypeError` at click time. Use:

```ts
jest.mock('../../pages/Settings/helpers', () => ({
  ...jest.requireActual('../../pages/Settings/helpers'),
  syncDbsSchemaAsync: jest.fn(),
}));
```

`requireActual` keeps the real `validateDbsSchema` (pure, and the module constructs `GithubV2` only
inside functions, so importing it opens no client).

`resetMocks: true` is real — `react-scripts/scripts/utils/createJestConfig.js:68`. Revision 1 stated
its effect backwards. What survives is the **mock function**, which the factory creates once and Jest
keeps in its registry; what is wiped before every test is that mock's **implementation**. That is
precisely what the existing suites already do and say (`CreateDb/index.test.tsx:9-11`: "The
implementation is set inside `beforeEach` because CRA sets `resetMocks: true`"). Rule: create mocks
in the factory, set every `mockResolvedValue` / `mockReturnValue` inside `beforeEach`, and never rely
on a `mockImplementation` written at module scope.

`renderPage` / `renderForm` must additionally wrap in `AppContext.Provider` (`useAppContext() throws
without it`, `AppContext.ts:17-23`):

```tsx
<AppContext.Provider value={{
  dbs: {}, setDbs, getTablesByDbName: () => [], getViewsByDbName: () => [],
  getViewByDbNameViewName: () => null,
}}>
```

`setDbs` is a fresh `jest.fn()` per render so it can be asserted.

### 4.3 `packages/github/src/octokit.test.ts` (new)

As §3.2 — one case.

### 4.4 `pages/Settings/helpers.test.ts`

Existing 10 cases stay, with **five assertion-shape edits** forced by D3's single catch:

| Line | Change |
| --- | --- |
| `:131-133` `dbs.json cannot be read` | `errMsg` now receives two args — add `expect.anything()` |
| `:147` `no repoPath` | same |
| `:165` `no dbModes` | same |
| `:203-208` `404 dbcfg.json` | already two args — unchanged |
| `:219-222` `raw error` | already two args — unchanged |

Behaviour is unchanged (`errMsg` still console.errors and `message.error`s the same string); only the
number of arguments grows, because every fetch-stage failure now funnels through one `catch`.

New cases, for `syncDbsSchemaAsync` (call the real function, mock `@db-man/github` as the file already
does at `:11-13`):

| # | Assertion |
| --- | --- |
| 1 | Success returns the map **and** writes all three localStorage keys |
| 2 | `getDbsCfg` rejects → throws, message contains `Failed to get dbs.json! Reason: boom`, nothing written |
| 3 | No `repoPath` → throws `Repo path not found in dbs.json!`, nothing written |
| 4 | No `dbModes` → throws `DB modes not found in dbs.json!`, nothing written |
| 5 | A db without `name` → throws `InvalidDbsSchemaError` carrying the message, nothing written |
| 6 | A table with **no `columns` field** → throws `InvalidDbsSchemaError` with `Missing table columns`, and does **not** throw `TypeError` — this replaces `:277-291`, which currently pins the bug |
| 7 | A db with **no `tables` field** → `InvalidDbsSchemaError`, not `TypeError` (same class of bug, one level up) |

For `validateDbsSchema` directly (now exported, cheap): the six missing-field classes from
`2026-10-07-components-ut-coverage.md:362` can be asserted on the returned array instead of through the
whole path — 6 short cases, no mocks at all.

### 4.5 `pages/CreateDb/index.test.tsx`

Replace `:107-123` (`reloads the dbs schema using the stored connection`) with:

| # | Assertion |
| --- | --- |
| 1 | On success `syncDbsSchemaAsync` is called with `('tok', 'db-man', 'db')` from localStorage |
| 2 | `setDbs` is called with the resolved map |
| 3 | The form is cleared — `getAllByRole('textbox')[0]` is `''` after the await |
| 4 | `syncDbsSchemaAsync` resolves a map **without** the new db → a warning mentioning `does not show this database yet` is rendered, `setDbs` still called |
| 5 | `syncDbsSchemaAsync` rejects → warning `Committed to GitHub, but the local schema was not refreshed` and **no** `Failed to create database schema on server!` alert |
| 6 | `createDatabaseSchema` rejects → the error alert renders and `syncDbsSchemaAsync` is not called (two-domain pin) |
| 7 | Empty `Name` → `createDatabaseSchema` is **not** called (pre-commit validation) |

`:94-105` (creation failure alert) had to change: it used to click `Create` with an empty `Name`, and
the pre-commit gate now blocks that before `createDatabaseSchema` is called. It fills the form first.

### 4.6 `pages/CreateTable/CreateTableForm.test.tsx`

**Blocked by D7.** The seven cases above assume the page submits something `validateDbsSchema` can
judge; today it does not. Once D7 is answered, mirror the seven with
`createTableSchema(dbName, tableConfig)` and the table-shaped visibility check (`dbsSchema.iam.tables`
lacking the new name). Keep the existing `creates the table schema within the given database` case
(`:44`).

Whatever D7 chooses, the suite needs one extra case that does not exist yet: **a table created from
the form ends up as a table `validateDbsSchema` accepts** — that is the regression guard for the bug
D7 exists to settle.

### 4.7 `pages/Settings/DbConnections.test.tsx`

One new case: `Reload schema` is rendered, and clicking it calls `reloadDbsSchemaAsync` with the three
localStorage values. The existing enable-connection case (`:66`) is unchanged.

## 5. Acceptance

Automatic:

1. `npm run test -w packages/github` green, including the new `octokit` suite.
2. `./rebuild_github.sh` completes (`npx lerna run build --scope @db-man/github` + `npm i` + cache
   wipe).
3. The `react-scripts test` command in §4.1 green: `helpers`, `DbConnections`, `CreateDb`,
   `CreateTableForm`.
4. `tsc --noEmit …` clean, `eslint …` clean on the six source files.

Gated on D7: nothing on the `CreateTableForm` half can be accepted until D7 is answered — item 3 for
that page, and the manual step 9 below, both presuppose a table that the sync will accept.

Manual (the only way to verify D1 end to end — the unit test mocks `fetch`):

5. `npm start`, DevTools → Network → `Preserve log` on.
6. `/create-db` → create a throwaway db → **without touching the page**, the new name appears as a top
   nav tab, and the form is empty.
7. In Network, `GET …/contents/<repoPath>` and `GET …/contents/<repoPath>/<newDb>/dbcfg.json` both show
   a real `Size` (e.g. `2.1 kB`), **not** `(disk cache)`. Repeat for a second db created within 60 s —
   this is the case that fails today.
8. Settings → `Reload schema` still works and still reloads the window after the toast.
9. *(after D7)* `/_management/iam/create` → create a table from the **Form** tab → it appears in the
   left menu without a reload, and `GET …/contents/<repoPath>/iam/dbcfg.json` shows a real `Size`.
   Today this cannot pass: the submitted table has no `columns`, the sync throws `TypeError` from
   `helpers.ts:77`, and nothing is saved (§1).

## 6. Notes for the executor

- **`typeof fetch` may not accept the arrow's parameters.** If `tsc` rejects the assignment in D1, use
  an explicit signature instead of `typeof fetch`:
  `const noStoreFetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => …`.
  Do **not** switch to `request: { cache: 'no-store' }` as the first move — see D1.
- **`packages/github` is a build artifact.** Editing its source without `./rebuild_github.sh` leaves
  the dev server on the old code. If the manual acceptance in §5 still shows `(disk cache)` after a
  rebuild, check `packages/github/dist/octokit.js` for `no-store` before suspecting the browser.
  **Not** `packages/components/node_modules/@db-man/github/…` — that path does not exist; the package
  is hoisted to the root `node_modules/@db-man/github` symlink, which points at `packages/github`, and
  its `main` is `dist/index.js`.
- **The `CreateTableForm` half waits on D7.** Do not "fix" it by passing the table to
  `validateDbsSchema`; that always fails (`helpers.ts:64-68` wants `description` and `tables`).
- **Type errors in test files fail the build.** `packages/github/tsconfig.json` `include` is
  `./src/**/*.ts`, so `octokit.test.ts` is compiled into `dist/`; it must type-check.
- **Do not clear the form before the commit resolves** — a failed commit must keep the user's input.
- **Do not add `await` to the `messageApi.success(...)` call**; it is fire-and-forget by design.
- **There is no `messageOf(err)` helper in this repo** — `utils.ts:108` exports `errMsg(msg, err?)`
  and nothing else for this. Use the inline `err instanceof Error ? err.message : 'Unknown error'`
  (that is the shape `helpers.ts:136-139` already uses).
- **`syncDbsSchemaAsync` writes localStorage before returning.** If a future caller sets React state
  from it, the order must stay: localStorage first, then `setDbs` — the re-render builds
  `CommonPageWrapper`'s client from localStorage.
- **Every request now skips the HTTP cache**, so each one costs a CORS preflight (~250 ms measured).
  One sync = 1 `listDir` + 1 `dbs.json` GET + N `dbcfg.json` GETs. Fine for a user-initiated create;
  do not put this behind a timer.

## 7. Risks, and what is still unverified

| Risk | Status |
| --- | --- |
| **One bad `dbcfg.json` blocks the whole sync.** `loadDbsSchemaAsync` (`:23-52`) rejects on the first 404, so a single malformed db hides the new one — and after D4 this happens on every create, not only on a manual click | Known, pre-existing. Mitigated only by the message naming the db (`:45-47`). Aggregating per-db errors is a separate decision — do not start it here |
| GitHub-side propagation after a PUT | The PUT response already carries the new `commit.sha`, so the commit exists; whether the *directory listing* reflects it within milliseconds is not guaranteed and not documented. The visibility check in D4 is the honest response. If it fires in practice, the message points at Settings, not at a retry loop |
| `no-store` removes the preflight optimisation | Measured: an uncached Contents GET is ~424 ms, a `(disk cache)` hit is 1 ms. Accepted for user-triggered operations |
| `DbTablePage`'s cached `GithubDbV2` | Not reachable from this flow; recorded in `AGENTS.md` (§3.7) |
| `ETag` semantics unknown | The whole `cache: 'no-cache'` option is closed off by this. If someone later wants conditional requests, they must first establish what the `ETag` is |
| Browser cache behaviour is verified for one browser, one profile | Measured in the owner's Chrome on 2026-11-18. `no-store` is spec'd behaviour in every engine, so the fix does not depend on repeating that measurement |
| **A table created from the Form tab is invalid on arrival** | Not a cache problem and not a state problem: the payload has no `columns` (§1, D7). D1–D5 cannot fix it, so the table half of the goal is unreachable until D7 is answered |
| `422` on re-creating an existing path | Taken from the repo's own contract (`GithubV2.ts:377` says so, `createFile` refuses a `sha` at `:393-397`) and from GitHub's documented behaviour — **not** measured against `api.github.com` this session |
| The 424 ms / 1 ms pair is a single observation | One uncached GET and one cache hit, from one capture. The direction is solid (preflight vs no preflight); the exact numbers are not a benchmark |

## 8. Revision log

Revision 2, 2026-11-18, after an evidence audit of revision 1. Six corrections, one new blocking
question:

| # | Revision 1 said | Reality |
| --- | --- | --- |
| 1 | Baseline was a dirty tree at `ff4a637` | Clean at `c7247de`; the other plan's work is committed |
| 2 | D4 rule 1: "today a throw from the reload lands in the commit's `catch`" | False. The reload was a separate button handler and never throws. The rule stands; the premise was invented |
| 3 | D4: both pages validate the same way | `CreateTableForm` cannot call `validateDbsSchema` at all — its payload is not a database. Now D7, which also uncovered that the payload is missing a required field |
| 4 | D4 rule 4: a second click "would 422" | True for `createFile`, false for `createTableSchema` — that one appends a duplicate |
| 5 | §6: look for `dist/octokit.js` under `packages/components/node_modules` | No such path; the package is hoisted, the real file is `packages/github/dist/octokit.js` |
| 6 | `GithubV2.ts:178`, `dist-web:30`, `CreateTableForm.test:45`, "11 components read `dbs`", "6 places read the snapshot", "both existing lines" of the reload | `:177`, `:29-30`, `:44`, 11 callers / 6 readers, 7 calls across 5 modules, three messages (one of which would have been dropped) |

**Also made explicit in revision 2** (not a correction — revision 1 was silent about it): D3 changes
*when* `LS_KEY_GITHUB_REPO_PATH` is written. Today it lands at `helpers.ts:149`, before the schema is
read; after D3 nothing is written unless the whole read validates. All three user-facing messages of
`reloadDbsSchemaAsync` are now listed, so the `Start loading…` toast cannot vanish unnoticed.

**Still unverified, stated rather than implied:** no line of the proposed code has been compiled,
type-checked or run; `typeof fetch` may reject the arrow in D1 (§6); the manual acceptance in §5 has
never been executed; GitHub-side propagation after a PUT has no official guarantee (§7); whether a
zero-column table renders sanely is unchecked (§D7 option B).

**What was verified rather than asserted**, for contrast: every line number in §1 and §3, the eight
`packages/github` suites, `jest.mock('./octokit')` at `Github.test.ts:4` / `GithubV2.test.ts:4`,
`tsconfig` `include`, CRA's `resetMocks: true`, `rebuild_github.sh`'s three steps, and the octokit
injection path (`core/dist-node:79` → `request/dist-web:27,29-30` → `RequestRequestOptions.fetch`).

## 9. Implementation record (2026-11-19, committed in `261b7ba`)

Approved by the owner ("开始"). Landed as **`261b7ba`** (26 files: the code, `AGENTS.md`'s two Gotchas
and this plan in one commit).

> **2026-11-19 corrected:** this record said "staged but not committed" until that afternoon, because
> the plan was swept into the code commit — the back-fill had no commit of its own to ride, so the
> `- Status:` line kept describing a state that had already ended. `AGENTS.md` now forbids putting a
> plan in a code commit for exactly this reason.

### Landed

| Stage | Files |
| --- | --- |
| 1 (D1) | `packages/github/src/octokit.ts` (`noStoreFetch` + injected `request.fetch`), new `src/octokit.test.ts` (2 cases: cache forced, caller cannot override). `npm run build -w packages/github` then `./rebuild_github.sh` — `packages/github/dist/octokit.js` and `es6/octokit.js` both carry `no-store` |
| 2 (D3) | `pages/Settings/helpers.ts`: `validateDbsSchema` (pure, exported, typo fixed, two `return`s added), `InvalidDbsSchemaError`, `syncDbsSchemaAsync` (writes all three keys only after validation), `reloadDbsSchemaAsync` reduced to a wrapper keeping all three messages |
| 3 (D2) | `contexts/AppContext.ts` (`setDbs`), `layout/App.tsx` (lazy `useState`, `setDbs` in the provider value) |
| 4 (D4, `CreateDb` only) | `pages/CreateDb/index.tsx`: pre-commit `validateDbsSchema`, two `try` domains, `setDbs`, visibility check, form cleared on both sync outcomes |
| 5 (D5, `CreateDb` only) | `CreateDb`'s `Reload DBs Schema` button, its handler and `Typography`/`Text` imports removed; `DbConnections.tsx` gained `Reload schema` at the head of the Export/Import/Reset row; `AGENTS.md` gained two Gotchas (`GithubDbV2` caches the schema; `no-store` is load-bearing) |

**Untouched, by design:** `pages/CreateTable/CreateTableForm.tsx` and its test — that page still has its
old button and its old (silent) failure, because D7 is open. Nothing regresses there; nothing improves
either.

### Verified

| Check | Result |
| --- | --- |
| `npm run test -w packages/github` | 9 suites / 190 tests green (was 8 / 188) |
| `npm run build -w packages/github` + `./rebuild_github.sh` | exit 0; `no-store` present in `dist/` and `es6/` |
| `CI=true npx react-scripts test --watchAll=false --testPathPattern='(pages/Settings/(helpers\|DbConnections)\|pages/CreateDb\|pages/CreateTable)'` | 4 suites / 53 tests green |
| `npx tsc --noEmit …` in `packages/components` | clean |
| `npx eslint` on the eight changed `components` files | clean except one **pre-existing** `testing-library/no-node-access` at `DbConnections.test.tsx` (`document.querySelector('input[type="file"]')`, untouched by this change) |

`packages/github` has no eslint config (ESLint 9 wants `eslint.config.js`; the repo carries
`.eslintrc`-era config only through `react-scripts`), so that package cannot be linted standalone —
pre-existing, not introduced here.

### Deviations from the written plan

1. **`constants` stays imported in `CreateDb`** — §D5 said to drop it, but the submit handler reads the
   three localStorage keys. §D5 corrected above.
2. **15 test files needed `setDbs`**, not the two §4.2 anticipated: every `AppContext.Provider` value
   in the tests is a typed literal, so adding a required field broke them all. `PageLayout`,
   `AppRoutes`, `LeftSideMenu`, `PageHeaderContent`, `Database`, `ListPage`, `Query`, `ViewPage`,
   `FieldWrapperForDetailPage`, `EditorBody`, `GetPageBody`, `StringFormField`, `RefTableLinks`,
   `CreatePage`, `UpdatePage`.
3. **`shows an error alert when creation fails` had to fill the form first** — the pre-commit gate now
   stops an empty `Name` before `createDatabaseSchema` runs. §4.5 corrected above.
4. **`validateDbsSchema` also reports a null db entry** (`Missing database config, dbName:…`). Third
   hole of the same family as the two documented ones; it is now the single judgment point for
   untrusted input, so it must not throw on `null` either.
5. **No `messageOf` helper** was added; the inline `err instanceof Error ? … : 'Unknown error'` is used,
   matching `helpers.ts:136-139` (§6).

### Worktree note

Another session was implementing in this tree while these stages landed: it committed `25f1b01` and
`8d38d52` mid-run, which swept my `setDbs` line in `layout/PageLayout.test.tsx` into its own commit and
overwrote the same line in `LeftSideMenu.test.tsx` / `AppRoutes.test.tsx`, from where it had to be
re-applied. Anyone re-reading `git log` for this change should expect those two files to show up under
someone else's commit message.

### Still open

- **D7** — blocks the `CreateTableForm` half. Until it is answered that page keeps a manual reload it
  no longer has a reason to own.
- **§5 manual acceptance, steps 5-9** — never executed. In particular nothing has yet confirmed in a
  browser that `GET …/contents/<repoPath>` stops showing `(disk cache)`; the unit test only proves the
  option is passed to `fetch`.

