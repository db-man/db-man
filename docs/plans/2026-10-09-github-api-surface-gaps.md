# Plan: closing the gaps in `packages/github`'s public API surface

- Date: 2026-10-09
- Scope: `packages/github` (`@db-man/github`), plus a few call sites in `packages/components`
- Status: **Stage 1.1 and 1.2 are done and merged** (1.1 = PR #1 / merge commit `006919f`; 1.2 = PR #2 /  
  merge commit `a1f71bb`, CI green). **The Stage 2.1 row-level API is implemented on the V2 side** (2026-10-11, shape in §2.1.1;
  the portal migration to V2 is still not done, so those 5 `isSplitTable()` sites remain). **The V2 side of Stage 1.4 is done** (2026-10-17:
  `GithubV2`'s `createFile` / `saveFile` / `deleteFile` were changed so `message` is required and the three defaults were deleted; the V1 side is untouched,
  so the "Option 1" this section recommends now applies to V1 only). Stage 1.3, the remaining Stage 2 sub-items and Stage 3 are **not started**
- Line-number baseline: the workspace state at 2026-10-09 23:00 (`packages/github`'s `tsconfig.include` is  
  `./src/**/*.ts`; test files sit next to the source, so an edit shifts line numbers — re-check with `grep -nE` before quoting one)
- Prerequisite: `docs/plans/2026-10-09-primary-key-val-type.md` (narrowing the primary key type to `PrimaryKeyVal`)  
  is **done and pushed** (commit `72d2ee3`, CI green). This plan picks up the gap it left and does not repeat its content
- Adjacent but **not part of this plan**: `docs/plans/2026-10-07-github-ut-coverage.md` (write-path unit tests + mock shapes).  
  Per the Boundaries in `AGENTS.md`, someone else's plan is read-only — never edit or merge it. This plan only cites it

---

## 0. Goal

In one line: **turn `@db-man/github` from a "file-level reader/writer" into an API a consumer can genuinely use as a database.**

The bar for "enough" (the one this plan adopts): when a consumer wants to operate on db data, it **must not implement database semantics itself**  
(row identity, read-modify-write, conflict handling, cataloguing) — calling the library must be enough. Against that bar, the gaps cluster in  
Stage 1 / Stage 2; Stage 3 is optional extension and consistency.

---

## 1. Root cause

### 1.1 Current state of the public API surface

`packages/github/src/index.ts` exports 8 items: `types`, `contants`, `Github`, `GithubDb`, `GithubV2`,  
`GithubDbV2`, `utils`, `insightsUtils`. (This section was written on 2026-10-09, when there were only 6; the two V2 classes came in with commit  
`ee0e476` on 2026-10-10, and `src/index.test.ts` now pins the exports — see the revision in §2.1.)  
The actual data-operation surface:

| Class      | Methods                                                                                                                                                                                                                                  | Nature                                                  |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `Github`   | `getGitHubUrl`, `getBlob`, `getBlobContentAndSha`, `getContentByPath`, `getContentByPathV2`, `getFileContentAndSha`, `getPlainTextByPath`, `updateFile`, `deleteFile`, `getDbsCfg`                                                         | single-repo **file-level** read/write (octokit wrapper) |
| `GithubDb` | 10 pure path/URL builders + 14 data operations                                                                                                                                                                                            | **database semantics layer**, but see §1.2              |

Of `GithubDb`'s 23 methods, 10 only assemble path strings (`get*Path` / `get*Url`), so the real  
"data operations" number 14: `getTableSchema`, `isLargeTable`, `getTableRows`, `getTableInsights`,  
`getRecordFileContentAndSha`, `getDbViewScriptFileContentAndSha`, `updateTableFile`,  
`updateRecordFile`, `deleteRecordFile`, `getDbTablesSchemaAsync`, `getDbTablesSchemaV2Async`,  
`createDatabaseSchema`, `updateDatabaseSchema`, `createTableSchema`.

### 1.2 The four gaps (each with evidence from the code)

| #  | Gap                                                                                                                                               | Evidence (file:line)                                                                                                                                                                                                                                                      |
| -- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1 | **normal mode has no row-level API**. Writing one row = read the whole table → the frontend edits the array → overwrite the whole table with the sha; **deleting one row is simply impossible in normal mode** | `components/.../CreatePage.tsx:110-131`, `components/.../UpdatePage/index.tsx:109-120` (read-modify-write hand-written once in each); `UpdatePage/index.tsx:56-62` (row deletion supported for split-table only)                                                            |
| G2 | **No directory/catalogue API**. "Which dbs / which tables exist" is assembled by the portal listing directories itself and reading `dbcfg.json` one by one | `components/src/pages/Settings/helpers.ts:8-55` (`loadDbsSchemaAsync`); `components/.../PageHeaderContent.tsx:12` carries the same TODO                                                                                                                                     |
| G3 | **Writes leave no trace**. commit message / committer / author are all the hard-coded `db-man-bot`                                                 | `Github.ts:20-28` (the constants), `GithubDb.ts:324,341,356,366,381,423` (the fixed message on every write path). And `getTableInsights` derives its whole value from the git log (`InsightsPage.tsx:17`)                                                                  |
| G4 | **Three error contracts coexist**; a 409 cannot be handled programmatically                                                                        | `Github.ts:119-155` (throws an Error with `.cause`) vs `Github.ts:162-206` (returns an `[err, data]` tuple) vs `Github.ts:213-245` (throws a bare Error); the 409s at `Github.ts:336,378` only `throw new Error('DBMERR_*_409_CONFLICT')` — **no `.cause`, no status**      |

### 1.3 Consumer distribution (this sets the risk level of a signature change)

