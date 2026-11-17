# packages/github unit test hardening plan

- Date: 2026-10-07
- Scope: `packages/github` (`@db-man/github`)
- Status: **Stage 0 / 1 / 2 / 3 / 4 done and pushed** (commit `85cb21d`, both CI workflows success);
  **Stage 5 (coverage gate) pending**, see §4 Stage 5 and the correction note in §9.2 of this file
- Completion: cases 9 → 72; `Github.ts` statements 28.4% → 96.29%, `GithubDb.ts` 36.0% → 98.66%,
  `utils.ts` 61.5% → 100%, package overall 42.26% → 97.42% (branches 95.18% / functions 98.18%)
- Outstanding defects: "`DeleteFileType.message` is required but the default value is unreachable" and
  "`getRecordFileContentAndSha` declares `primaryKeyVal` as `string` when the domain allows a number" —
  both moved out of this plan; the first is logged in `TODO.md`, the second by **`docs/plans/2026-10-09-primary-key-val-type.md`**
- Sister plan: `docs/plans/2026-10-07-components-ut-coverage.md` (the components side; numbers and baseline are independent)

---

## 0. Goal

Push `@db-man/github` from "half read, write paths completely bare" to "write paths in CI + coverage cannot regress".

One-line positioning of this package: **it is a thin wrapper that reads and writes an external GitHub interface**. So the risk is not "how much code there is" but "whether the branches that corrupt user data — update file / delete file / conflict retry — have a net".

Current measured level (`cd packages/github && npx jest --coverage`, 4 suites / 9 cases all green):

| Metric | Value |
|---|---|
| Statement coverage | **42.26%** |
| Branch coverage | 27.71% |
| Function coverage | 38.18% |
| Case count | 9 |
| Non-test source files under `src` | 9 (`Github.ts` 426 lines, `GithubDb.ts` 420 lines) |

By file:

| File | Statements | Branches | Functions hit | Note |
|---|---|---|---|---|
| `Github.ts` | 28.4% | 15.6% | 8 / 19 | only "fetch content by path" is read, **write paths 0** |
| `GithubDb.ts` | 36.0% | 41.2% | 8 / 27 | only the "large table read" path is tested |
| `utils.ts` | 61.5% | 0% | 2 / 6 | only `formatDate` is tested |
| `octokit.ts` | 50% | — | 0 / 1 | factory function called 0 times (masked by `jest.mock`) |
| `insightsUtils.ts` / `constants.ts` | 100% | 100% | — | fine |
| `index.ts` / `types.ts` | not in the denominator | — | — | never imported by a test |

**0-coverage production functions** (not missed branches — the whole method has never been called):

- `Github.ts`: `getBlob`, `getBlobContentAndSha`, `getFileContentAndSha` (**the default read path for a normal table**), `getPlainTextByPath`, `updateFile`, `deleteFile`, `getDbsCfg`
- `GithubDb.ts`: all path-joining functions (9), the **non-large-table branch** of `getTableRows`, `getTableInsights`, `getRecordFileContentAndSha`, `updateTableFile`, `updateRecordFile`, `createDatabaseSchema`, `updateDatabaseSchema`, `createTableSchema`, `getDbTablesSchemaAsync`, `getDbTablesSchemaV2Async`, `deleteRecordFile`
- `utils.ts`: `validFilename`, `getRecordFileName`, `getInsightsFileName`

**Popularity and coverage are inverted** (production call counts in `packages/components/src`): `updateTableFile` 12 sites, `updateRecordFile` 8 sites, `getRecordFileContentAndSha` 6 sites, `deleteRecordFile` 5 sites — all at 0 coverage.

---

## 1. Root cause (why the write paths are 0%)

Explain the cause before fixing anything. This is not "we forgot to write tests", it is **the test scaffolding being broken at a few key points**.

### 1.1 Mock boundary shape mismatch → write methods cannot be called at all under the current UT structure

`Github.test.ts` mocks `./octokit` as:

```ts
mockedOctokitFactory.mockReturnValue({ request: mockRequest } as any);
```

But the source has two call channels of **different shapes**:

| Method | Channel | Supported by the existing mock? |
|---|---|---|
| `getContentByPath` / `getContentByPathV2` | `octokit(token).request(url, params)` | yes |
| `getBlob` | `octokit(token).request(...)` | yes |
| `updateFile` | `octokit(token).rest.repos.createOrUpdateFileContents(...)` | **no**, `TypeError` on the first call |
| `deleteFile` | `octokit(token).rest.repos.deleteFile(...)` | **no**, same |

In other words: **the moment anyone adds a case for a write method, they hit a `TypeError` that has nothing to do with the business logic**. That is a blocking obstacle and must be fixed first (Stage 0).

### 1.2 The only test covering 409 is not in `npm test`

`src/Github.tt.ts` is the only case covering "two files created concurrently → 409 → `DBMERR_UPDATE_FILE_409_CONFLICT`", and it needs a real network and `DBM_GH_TOKEN`.

Jest's default `testMatch` only accepts `**/*.test.ts` / `**/*.spec.ts`, so `*.tt.ts` **is not matched** (measured: `npm test` runs only 4 suites, `Github.tt.ts` is not among them; it runs manually via `npm run tt`).

CI's `.github/workflows/test.yml` runs exactly `npm test`. Conclusion: **CI green ≠ write paths work**. The most expensive branch in this package has no automated net at all.

### 1.3 `Github.tt.ts` asserts inside `.catch()` → false green

```ts
github.updateFile({...}).catch((error) => {
  expect(error).toBeInstanceOf(Error);
  expect(error.message).toBe(DBMERR_UPDATE_FILE_409_CONFLICT);
})
```

If the request does **not** error (say upstream fixes the concurrency behaviour, or the token permissions change and a different branch is taken), `.catch()` never runs, both assertions are silently skipped, and the case still PASSes. It proves neither that 409 is mapped correctly nor that the conflict actually happened.

### 1.4 Both the coverage baseline and the gate are missing

- In `jest.config.js`, `collectCoverage` / `collectCoverageFrom` / `coverageThreshold` **are all commented out** (template defaults); nothing is enabled. So the coverage denominator currently contains only "files that were imported" — `index.ts` (9 lines of exports) is not in the denominator at all, and the 42% in the table is an optimistic baseline.
- `packages/github/package.json`'s `test` is `jest --detectOpenHandles`, **without `--coverage`**; CI only runs `npm test` too. So even if `coverageThreshold` were written into the config now, jest collects no coverage → the threshold is never checked. A no-op.

### 1.5 `tsc` compiles test files too (a type error in a new test turns red)

`tsconfig.json`'s `include` is `./src/**/*.ts`, and both the commonjs and es6 legs in `build.sh` run `tsc`. That is indeed the state today: `dist/` and `es6/` are full of `*.test.js` / `*.test.d.ts` files (`.npmignore` only excludes `/src/`).

Consequence: **new or changed test files are type-checked by `tsc` and compiled into `dist/es6` as artifacts**. CI also runs `npm run build -w packages/github` before testing, so a test file that fails type checking → CI red directly (a build failure, not a test failure).

Verified by measurement (dropped a deliberately broken `.ts` into `src/`, ran `npx tsc --noEmit --declaration false --emitDeclarationOnly false` → reported `error TS2322`, then deleted that probe file):

- new files under `src/` are indeed checked by `tsc`
- `import { Base64 } from 'js-base64'` **resolves types fine in tests** (`js-base64@3.7.7` ships its own `base64.d.ts`); the `// @ts-ignore TODO Cannot find module 'js-base64'` at the top of `Github.ts` is stale

Compile-environment constraints (watch these when writing tests): `target: es6` + `lib: ["es2018","dom"]` + `strictNullChecks: true` (**not** `strict`, implicit `any` is allowed). Do not use es2019+ APIs in tests (`Object.fromEntries`, `String.replaceAll`).

### 1.6 The one path that is tested is also the most special one