Measured with `-E` (`grep -nE`; do not use `\|` alternation — it false-negatives under BSD grep, hit once on this plan's first day):

| Method                                                      | Cross-package consumers                                                                                     | Verdict                                                   |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `getContentByPath`                                          | `components/src/pages/Settings/helpers.ts:11`                                                                | **has external consumers**; changing behaviour needs care |
| `getFileContentAndSha`                                      | `components/src/pages/Settings/helpers.ts:28`                                                                | has external consumers                                    |
| `getDbsCfg`                                                 | `components/src/pages/Settings/helpers.ts:134` (uses a `Github` instance directly, not through `GithubDb`)   | has external consumers                                    |
| `getContentByPathV2`                                        | none. Only the definition + its own tests                                                                    | **dead code** (see §5)                                    |
| `getPlainTextByPath`, `getBlobContentAndSha`                | none (inside `GithubDb` + in-package tests only)                                                             | internal methods, free to change                          |
| `updateFile`, `deleteFile`                                  | inside `GithubDb` only                                                                                       | internal methods                                          |
| `isLargeTable`, `getTableSchema`                            | none (in-package + tests only)                                                                               | internal methods                                          |
| `getTableRows`                                              | 19 call sites (the List/Create/Update/Get/Query/View/Schema pages)                                            | **hottest path**; any signature change is broad breakage  |
| `updateTableFile` / `updateRecordFile` / `deleteRecordFile` | 13 / 9 / 6 call sites                                                                                        | hot path                                                  |

Aside: `components/src/contexts/commonPage.ts:13,51,60` holds a whole **commented-out** hand-written copy of `GithubDbType`  
— legacy, and evidence that a consumer once duplicated the library's types.

---

## 2. Three things to settle before starting

### 2.1 The shape of the row-level API

> **2026-10-11 revised: the conclusions of this section are superseded.** In the table below, "**adopt option C (the caller dispatches, the library only fills the normal side)**"  
> in the "Verdict" column is **void**; the revision is **dispatch on a constructor-injected `dbModes`, inside the library**, landing in `GithubDbV2` — i.e. the V2 version of former option A.  
> The `insertRow` / `updateRow` / `deleteRow` signatures in §3 Stage 2.1 are equally void (a pointer was added in that section).  
> The table below is kept for the record.

#### 2.1.1 Design after the revision (2026-10-11)

**Why "dispatch inside the library" works this time** — all three original reasons for rejecting A fail one by one under V2:

| Original rejection reason (see the "Problem" column below) | Why it fails under V2 |
| --- | --- |
| ① `GithubDb`'s constructor has no `dbModes`; a new input would be needed | `GithubDbV2` was designed from zero, and **the published npm package contains no V2 file at all** (`0.1.79` was published on 2026-08-11; every V2 commit is dated 2026-10-10) → adding a required constructor parameter to V2 has zero impact on any published consumer |
| ② A missing mode must either error or derive a default | Adopt "**required + throw on an illegal value**", no derived default — exactly this repo's "missing input means an error" line |
| ③ Conflicts with "a single decision point" | The opposite: the dispatch point collapses from **5 sites** in `components` (`CreatePage.tsx:37`, `UpdatePage/index.tsx:71`, `GetPageBody/index.tsx:89`, `StringFormField.tsx:56`, `FieldWrapperForCreateUpdatePage.tsx:54`) to **1 site, the constructor** |

**Construction**

```ts
new GithubDbV2({
  personalAccessToken, owner, repoName, repoPath, dbsSchema,
  dbModes, // 'normal' | 'split-table', required; an illegal value throws
});
```

`dbModes` shares its source with the existing `dbsSchema` (`dbs.json` → localStorage `dbm_github_repo_modes`) and is passed in by the caller.
**No** convenience method to "read the mode from `dbs.json` automatically" — that is precisely the rejected "derive a default from missing input".

**Public row-level API (added this round)**

| Method | Signature | Behaviour |
| --- | --- | --- |
| `getRow` | `(dbName, tableName, primaryKeyVal) → Promise<{ row, rev } \| null>` | a missing row returns `null` (the 404 of that read is mapped away), **not an exception** |
| `insertRow` | `(dbName, tableName, row) → Promise<WriteResult>` | the primary key value comes from `row` (which column is the key comes from the schema, looked up by the library) |
| `updateRow` | `(dbName, tableName, primaryKeyVal, row, rev) → Promise<WriteResult>` | pass the **whole row** (not a patch); `rev` is required |
| `deleteRow` | `(dbName, tableName, primaryKeyVal, rev) → Promise<WriteResult>` | `rev` is required; **normal mode can finally delete a row** |

Three rules:

1. **`rev` can only come from `getRow`.** It is an opaque handle (it carries mode + sha internally and never exposes a literal sha).
   `getTableRows` reads `<table>.data.json`; under split, that sha belongs to **another file**, and using it to write a record file is a guaranteed
   409 → so a whole-table read **produces no `rev`**. The rule in one line: **the `rev` of a write must come from a read of the same row.**
2. **The library looks up the primary key column in `dbsSchema`** (`primary: true`). No db / table / key column found → **throw**;
   **no copying** `components/src/dbs.ts:47-52`'s "return an empty string when not found".
3. **`updateRow` / `deleteRow` cannot reach "row does not exist" through their signatures**: `rev` is required, and `rev` can only be produced by a successful
   `getRow` → the illegal state is unrepresentable, which is more thorough than arguing inside the library about "throw or return null".

**Write return value**: keep `commit` (the UI renders "view commit" from `commit.html_url`), and bring back the path actually taken this time
(`mode` and `action`), so "normal meant a whole-table overwrite this time" is visible to the caller — **do not hide the cost behind a name**.

**Internalisation (done along the way this round; these three methods currently have zero consumers)**

| Current name (`GithubDbV2.ts`) | Disposition |
| --- | --- |
| `createRow` / `updateRow` / `deleteRow` (split record-file semantics, `:341/356/448`) | rename to `createRecordFile` / `saveRecordFile` / `deleteRecordFile`, **private** — "which file is finally written" must not leak |
| `getRowFileContentAndSha` (`:279`) | private |
| `updateTableFile` (whole-table overwrite, `:311`) | **keep public** — the capability itself is useful |
| `getTableRows` (`:219`) | keep the name (renaming / re-signing is pure breakage) |

That resolves the name collision: `*Row` is reserved for "row-level operations that dispatch by mode"; the file-level primitives become `*RecordFile` and sink out of the public surface.

**Costs the caller must know (encapsulation cannot change them)**

1. **under normal, every row write = whole-table download + whole-table upload** (`large: true` tables go through the blob API); under split it is one small file,
   an order of magnitude apart. Encapsulation only moves it out of the caller's sight; it does not make it faster.
2. **under split, `<table>.data.json` does not update right after the write** — it waits for the GitHub Action to merge
   (see `packages/components/DOC.md:20` and the "Migrate to split-table mode" section of the same file).
   Reading the whole table immediately after the write returns stale data.
3. **failure shapes differ**: normal hits a whole-table overwrite conflict, split hits a single-record conflict, and the same `catch` must cover both
   — which is why the return value carries `mode` / `action`.
4. **`insertRow`'s duplicate check has different sources in the two modes**: normal scans the in-memory array for the key (zero HTTP) → `DUPLICATE_KEY`;
   split's "record file already exists" comes back from GitHub as a 422 → **pass `ALREADY_EXISTS` through as-is**; do not re-label it `DUPLICATE_KEY`
   (`utils.getRecordFileName` goes through `validFilename` first, which is **many-to-one**, so "file exists" ≠ "key exists";
   re-labelling would state a falsehood).

**Not done this round**

- **portal migration**: the 5 `isSplitTable()` sites in `components` stay untouched; the benefit only lands with a separate migration —
  two separate things, not mixed into one change.
- no change to `getTableRows`; no touching v1 `GithubDb` (the published `0.1.79` has its external consumers, see §1.3).

**Implementation status (2026-10-11)**

- **landed**: `src/errors.ts` (the new error contract, vocabulary in §2.3), the error-code mapping in `GithubV2`,
  `GithubDbV2`'s constructor `dbModes` + the four row-level methods + internalisation of the file-level primitives, and `index.ts` exporting `errors` flat.
- **there is also a duplicate implementation**: `utils.isSamePrimaryKey` was added to `packages/github/src/utils.ts`, while
  `packages/components/src/utils.ts:17` already had one with the same name and semantics (from the §3.1.1 fix). The merge direction should be
  for components to import from the library, but that touches components — not done this round; for now a human keeps the two in step.
- **two rules settled this round** (not covered in discussion, decided during implementation): ① if `updateRow` finds **the primary key changed**, it throws and refuses
  — the two modes already disagree on "change the key" (split leaves the old record file behind, normal renames in place); that is
  delete + insert and must be done explicitly; ② `GithubV2` maps a 422 to `ALREADY_EXISTS` only on **a create with no sha**;
  a 422 with a sha is passed through as-is.

**Downstream sections left to amend**

- **§3 Stage 2.1**: the row-level signatures (see the banner in that section).

#### 2.1.2 Original comparison (for the record; the "Verdict" column below is void)

|     | Option A: dispatch by mode inside the library                                                                                                  | Option B: the caller dispatches, two naming sets                          | Option C: fill only the normal mode (recommended)                                                                |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Approach | add `dbModes` to `GithubDb`'s constructor args; the row-level API decides internally between the table file and the record file                 | expose two sets, `insertRowToTable` / `insertRecordFile`; the caller chooses | add only `insertRow` / `updateRow` / `deleteRow`, **operating on `<table>.data.json` only**                      |
| Decision point | implicit, inside the library                                                                                                            | the caller (which already has `appModes`)                                 | the caller (which already has `appModes`); the library adds no decision                                          |
| Problem | ① `GithubDb`'s constructor has no `dbModes`; a new input would be needed; ② a missing mode must either error or derive a default — and "derive a default" is exactly the explicitly rejected fallback anti-pattern; ③ conflicts with "a single decision point" | redundant naming, but explicit                                             | split-table's row-level operations **already exist** (`updateRecordFile` / `deleteRecordFile`); only the normal mode is missing |
| Verdict | not adopted                                                                                                                              | fallback option                                                           | **adopted**                                                                                                      |

**Why C was recommended**: the split-table side has no API gap; the normal side does. C adds no decision point, introduces no fallback,  
and is purely additive, zero breakage. A is listed to keep a record of "why the mode decision was not put inside the library".

### 2.2 Adding vs changing a signature (release risk)

`@db-man/github` is a public package, already published to npm (`0.1.79`). Therefore:

- **purely additive first** (Stage 2's `insertRow` / `updateRow` / `deleteRow` / catalogue API) → a minor, zero breakage
- **changing an existing signature** requires evaluating the consumers in §1.3 one by one; **do not touch the signature** of hot paths like
  `getTableRows` / `update*File` — when a new capability is needed, **add an optional parameter** or **add a parallel method**
- `getContentByPathV2` has no consumers → it can be handled most freely (see §5; delete rather than rework is recommended)

### 2.3 How the error types are built (revised 2026-10-11, landed)

> **The vocabulary in this section's original draft (`DbmError` / `DbmErrorType` / `FILE_NOT_FOUND | NO_PERMISSION | FILE_TOO_LARGE | …`)
> is void.** After the 2026-10-10 discussion it was replaced with the `GithubError` set (vocabulary below), which landed on 2026-10-11 in
> `packages/github/src/errors.ts`. The draft's "do not use a class" conclusion stays, but **the reasoning was replaced — the original reasoning was wrong**.

**Verdict: a factory function + attached fields + an exported guard function; no `class GithubError extends Error`.**

The draft's reasoning was "`@babel/preset-env` downgrades the class to ES5, breaking the prototype chain, so `instanceof` fails".
**Measured, that does not hold**: `packages/github/babel.config.js` is `@babel/preset-env { targets: { node: 'current' } }`,
no downgrade. The real reason is that this package **ships two copies of itself** (`dist/` and `es6/`), and npm dedupe guarantees nothing — the same logical error may load
a different copy on the throw side and on the catch side, so `instanceof` false-negatives. The `type` field travels with the value and stays valid across copies;
`isGithubError()` is the only supported test.

**Vocabulary**: the single source of truth is the `GITHUB_ERROR_TYPES` constant array in `src/errors.ts`; the union type is derived from it (no drift between two places).

| type | Source | Meaning |
| --- | --- | --- |
| `UNAUTHORIZED` | 401 | token missing or expired |
| `FORBIDDEN` | 403 | has a token but no permission; also used for "file too large, the contents API cannot fetch it" — **not split out**; this library knows the file size declaratively from `dbSchema.large` (see `isLargeTable`) |
| `NOT_FOUND` | 404 | the path does not exist |
| `ALREADY_EXISTS` | 422, **only on a create with no sha** | the file is already there; a 422 with a sha is a different complaint and is passed through as-is |
| `CONFLICT` | 409 | the sha carried by the write is stale. The message **is still the literal `DBMERR_UPDATE_FILE_409_CONFLICT` / `DBMERR_DELETE_FILE_409_CONFLICT`**, so old-style `includes` matching keeps working |
| `RATE_LIMITED` | 429 | reserved in the vocabulary; no mapping point today |
| `REMOTE_FAILURE` | 5xx / transport | reserved in the vocabulary; no mapping point today (the current behaviour is to rethrow the upstream error as-is) |
| `UNKNOWN` | other | the default branch of `getRawContentByPath` |
| `ROW_NOT_FOUND` | created by the library | db layer: the table has no such row |
| `DUPLICATE_KEY` | created by the library | db layer: the key is already in the table (found by scanning the in-memory array in normal mode, zero HTTP). **Not the same thing** as `ALREADY_EXISTS`: record file names go through `validFilename`, which is many-to-one, so "file exists" ≠ "key exists" |

**Three boundaries**:

1. **Only "errors that came back from the remote" carry `type`**. Caller misuse (a missing constructor argument, passing `createFile` a sha) is still a bare `Error`.
2. **`message` is not displaced by `type`**: `type` is for the program to branch on, `message` is for a human to read and search.
3. **errors are not translated across layers**: the db layer creates only its own two types, `ROW_NOT_FOUND` / `DUPLICATE_KEY`, and passes everything else through as-is
   — the split side, on "record file already exists", passes `ALREADY_EXISTS` through and does **not re-label** it `DUPLICATE_KEY`.

**Export surface**: `index.ts` exports **flat** with `export * from './errors'` (no namespace, unlike `utils`),
because a consumer needs to write `err.type === 'CONFLICT'`. `src/index.test.ts` pins the three names `GITHUB_ERROR_TYPES` /
`createGithubError` / `isGithubError`.

**One small piece not done**: the draft's `url` field did not land — the links `GithubV2.getGitHubUrl` produces are still **unopenable**
(missing `/blob/<ref>/`, see §3 Stage 3.2), and attaching a known-broken URL is worse than attaching none.

---

## 3. Staged execution

The three Stages are strictly ordered: Stage 1 is the correctness prerequisite; Stage 2's row-level API depends on Stage 1's error contract.

### Stage 1 (P0) — correctness fixes, do first

#### 1.1 Fix numeric primary key lookup (confirmed bug)

`TODO.md:15-21` once recorded it (the entry was deleted from `TODO.md` once fixed). normal mode finds a row by primary key with `===`,
which never holds when the key column is declared `NUMBER` (`row.userId` is the number `1`, the URL query is the string `'1'`).

**The scope must be counted with a repo-wide grep; do not trust the entries TODO already has.** Use one grep covering `===` / `!==`
(note: writing only `===` misses `!==` — `!==` has no run of three equals signs):

```sh
grep -rnE "\[primaryKey\][[:space:]]*(===|!==|==|!=)" packages/*/src --include='*.ts' --include='*.tsx'
```

There are actually **5 sites** (TODO recorded only #1 and #4):

| # | Location | Role | Consequence of missing it |
|---|---|---|---|
| 1 | `components/src/components/EditorBody/helpers.ts:18` `validatePrimaryKey` | primary key duplicate check on create | **worst**: duplicates go undetected → a duplicate key can be inserted → data corrupted |
| 2 | `components/src/pages/DbTablePage/UpdatePage/helpers.ts:12` `getNewRows` | computes "the whole table after the edit" | the row is not replaced; the UI reports success while the edit is silently dropped |
| 3 | `components/src/components/GetPageBody/index.tsx:23` | the detail page finds the row by key | reports `item not found in db` |
| 4 | `components/src/pages/DbTablePage/UpdatePage/index.tsx:80` | the update page fetches the row by key | blank form, Save not rendered |
| 5 | `components/src/ddRender/ddRenderFnMapping.tsx:85` `getTableRecordByKey` | template helper | the template finds no record and renders empty |

Equality comparisons that are not about primary key semantics **stay untouched**: `ListPage/index.tsx:263` is a null check; `EditableTable/index.tsx:95,105,128`  
compare the row editor's internal `rowKey` (same source on both sides).

Fixture evidence (not an assumption): in `packages/cli/__test_dbs_dir__/iam/dbcfg.json`, `users.userId` is  
`NUMBER` + `primary: true`, and in `packages/cli/__test_dbs_dir__/iam/users.data.json` it is a JSON number;  
`packages/github/src/Github.tt.ts:19` uses `date.valueOf()`.

The fix: extract **one** comparison function (in `components/src/utils.ts`, `isSamePrimaryKey(a, b)`, internally  
`String(a) === String(b)`) and have all 5 sites call it. **Do not write it out again in several places** — that is how you get several standards again.  
Mind `null` / `undefined`: `String(null)` is `'null'`, so empty values must be excluded first, otherwise `undefined`  
and `null` compare as equal; and "the row has no primary key" should not be taken as the row this URL asked for.

**Status: done and merged** (PR #1, merge commit `006919f`; the branch `fix/primary-key-string-number-lookup`
has been deleted). All 5 sites + their unit tests are in it. Measured acceptance: `npm run test:coverage -w packages/components`
43 suites / 338 tests all green, statements 1405/1767 (≈79.5%, all four thresholds 73/74/66/63 passed);
the PR's `test` and `cypress-run (1)(2)` all green.

Worth one line from the deleted merge branch: nothing (the change is entirely in `packages/components`, `packages/github` untouched,
so no `./rebuild_github.sh` is needed and the published `@db-man/github` is unaffected).

#### 1.2 Unify the "primary key → file name" rule

`TODO.md:22-26` records it. Two rules exist today, and the same row is computed to two different paths:

- `packages/github/src/utils.ts:39-44`: `validFilename(String(pk))`
- `packages/cli/bin/processTables.mjs:49-53`: `NUMBER` columns use `row[primaryKey] + ''` (**unsanitised**),  
  everything else uses `utils.validFilename(...)`

The fork only shows when a numeric string contains characters that need escaping (e.g. `1e21` → `'1e+21'` vs `'1e_21'`).  
The single source of truth should be `utils.getRecordFileName` in `@db-man/github`, and `processTables.mjs` should call it  
(that file already does `import { utils } from '@db-man/github'`, so no new dependency).

**Note a separate problem**: the sort at `processTables.mjs:123-125` also uses `'' + a[primaryKey]`, but that is a **sort key**,  
not a file name — different semantics, **do not change it in passing**.

**Status: implemented and merged** (PR #2, merge commit `a1f71bb`). The three-line branch in `processTables.mjs`  
(`NUMBER` via `row[primaryKey] + ''`, the rest via `utils.validFilename`) became one line,  
`utils.getRecordFileName(row[primaryKey])`, collapsing the two rules into one; the `primaryColumn` variable went with it  
(`getPrimaryKey(table)` already performs that lookup). The sort key is untouched, as required.

Added `packages/cli/bin/processTables.test.mjs`: split one table into a temp directory, then assert each produced file name  
equals `utils.getRecordFileName(pk)`. **Before the change the `1e21` case was red** (it wrote `1e+21.json`,  
expected `1e_21.json`), while `1 / -1 / 1744820403529 / 1.5` and the STRING key were green in the same case — that combination of  
red and green pins both "the fork happens only in scientific notation" and "this is the one site being fixed".

#### 1.3 Consolidating the error contract

> **2026-10-11: the contract has landed; read the signatures below through the revised vocabulary of §2.3.** The factory is
> `createGithubError` (not `createDbmError`); vocabulary in §2.3. This section targets **v1 `Github`**,
> which is not started; what landed is the **V2 `GithubV2`** side only (see §2.1.1, "landed").

See the type design in §2.3. The consolidation to do (**consolidate only, no semantic change**):

| Location                                   | Today                                                       | Change to                                                                                                                                                          |
| ------------------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Github.ts:119-155` `getContentByPath`     | throws `Error` + `.cause`, message split 401/403/404/default | keep the message wording unchanged (a caller depends on `err.cause.status === 404`, see `Settings/helpers.ts:35-50`), and additionally use `createGithubError` to add `type` / `status` / `url` |
| `Github.ts:213-245` `getFileContentAndSha` | throws a bare `Error`                                        | same as above                                                                                                                                                      |
| `Github.ts:336` `updateFile` 409           | `throw new Error(DBMERR_UPDATE_FILE_409_CONFLICT)`           | `createGithubError('CONFLICT', DBMERR_UPDATE_FILE_409_CONFLICT, { status: 409, cause: error })`. **`message` must still be that constant string** (`Github.tt.ts:43` asserts `error.message` equals it) |
| `Github.ts:378` `deleteFile` 409           | same as above                                                | same as above                                                                                                                                                      |
| `Github.ts:162-206` `getContentByPathV2`   | returns an `[err, data]` tuple, no consumers                  | **do not rework — delete**, see §5                                                                                                                                 |

**Risk**: the assertions at `Github.tt.ts:39-44` and `52-56` sit inside `.catch()`. If the 409 no longer happens, the assertion never  
runs → **false green**. After changing the 409 you must confirm that tt case still asserts for real (or handle it per §3 of the  
`2026-10-07` plan, Stage 5). It is not in `npm test` (`*.tt.ts` does not match jest's default testRegex); it only runs by hand:  
`DBM_GH_TOKEN=... npm run tt -w packages/github`.

#### 1.4 Align the requiredness of `message`

`TODO.md:9-14` records it. `types.ts:160-165` makes `UpdateFileType.message` optional, while `types.ts:167-171` makes  
`DeleteFileType.message` **required**, so the default `message = 'Delete file'` at `Github.ts:349`  
is unreachable for any type-checked caller (only a test casting with `as unknown as DeleteFileType` reaches it).

One of two (the executor decides, but the commit message must state the trade-off):

- Option 1: make `DeleteFileType.message` optional → aligned with `UpdateFileType`, and the default becomes genuinely reachable
- Option 2: make `UpdateFileType.message` required → both required, and the default at `Github.ts:292` becomes unreachable

**Option 1 recommended**: after Stage 2.2 is added, message becomes something "the caller supplies explicitly", and keeping it optional underneath is more flexible.

### Stage 2 (P1) — core capability

#### 2.1 Row-level API for normal mode (the core value of this plan)

> **2026-10-11: the signatures in this section are superseded by the §2.1 revision.** After it: the landing point is `GithubDbV2` (not `GithubDb`), and the constructor-injected
> `dbModes` dispatches **inside the library** (not in the caller), with `updateRow` / `deleteRow` taking a `rev`.
> Also: every `createDbmError` in the body below reads as `createGithubError` per §2.3 (vocabulary in §2.3).
> The passage below is kept for the record.

Per option C in §2.1, **add** three methods to `GithubDb`, purely additively, operating on `<table>.data.json` only:

```ts
async insertRow(dbName: string, tableName: string, row: Record<string, any>, message: string): Promise<{ commit: { html_url: string } }>
async updateRow(dbName: string, tableName: string, primaryKey: string, row: Record<string, any>, message: string): Promise<{ commit: { html_url: string } }>
async deleteRow(dbName: string, tableName: string, primaryKey: string, primaryKeyVal: PrimaryKeyVal, message: string): Promise<{ commit: { html_url: string } }>
```

Internally they all share one mechanical flow: `getTableRows(db, table)` returns `{content, sha}` → edit the array in memory →  
`updateTableFile(db, table, newContent, sha)`. **The library performs only the mechanical read-modify-write; it does no business validation.**

**The semantics must be explicit (these are API definitions, not the library covering for the caller)**:

| Case                                           | Behaviour                                                                                   |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `updateRow` / `deleteRow` cannot find the key  | throw `createDbmError('ROW_NOT_FOUND', ...)`. **Never silently turn into an insert**        |
| `insertRow`'s key already exists               | throw `createDbmError('DUPLICATE_KEY', ...)`. **Never silently overwrite**                  |
| `deleteRow` deletes the last row               | write back the empty array `[]`; do not delete the file                                     |
| write conflict (409)                           | throw `createDbmError('CONFLICT', ...)`. **No automatic retry** — a retry reads someone else's change and then overwrites it, which is implicit behaviour; leave it to the caller (consistent with the explicitness principle in §2.2) |

**`message` is required**: the `Github.updateFile` layer stays optional (compatibility), but the new row-level API **forces the caller to pass  
message**, putting the "leave a trace or not" decision explicitly with the caller, consistent with "a single decision point + no implicit defaults".

**Relation to the UI's existing validation (important)**: `validatePrimaryKey` in  
`components/src/components/EditorBody/helpers.ts` currently pre-checks for a duplicate key before submit. Once the library introduces `DUPLICATE_KEY`, **there are two decision points**.  
The principle: **the library is the only decision point** (only it knows the real table contents at the moment of writing); the UI pre-check degrades to an optional UX nicety  
(an early hint, no longer responsible for correctness). This plan **does not require** deleting the UI pre-check in the same Stage, but a line  
must be recorded in `AGENTS.md`, so the two sides do not drift apart over time.


**Consumer convergence (may be batched)**: `CreatePage.tsx:110-131` and `UpdatePage/index.tsx:109-120` switch to the new API.  
Two commits suggested: first add the API + unit tests (zero breakage), then change the consumer (same behaviour, duplicate implementation removed).  
**normal mode's delete capability** is filled in at the same time: the `UpdatePage/index.tsx:56-62` call site's  
`messageApi.info('Only supported in split-table mode!')` can become a real `deleteRow` call.

#### 2.2 Traceable writes (commit message / identity)

- the input object of `Github.updateFile` / `Github.deleteFile` gains optional `author` / `committer`;  
  `message` is already an input; when not passed, the existing defaults at `Github.ts:20-28` apply. **Backward-compatible addition; the defaults equal the status quo**
- `GithubDb.updateTableFile` / `updateRecordFile` / `deleteRecordFile` / the three `*Schema` methods  
  each gain an optional `message` parameter, passed through
- Stage 2.1's row-level API passes the required `message` through
- **no change** to unattended read paths like `GetPageBody` / `UpdatePage`

Why, for the record: the entire value of `getTableInsights` (`InsightsPage.tsx:17`) comes from the git log,  
but today every write is the fixed `[db-man] Update table file (iam/users)` — **the reading and the writing contradict each other**.

#### 2.3 Directory / catalogue API

Move the logic of `components/src/pages/Settings/helpers.ts:8-55` into `GithubDb`:

```ts
async listDbNames(): Promise<string[]>              // list the repoPath directory, take the entry names
async getDatabases(): Promise<DatabaseMap>          // = the loadDbsSchemaAsync above, moved in
async listTableNames(dbName: string): Promise<string[]>  // from this.dbsSchema[dbName].tables
```

Migration notes:

- `listDbNames` needs `getContentByPath(repoPath)` to return an **array**; an object means the path is a file →  
  throw. `GithubDb.ts:225-229` (inside `getTableRows`) already has this pattern; copy its message style
- the error message at `helpers.ts:45-47` (`Database config file dbcfg.json not found for database "X"`)  
  and the `err.cause.status === 404` check at `helpers.ts:35-50` **must behave identically after the move** —  
  this is exactly why §1.3 requires "`getContentByPath`'s `.cause` must not change"
- after the move, `helpers.ts` calls `GithubDb`. Note it currently builds a `Github` instance directly with `new Github(...)`,  
  while `GithubDb` needs `dbsSchema` (and `helpers.ts` is exactly what **produces** dbsSchema) → a  
  chicken-and-egg deadlock, **the executor must resolve it first** (suggestion: make `getDatabases` a static method or  
  a standalone function depending only on a `Github` instance, not on `dbsSchema`), otherwise this item cannot move

**This item carries real risk; verify the deadlock above before starting**; if it cannot be resolved without changing the architecture, this sub-item may be deferred.

### Stage 3 (P2) — extension and consistency (optional, take as needed)

| Item | What                                                                                 | Notes                                                                                                                                                                                                                                  |
| --- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3.1 | schema completion: `updateTableSchema` / `deleteTableSchema` / `deleteDatabaseSchema`  | today create table / create db / update whole db exist, and **delete table / delete db / update a single table do not** — the symmetry is missing                                                                                        |
| 3.2 | branch / ref support                                                                   | `GithubDb.ts:120,124` hard-code `/blob/main/`, `/commits/main/`; no octokit call passes `ref` → branch/staging flows are impossible                                                                                                      |
| 3.3 | binary / attachment channel                                                            | `Github.ts:99` forces `JSON.parse` and `Github.ts:237` assumes the content is a `rows` array → non-JSON payloads such as images cannot pass                                                                                               |
| 3.4 | conditional requests / ETag                                                            | every download is unconditional and full; no cache invalidation (`dbsSchema` is injected at construction, not fetched)                                                                                                                    |
| 3.5 | naming and contract cleanup                                                            | the JSDoc at `Github.ts:79` says `@private` but the method is public; `updateFile` is really create-or-update (the code carries a TODO); the `LS_KEY_*` fields at `GithubDb.ts:49-56` are no longer localStorage keys; `GithubDb.ts:189-194` `getTableSchema` throws vs `196-200` `isLargeTable` silently returns `false` |

**Rejected sub-items (for the record, so nobody proposes them again)**: "pagination / filtering / sorting" in the original P1 list  
(`getTableRows` gaining `page`/`pageSize`/`filter`/`sort`). Reason: the GitHub contents API  
**supports no server-side filtering**; paging inside the library still means a full download and then a slice — **no traffic saved, no time saved**, just  
`ListPage`'s code moved into the library — a zero-benefit abstraction. Pagination/filtering is the UI's job; `ListPage` is right as it stands.  
If traffic ever really needs saving, the prerequisite is the ETag/conditional requests of §3.4, and that is a separate plan.

---

## 4. Hard rules (for the executor)

1. **One commit per Stage, one more for consumer convergence.** Do not mix an API addition with a consumer rework,  
   or a regression cannot be attributed.
2. **Stage only the files you changed.** Another agent may be editing this tree at the same time (`docs/plans/` already holds two parallel plans).  
   If a file you did not change shows as modified, **leave it as it is and say so in the commit message**.
3. **`packages/github` is a package whose build output is consumed.** After editing `src` you must rebuild, or `components` will not see it:  
   `npm run build -w packages/github`, or all at once `./rebuild_github.sh` (the latter also runs `npm i` +  
   clears the CRA cache). `dist/` and `es6/` are ignored by `.gitignore` (`git ls-files packages/github | grep -cE '^packages/github/(dist|es6)/'` → 0),  
   so **artifacts are not committed** — rebuild locally.
4. **Test files are compiled by tsc.** `tsconfig.include` is `./src/**/*.ts`, so `*.test.ts` lands in `dist/`.  
   A wrong type in a test fails `npm run build`, and **CI builds before it tests**.
5. **`@db-man/github` tests must mock two channels** (copy the existing shapes, do not invent your own):
   - `Github.test.ts:4-14` (tests the `Github` class): `jest.mock('./octokit')`; the mock must carry **both**  
     `request` and `rest.repos.{createOrUpdateFileContents,deleteFile}`. Supplying only `request` makes the write path  
     throw `TypeError`
   - `GithubDb.test.ts:4-36` (tests `GithubDb`): `jest.mock('./Github', () => ({ __esModule: true, default: jest.fn() }))`
     - `createMockGithub()` lists every method `GithubDb` touches (`getFileContentAndSha`,  
       `getContentByPath`, `getBlobContentAndSha`, `getPlainTextByPath`, `updateFile`, `deleteFile`).  
       If the new row-level API reuses those methods the mock is enough; **if you add a method on `Github`, it must be added to  
       `createMockGithub` in the same change**, or the case calls `undefined`
6. **Multi-branch matching always uses `grep -nE "a|b|c"`.** Under BSD grep, `\|` alternation does not take effect and returns nothing → misread as  
   "the object does not exist". (Hit once on this plan's first day: `getContentByPath` was nearly judged to have no consumers.)
7. **Retry the same failure at most 2 times**; stop on the 3rd, and hand back the current state + the hypotheses tried + the suggested next step together.

---

## 5. Out of scope

- **No touching `getContentByPathV2`**: measured, it has only the definition + its own tests (`Github.ts:162`, `Github.test.ts:181-225`)  
  and **no real consumer at all**. Recommended: **delete** the method + its tests (dead-code cleanup) rather than reworking it onto `GithubError`.  
  Deletion is a breaking change to a public API — to be conservative, mark it `@deprecated` first and delete it in the next major.
- **No signature change** to `getTableRows` / `updateTableFile` / `updateRecordFile` / `deleteRecordFile`:  
  §1.3 shows they are hot paths with 6–19 call sites. When a new capability is needed, add an optional parameter or a parallel method.
- **No UI refactor**: `CreatePage` / `UpdatePage` only get "replace the hand-written logic with a library call"; layout and interaction stay.
- **Do not edit other plan files under `docs/plans/`**.
- **Do not change `dist/` or `es6/` in this plan** (build artifacts, see rule 3).
- **No "automatic 409 retry"** (reasoning in the §2.1 table and the semantics table in 2.1).

---

## 6. Acceptance

### Common checks every Stage must pass

```sh
# 1. test one package
npm run test -w packages/github

# 2. type check (equivalent to the tsc step of the build; test files are checked too)
cd packages/github && npx tsc --noEmit --declaration false --emitDeclarationOnly false && cd ../..

# 3. build
npm run build -w packages/github

# 4. whole-tree test (does anything break components)
npm test
```

Criteria: all four exit 0; the case count of `npm run test -w packages/github` **only grows** (currently 76, see  
`2026-10-09-primary-key-val-type.md`); coverage does not drop (`cd packages/github && npx jest --coverage`,  
note that `packages/github`'s jest config has **no** `coverageThreshold` gate — the gate lives only in  
`components`' `test:coverage` step).

### Stage 1 specifics

- new case: with a `NUMBER` primary key, `GetPageBody` / `UpdatePage` find the row from the URL query  
  (using a table fixture with `primary: true, type: 'NUMBER'`)
- new case: with a `NUMBER` primary key, `validatePrimaryKey` detects a duplicate (otherwise a duplicate key gets written)
- new case: with a `NUMBER` primary key, `getNewRows` replaces that row rather than returning it unchanged
- new case: `isSamePrimaryKey` returns `false` for both `null` / `undefined`
- new case: `utils.getRecordFileName` and `cli/bin/processTables.mjs` produce the same file name  
  (same key, e.g. `1e21`)
- new case: the error thrown on a 409 has `type === 'CONFLICT'` and a `message` that is still  
  `DBMERR_UPDATE_FILE_409_CONFLICT`
- regression: the `err.cause.status === 404` check that `Settings/helpers.ts` depends on still holds  
  (run the Settings tests in `packages/components`)

The first 4 implemented ones live in: `components/src/utils.test.ts` (new), `components/src/components/EditorBody/helpers.test.ts`,
`components/src/components/GetPageBody/index.test.tsx` (new),
`components/src/pages/DbTablePage/UpdatePage/helpers.test.ts`,
`components/src/pages/DbTablePage/UpdatePage/index.test.tsx`,
`components/src/ddRender/ddRenderFnMapping.test.tsx`.

Case 5 (`getRecordFileName` and `processTables.mjs` agreeing) lives in
`packages/cli/bin/processTables.test.mjs` (new) and landed with 1.2.

### Stage 2 specifics

- new cases (`GithubDb.test.ts`): `insertRow` appends a row and writes the whole table back; `updateRow` changes the target row;  
  `deleteRow` removes the target row; one case each for the three error paths `ROW_NOT_FOUND` / `DUPLICATE_KEY` / `CONFLICT`
- new case: `message` is passed through to `github.updateFile` unchanged
- **consumer mock compatibility**: run the full `packages/components` suite and confirm the existing  
  `jest.mock('@db-man/github', ...)` (see `components/.../DbTablePage.test.tsx:21-22`,  
  `ListPage/index.test.tsx:4` and others) does not fail because of the new methods
- coverage: statement/branch coverage of the new `packages/github` methods is not 0 (new code needs cases)
- live-network smoke (manual, optional): `DBM_GH_TOKEN=<token> npm run tt -w packages/github`

---

## 7. Risks and unknowns

| Risk                                | Detail                                                                                                                     | Mitigation                                                                       |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Stage 2.3's chicken-and-egg**     | `getDatabases` needs `GithubDb` (which needs `dbsSchema`), while `helpers.ts` is exactly what produces `dbsSchema`          | verify before starting; prefer a static method/standalone function depending only on a `Github` instance. If it cannot be solved, defer this sub-item |
| **409 assertions false-green**      | the assertions in `Github.tt.ts` sit inside `.catch()`; when the 409 no longer happens they do not run                      | re-run `npm run tt` after the 409 change; or state explicitly in the commit message that the case no longer covers the 409 branch |
| **Line drift**                      | the line numbers here are based on the 2026-10-09 23:00 state; the `primary-key-val-type` change alone shifted `GithubDb.ts` by `+6` from line 2 on | re-check every reference with `grep -nE` before touching anything                 |
| **normal mode's row-level cost**    | every write means "download the whole table + upload the whole table"; `large: true` tables go through blob, and it is slow on big tables | this is an architectural given; this plan does not change it. Record it honestly in the API's JSDoc ("a normal-mode write is a whole-table overwrite; use split-table mode for big tables") |
| **making `message` required is breaking** | if `UpdateFileType.message` becomes required, external consumers fail to compile                                       | see §1.4 — the recommendation is the other direction: make `DeleteFileType.message` optional |
| **Release cadence**                 | every change is on one public package                                                                                      | additions go out as a minor; deleting `getContentByPathV2`, if done, is a major and needs a separate decision |

---

## 8. Command cheat sheet

```sh
# after editing packages/github/src, make components see it (equivalent; the second is more thorough)
npm run build -w packages/github
./rebuild_github.sh

# one package / one case
npm run test -w packages/github
npm run test -w packages/github -- GithubDb

# coverage (no gate, for observation only)
cd packages/github && npx jest --coverage

# type check (test files included)
cd packages/github && npx tsc --noEmit --declaration false --emitDeclarationOnly false

# live-network smoke (not on CI, needs a real token)
DBM_GH_TOKEN=<token> npm run tt -w packages/github

# whole tree
npm test
npm run test:coverage -w packages/components   # CI's coverage gate is this step

# locate call sites (always -E, never \| alternation)
grep -rnE "insertRow|updateRow|deleteRow" packages/*/src --include='*.ts' --include='*.tsx'
```