`GithubDb.test.ts`'s single case uses the schema `users: { large: true }`, so it takes the **large-table branch** (list the directory for the sha first, then call the blob endpoint). The default branch for a normal table (`getFileContentAndSha`) happens to be 0 coverage — **the main path is untested, a side path is tested**.

### 1.7 Several existing test assertions are weak

- `GithubDb.test.ts`: only 1 `it`, covering 2 methods, and every assertion is "what arguments the mock received" (`toHaveBeenCalledWith`), with no assertion on return value or error behaviour at all.
- `Github.test.ts`: the mock sits at the `./octokit` layer, so the URL template strings and parameter names have never been validated by a real octokit (see the cost note under option A in §3).
- The `formatDate` case depends on the **machine time zone** (`2021-07-04T01:16:01Z` → `2021-07-04 09:16:01`, i.e. UTC+8), propped up by `TZ: Asia/Shanghai` in CI. Related find: the script quoted in the root `DEVELOP.md` is `"test": "TZ=Asia/Shanghai lerna run test"`, while the root `package.json` actually has `"test": "npm run test --workspaces"` — the doc quote has drifted (TZ is in fact supplied by the workflow's env).

---

## 2. Scope options compared

| | Option A (minimal) | **Option B (recommended)** | Option C (aggressive) |
|---|---|---|---|
| Content | fix the mock shape + add write paths (P0) | A + default read path + `GithubDb` path/write methods + argument validation + utils | B + coverage gate and CI changes (`--coverage` + threshold) |
| Case count | 9 → ~25 | 9 → ~45 | ~45 + config |
| `Github.ts` statements | ~70% | **≥88%** | ≥88% |
| `GithubDb.ts` statements | ~55% | **≥90%** | ≥90% |
| Regressions it blocks | success paths of update/delete file, and 409 | + normal table reads, dbcfg read/write, path-joining conventions | + coverage drifting with every commit |
| Main risk | write paths tested but narrowly; read paths still bare | 5× the case count, assertion quality has to be reviewed one by one | a change of threshold baseline (bigger denominator) is easily misread as a regression |

**Option B is recommended**, with option C as a small step immediately after it.

Rationale: Stage 0 (fixing the mock shape) is a prerequisite for every later write-path case and cannot be skipped; Stages 1–2 cover exactly the branches that **corrupt user data**, at the lowest unit cost and the highest regression value; the path functions in Stage 3 are pure string assertions, at nearly zero cost, yet they block the most expensive class of bug — "a wrong path string writes into the wrong directory". The gate (C) goes last as its own step, because enabling `collectCoverageFrom` changes the denominator, and the threshold must be set on the new baseline after re-measuring (see §4 Stage 5).

---

## 3. Mock options compared (more critical than "which cases to add")

Current state: the mock is at the `./octokit` factory layer. Whether to keep doing that is a real decision.

| Option | Approach | Blocks "wrong URL template string / wrong parameter name"? | New dependency | Fit with the existing style | Verdict |
|---|---|---|---|---|---|
| **A (recommended)** | keep mocking `./octokit`, add the `rest.repos.*` shape; make **contract assertions** on the URL template strings (hard-code `'GET /repos/{owner}/{repo}/contents/{path}'` in the assertion, so any change to the template string in source turns red) | blocks "the template string was changed wrongly locally" | none | matches the existing 4 test files | adopt |
| B | intercept HTTP with `nock` / `msw` and let real Octokit issue the request | yes, and it validates parameter serialisation and headers too | yes | introduces a new style | not adopted for now |
| C | extract a repository gateway layer, then mock that layer | no (wraps the boundary that should be validated in one more layer) | none | requires refactoring production code | out of scope |

**The bill for choosing A**: whether the parameter names are actually accepted by octokit is still unknown to the UT (e.g. writing `repo` as `repository`, or a typo in a parameter name). That blind spot can only be held by the real-network smoke test in `Github.tt.ts` — so **keep `tt.ts`**, fix only its false green (Stage 5), and do not change its role.

---

## 4. Staged execution

### Stage 0 — fix the mock shape (prerequisite, do it first)

Change the mock and `beforeEach` in `src/Github.test.ts`:

```ts
const mockRequest = jest.fn();
const mockCreateOrUpdateFileContents = jest.fn();
const mockDeleteFile = jest.fn();

// all three mocks must be mockReset() in beforeEach, not created once at module scope
mockedOctokitFactory.mockReturnValue({
  request: mockRequest,
  rest: {
    repos: {
      createOrUpdateFileContents: mockCreateOrUpdateFileContents,
      deleteFile: mockDeleteFile,
    },
  },
} as any);
```

Also complete the `./Github` mock in `src/GithubDb.test.ts` (add `updateFile` / `deleteFile` to both the module-level factory object and the in-test `mockGithub`; move `getPlainTextByPath` from "overridden inside a single case" up to module level, so later cases do not fall into a hole).

**Acceptance**: the existing 9 cases in `npm test` are still all green.

---

### Stage 1 — write paths (the core value of this plan)

`Github.updateFile` (3 cases):

| Case | Input | Assertion |
|---|---|---|
| success | `createOrUpdateFileContents` resolves `{ data: { commit: { sha: 'c1' } } }` | the return value is `data`; the call arguments carry `owner/repo/path/sha/message`, `content = base64(original text)`, and both `committer` and `author` are `{name:'db-man-bot', email:'db-man-bot-email'}` |
| 409 conflict | reject `{ response: { status: 409 } }` | `rejects.toThrow(DBMERR_UPDATE_FILE_409_CONFLICT)` |
| not 409 (500) | reject the same error object `err` | `rejects.toBe(err)` (thrown as-is, not wrapped) |

`Github.deleteFile` (3 cases): same shape, 409 → `DBMERR_DELETE_FILE_409_CONFLICT`; plus one more for "when `message` is not passed the default is `'Delete file'`".

> **These two cases are the key deliverable that makes CI actually guard the write paths**: they move the 409 mapping — previously coverable only by the real-network `tt.ts` — into `npm test`.

**Discipline**: the 409 cases must assert the **error type** (`instanceof Error` or the exact message), not merely that "something was thrown". The reverse check is in §7.

---

### Stage 2 — default read path and error branches

`Github.getFileContentAndSha` (3 cases):

| Case | mock `request` returns | Assertion |
|---|---|---|
| normal | `{ data: { name:'users.data.json', content: base64(JSON.stringify([{id:1}])), sha:'s1' } }` | `content` deep-equals `[{id:1}]`, `sha === 's1'` |
| path is a directory | `{ data: [{ name:'a.json' }] }` | `rejects.toThrow('getFileContentAndSha failed, res is an array')` |
| response has no content | `{ data: { name:'x', sha:'s1' } }` | `rejects.toThrow('res.content is not in res')` |

> **Do not** write a case for `data.content === ''`: that is an unreachable branch, see §9.1.

`Github.getContentByPath` error mapping (3 cases): 401 → message contains `personal access token is invalid`; 403 → contains `file too large`; 500 (default branch) → contains `unknow error` (**that is the original spelling, do not fix it in passing** — fixing it makes the assertion inconsistent). Also assert that `err.cause` preserves the original error object.

`Github.getDbsCfg` (3 cases): normal (base64 of `{repoPath:'dbs', dbModes:'normal'}` decodes to an object, `sha` passed through; **plus a contract assertion** that `mockRequest` received `'GET /repos/{owner}/{repo}/contents/{path}'` with parameters `{ owner:'db-man', repo:'db', path:'dbs.json', request:{ signal: undefined } }`), an array returned → throw, no content → throw.

---

### Stage 3 — the `GithubDb` side

Fix the mock mentioned in Stage 0 first, then add cases:

| Case | Key assertions |
|---|---|
| `getTableRows('iam','roles')` (**non-large table**) | goes through `getFileContentAndSha('dbs/iam/roles.data.json', undefined)` |
| `getTableRows`, large table but `getContentByPath` returns an object | `rejects.toThrow('Expected an array of files')` |
| `getRecordFileContentAndSha('iam','users',1)` | goes through `getFileContentAndSha('dbs/iam/users/1.json')` |
| `updateTableFile` | `updateFile` receives `path='dbs/iam/users.data.json'`, `content=JSON.stringify(content, null, 1)` (**1-space indent, not 2**), `message='[db-man] Update table file (iam/users)'`, sha passed through |
| `updateRecordFile` | the path primary key comes from `record[primaryKey]` → `'dbs/iam/users/1.json'`, `content=JSON.stringify(record, null, '  ')` (**2 spaces**), `message='[db-man] Update record file (iam/users)'` |
| `deleteRecordFile` | goes through `deleteFile`, `message='[db-man] Delete file (iam/users)'`, sha passed through |
| `createDatabaseSchema` | `path='dbs/iam/dbcfg.json'`, `sha=undefined`, `message='[db-man] Create database schema (iam)'` |
| `updateDatabaseSchema` | same path, `sha` passed through |
| `createTableSchema` | make `getContentByPath` return the base64 dbcfg → assert the new table is **appended** to the end of `tables`, and `sha` uses the one read back |
| `getDbTablesSchemaAsync` | returns the `content` of `getFileContentAndSha` |
| `getDbTablesSchemaV2Async` | returns `{ obj, sha }`; throws when there is no content |
| `getTableSchema` exception | the db is absent from dbsSchema → throw `'this.dbsSchema is invalid!'` |
| the 9 path functions | several `expect`s in one `it`, asserting the exact strings (`getGitHubRepoPath` / `getGitHubFullPath` / `getGitHubHistoryPath` / `getDbConfigPath` / `getRecordPath` / `getDbViewScriptPath` / `getDataPath` / `getInsightsPath` / `getDataUrl`) |

The path functions look like "just string concatenation", but `getDataPath` uses `getDataFileName(tableName)` (`xxx.data.json`) while `getInsightsPath` uses `xxx.insights.gitlog` — **a wrong join writes the data into a different file**. This group costs the least and pays the most.

---

### Stage 4 — fill in the remaining read paths and pure functions

- `Github.getBlob` / `getBlobContentAndSha`: the last mile of large-table reads; assert the URL template string `'GET /repos/{owner}/{repo}/git/blobs/{sha}'` and the base64-decoded result
- `Github.getPlainTextByPath`: returns the original text normally / path is an array → throw / no content → throw
- `GithubDb.getTableInsights`: normal / array → throw / no content → throw
- constructor argument validation: `Github` 3 cases (token `undefined`, token `null`, owner empty, repoName empty), `GithubDb` 5 cases (+ empty repoPath, empty dbsSchema)
- `Github.getContentByPathV2`'s 403 and default branches: return `[errorObj, null]` with `type` equal to `FileNoPermission` / `FileUknownError` (original spelling)
- `utils.test.ts`: `validFilename` (spaces, slash, Chinese, normal string), `getRecordFileName` (numeric primary key vs string primary key), `getInsightsFileName`, `getDataFileName`

---

### Stage 5 — gate and false-green fix (its own step)

1. In `jest.config.js` enable: `collectCoverage: false` (keep it on demand), `collectCoverageFrom: ['src/**/*.ts', '!src/**/*.test.ts', '!src/setupTests.ts']`, and add `coverageThreshold`.
   **The threshold must be the measured post-change value rounded down by 2–3 points** — do not pin it to the §2 targets. The reason is that after enabling `collectCoverageFrom`, `index.ts` and `types.ts` enter the denominator and the percentage drops immediately — that is a change of baseline, not a regression.
2. Make coverage actually get collected: add `--coverage` to the `test` script of `packages/github` (or add a separate step in `.github/workflows/test.yml`). **Config only without a script change = a no-op** (see §1.4).
3. Fix the false green in `Github.tt.ts`: change it to `await expect(promise).rejects.toThrow(...)` (or take both results from `Promise.allSettled` first, then assert), so it also turns red when there is **no** conflict. This is a change to test code; production behaviour stays untouched.
4. While you are there, update the root `DEVELOP.md`: the `TZ=Asia/Shanghai lerna run test` quoted in its Testing section has drifted from the real script (see §1.7); replace it with the real command and document `--coverage`.

---

## 5. Hard discipline (for the executor)

1. **Do not change the behaviour of production code**. This pass touches only `src/*.test.ts` and, in Stage 5, config. The single exception is the missing null guard on `error.response.status` (§9.2) — that is a separate decision, **do not change it without approval**; and do not write assertions like "should throw as-is when there is no response" that would necessarily fail today (that amounts to pinning an unfixed bug with a test).
2. **Do not write tests for unreachable branches** (the 4 spots in §9.1). They necessarily turn red, or force you into fake assertions.
3. **Do not write cases that stop at "the mock was called"**. Every case needs at least one behavioural assertion on the **return value or the error**. For the criterion see the anti-fragility spot check in §7.
4. **Do not issue real network requests in tests** (except `tt.ts`).
5. **Do not "helpfully" rename `Github.tt.ts` to `.test.ts`**. It needs a real network + a real token; putting it into `npm test` turns CI red.
6. **Do not let a test file fail type checking**. `tsc` checks `src/**/*.ts`, and `npm run build` turns red (§1.5).
7. **Do not use `git checkout` to revert changes** (the working tree often holds uncommitted content); revert file by file by hand.
8. **Do not build mocks at module scope and leave them there**: these three mocks must be reset in `beforeEach`, otherwise cases pollute each other (this repo's `Github.test.ts` already has that habit — keep it).
9. **Do not edit assertion text to "accommodate" spelling mistakes in the source** (e.g. `unknow error`, `FileUknownError`). Either assert the original text, or raise "fix the spelling" separately — do not smuggle it in.

---

## 6. Not doing

- no new test dependencies (no `nock` / `msw`; rationale in §3)
- no refactoring of production code (no gateway layer, no restructuring of `Github.ts`)
- no splitting or moving `GithubDb.ts` just to raise coverage
- no chase for 100% on `Github.ts` — 4 unreachable branches cap it (§9.1); the target is 88%+
- no touching `packages/components` (it has its own plan)

---

## 7. Acceptance

Each Stage is accepted on its own:

1. `cd packages/github && npm test` all green
2. statement coverage of that Stage's target files meets the bar (`Github.ts` ≥ 88% after Stage 1+2, `GithubDb.ts` ≥ 90% after Stage 3, `utils.ts` 100% after Stage 4)
3. `npm run build -w packages/github` passes (`tsc` type check)
4. root `npm test --workspaces` all green
5. **Anti-fragility spot check**: pick 3 cases at random from the ones this Stage added, temporarily break the corresponding production code (e.g. replace the 409 `DBMERR_UPDATE_FILE_409_CONFLICT` with another string, change the `null, 1` indent to `null, 2`), confirm the tests **turn red**, then restore. A case that stays green when broken = an empty assertion, and must be rewritten.

Overall acceptance (after all Stages are done):

- [ ] case count 9 → ~45; `Github.ts` ≥ 88%, `GithubDb.ts` ≥ 90%, `utils.ts` 100%
- [ ] both mappings `DBMERR_UPDATE_FILE_409_CONFLICT` / `DBMERR_DELETE_FILE_409_CONFLICT` are covered inside `npm test`
- [ ] `updateTableFile` / `updateRecordFile` / `deleteRecordFile` have assertions on **path + message + indent**
- [ ] `npm run build -w packages/github` passes
- [ ] production code behaviour unchanged (unless §9.2 is separately approved)
- [ ] the pre-change coverage output (measured here: statements 42.26% / branches 27.71% / functions 38.18%) is kept in the commit message or PR description for comparison

---

## 8. Risks and unknowns

| Risk | Description | Response |
|---|---|---|
| write-path cases merely "copy the implementation back" | once octokit is mocked, assertions easily become an "implementation snapshot"; breaking the implementation still passes | §7.5 anti-fragility spot check; 409 must assert the error type, not "something was thrown" |
| the parameter-name / URL-template-string blind spot remains | inherent cost of option A (§3) | keep the real-network smoke test in `tt.ts`; do not pretend the UT covers it |
| a change of threshold baseline is misread as a regression | enabling `collectCoverageFrom` enlarges the denominator, so the percentage must drop | Stage 5 mandates "re-measure, then fill in the threshold", and record it in the commit message |
| test files compiled into `dist/es6` | the current state (`.npmignore` only excludes `/src/`) | unchanged in this pass; open a separate ticket if it should be cleaned up later (§9.6) |
| `formatDate` depends on the machine time zone | fails outright on a non-UTC+8 machine | keep CI's `TZ=Asia/Shanghai`; state the TZ explicitly when adding date assertions (§1.7) |
| `js-base64` type resolution looks odd | the source carries a stale `@ts-ignore` | measured: that import resolves fine (§1.5); to build base64 in tests prefer `Buffer.from(JSON.stringify(x)).toString('base64')` — most direct, no traps |
| asserting the "default branch" with a fake status code like 500 | real octokit error objects differ in shape from a hand-written `{ status: 500 }` | these assertions can cover only **our own code's** branch logic; say so in the case comment, so nobody later thinks octokit behaviour was verified |

---

## 9. Dead code and hazard register (S2: record only this pass, do not touch code)

1. **4 unreachable branches** (the earlier `!data.content` already throws, so the `=== ''` else can never be reached):
   - `Github.ts:232` `getFileContentAndSha`'s `rows = []`
   - `Github.ts:270` `getPlainTextByPath`'s `return ''`
   - `Github.ts:409` `getDbsCfg`'s `throw new Error('getDbsCfg failed, dbs.json file content is empty.')`
   - `GithubDb.ts:257` `getTableInsights`'s `return ''`

   These lines are why `Github.ts` can never reach 100%, and the only place in this package where a comment says "no idea why this happens".
2. **`error.response.status` has no null guard**: the catch blocks of `Github.updateFile` / `deleteFile` read `error.response.status` directly, so a network-layer error (no `response`) throws a `TypeError` instead of being rethrown as-is. Fix: `error?.response?.status`. **Separate decision; do not change it without approval**.
3. **Dead code with 0 production callers**: `GithubDb.getGitHubHistoryPath` (appears only in the mock at `components/src/pages/DbTablePage/ListPage/index.test.tsx:55`), `Github.getContentByPathV2` (appears only in `Github.test.ts`).
4. **`GithubDb.isLargeTable`'s signature says it returns boolean**, but it actually does `return table.large`, which is `undefined` when the table has no `large` field. The call site `if (!this.isLargeTable(...))` happens to tolerate it.
5. **The `// @ts-ignore TODO Cannot find module 'js-base64'` at the top of `Github.ts` is stale** (measured: the types resolve), and can be removed.
6. **`dist/` and `es6/` carry compiled test files**, and `.npmignore` only excludes `/src/` → the published artifact contains test code. Historical behaviour, not in scope this pass.

---

## 10. Appendix: commands used for these measurements

```sh
cd packages/github

# run the tests (equivalent to npm test)
npx jest --detectOpenHandles

# with coverage (the baseline command for this plan, ~8 s)
npx jest --coverage

# real-network smoke test, only with a real token (not in CI)
DBM_GH_TOKEN=ghp_xxx npm run tt

# type check (equivalent to the tsc step in build, to catch test-file type problems early)
npx tsc --noEmit --declaration false --emitDeclarationOnly false
```

Coverage output lands in `packages/github/coverage/`, already ignored by the root `.gitignore` (not committed, not published to npm).
The `coverage/` directory produced by this analysis and the temporary probe files used along the way have all been deleted; the working tree has no changes other than this file.
