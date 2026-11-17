# packages/github primary key type consolidation plan (`PrimaryKeyVal`)

- Date: 2026-10-09
- Scope: `packages/github` (`@db-man/github`)
- Status: **Stage 1 / 2 / 4 done** (commit `72d2ee3`, **not pushed**); Stage 3 is **not done**, by design
- Outcome: 72 → 76 cases (`GithubDb.test.ts` net +1, `utils.test.ts` +3); coverage **identical item by item to before the change**
  (overall statements 97.42% / branches 95.18% / functions 98.18%, `utils.ts` still 100%) — what a pure type consolidation predicts
- Acceptance, measured (2026-10-09, all on the final state): `tsc --noEmit --declaration false --emitDeclarationOnly false`
  exit 0; `npx jest --coverage` all 76 cases green; `npm run build -w packages/github` exit 0;
  `npm test` 76 green. Build output refreshed: `getRecordFileContentAndSha` in `dist/GithubDb.d.ts`
  is now `PrimaryKeyVal`, and `dist/utils.js` / `es6/utils.js` contain **no** `require` of `types` (`import type` is erased)
- Spot check, measured: ① replace `getRecordFileName(primaryKeyVal)` in `GithubDb.ts` with `` `${primaryKeyVal}.json` ``
  → **`should sanitize a primary key that is not filename safe` does go red** (1 failed / 33 passed),
  then restored byte for byte (`shasum` and `git diff | shasum` both agree); ② delete the `typeof === 'number'`
  branch in `utils.ts` → **all 76 cases still green**, confirming the two branches are behaviourally equivalent and that this is not a regression signal
- Line offset (the change has landed; every in-document reference is a **pre-change** line number): `GithubDb.ts` went from 1 import line to 7,
  so **everything after line 2 is +6** (135→141, 138→144, 271→277, 275→281, 330→336); `utils.ts` gained
  1 import line + 1 blank line, so **everything after line 2 is +2** (37→39, 38→40); `GithubDb.test.ts:148` is **unaffected**
- Left over: the 3 entries in `TODO.md`, the status update for the `2026-10-07` plan, and **this plan document itself**
  went into a separate **docs commit** (the one right after `72d2ee3`), see §9
- User chose: **variant 2** (add a `PrimaryKeyVal` alias, use it in all three signatures)
- Related: the two primary-key entries in `TODO.md`; the existing TODO at `packages/components/src/components/StringFormField.tsx:59`

---

## 0. Goal

Collapse the concept "primary key value" into **one name** inside `@db-man/github`, and fix the one signature that was written too narrow.

One line on the nature of the change: **a pure type consolidation plus a net +4 test cases** (5 new `it` in total, 1 of which replaces the old one; `GithubDb.test.ts` net +1, `utils.test.ts` +3). No runtime behaviour change, no defensive branches.

## 1. Why (root cause)

### 1.1 Domain fact: the primary column may be `STRING` or `NUMBER`

This is not an assumption — the repo holds hard evidence:

| Evidence | Location |
|---|---|
| The test fixture's primary column is `NUMBER` + `primary: true`, and that table is `large: true` | `packages/cli/__test_dbs_dir__/iam/dbcfg.json` |
| The primary key in the table data is a **JSON number** | `packages/cli/__test_dbs_dir__/iam/users.data.json`: `"userId": 1` |
| A real network test uses a JS `number` as a primary key | `packages/github/src/Github.tt.ts:19`: `userId: date.valueOf()` |
| The repo has already recorded this assumption | `packages/components/src/components/StringFormField.tsx:59`: <br>``// TODO why do we assume the type of primary column in a table is always `string`?`` |

### 1.2 Today: one concept, two spellings, one of them wrong

In source, `grep "string | number"` has only **2 hits**, both primary keys (the other 3 hits are build output, not new spellings: `packages/github/dist/GithubDb.d.ts:73`, `packages/github/dist/utils.d.ts:10`, and an unrelated PropTypes type in `packages/components/lib/components/FieldWrapperForDetailPage.d.ts:22`):

| Location | Current signature | Right? |
|---|---|---|
| `packages/github/src/utils.ts:37` `getRecordFileName` | `primaryKeyVal: string \| number` | yes |
| `packages/github/src/GithubDb.ts:135` `getRecordPath` | `primaryKeyVal: string \| number` | yes |
| `packages/github/src/GithubDb.ts:278` `getRecordFileContentAndSha` | `primaryKeyVal: string` | **wrong** (written too narrow) |

For the record: the JSDoc at `GithubDb.ts:271` says `@param {string|number} primaryKeyVal` (that JSDoc block is lines 268–274; line 275 is the function-name line), contradicting the TS signature immediately below it — that is, **the docs and the code both know the truth; only the signature is wrong**.

### 1.3 Cost: the type lies, so callers route around it by guessing

The direct consequence of `getRecordFileContentAndSha`'s narrow signature: anything that wants to read a record by a **numeric primary key** hits `TS2345`.

This is not paper reasoning — it actually happened during the 2026-10-09 backfill: passing the number `1` as the plan said made `tsc` report TS2345, and the test only passed after switching to the string `'1'`. **A correct call was rejected by the type system** — that is the thing to fix.

## 2. Scope

**In**:

- `packages/github/src/types.ts` (1 new type)
- `packages/github/src/GithubDb.ts` (2 signatures)
- `packages/github/src/utils.ts` (1 signature + 1 import line)
- `packages/github/src/GithubDb.test.ts`, `packages/github/src/utils.test.ts` (4 contract test cases)

**Out** (not one character touched this time; items 1–3 are already logged in the root `TODO.md`, item 4 is a repo-level config change and is **not logged**):

1. In non-`split-table` mode with a NUMBER primary key, `row[primaryKey] === getUrlParams()[primaryKey]` — number and string are never equal → "item not found in db"
2. The CLI uses `row[pk] + ''`, `@db-man/github` uses `validFilename(String(x))` — two file-name rules
3. `DeleteFileType.message` required vs `UpdateFileType.message` optional
4. Turn on `noImplicitAny` repo-wide (**not logged**; the other end of the same thing as Stage 3)

## 3. Change list (per file, with line numbers and before/after)

### Stage 1 — Add the type definition

**File**: `packages/github/src/types.ts`
**Where**: end of file, right after `DeleteFileType` (lines 160–171 of that file already hold `UpdateFileType` / `DeleteFileType` — the home of shared types)

**Add**:

```ts
/**
 * A primary key value.
 *
 * The primary column of a table may be declared as `STRING` or as `NUMBER`, so
 * both are legal here. Converting a primary key value into a file name happens
 * in exactly one place: `utils.getRecordFileName`.
 */
export type PrimaryKeyVal = string | number;
```

Compile consequence: **zero runtime footprint**. Measured: `dist/types.js` is only 113 bytes and holds just the `__esModule` marker, no real code; a pure type is erased entirely.

### Stage 2 — Use it in the three signatures

#### 2.1 `packages/github/src/GithubDb.ts:135` (behaviour unchanged, only the literal swapped for the name)

```ts
// before
  getRecordPath(dbName, tableName, primaryKeyVal: string | number) {
// after
  getRecordPath(dbName, tableName, primaryKeyVal: PrimaryKeyVal) {
```

`dbName` / `tableName` stay implicitly `any`, untouched — consistent with Stage 3's decision not to add explicit parameter types; this line does only the "literal → type name" replacement.

#### 2.2 `packages/github/src/GithubDb.ts:275-280` ← **this is the actual bug fix**

```ts
// before
  getRecordFileContentAndSha(
    dbName: string,
    tableName: string,
    primaryKeyVal: string,
    signal?: AbortSignal,
  ) {
// after
  getRecordFileContentAndSha(
    dbName: string,
    tableName: string,
    primaryKeyVal: PrimaryKeyVal,
    signal?: AbortSignal,
  ) {
```

The function body (lines 281–282, `getRecordPath(...)` + `getFileContentAndSha(...)`) — **not one line changes**.

#### 2.3 `packages/github/src/utils.ts`

**import**: the file has **no imports at all** today — lines 1–20 are a comment block, line 28 is the first export. Put the new import at the **very top** of the file (above the comment block):

```ts
import type { PrimaryKeyVal } from './types';
```

Why `import type`: a type import is erased, so it adds no runtime `require` to `utils.js`; and if someone turns on `isolatedModules` later, it still works. (This package is on TypeScript 4.9.5; `import type` has been supported since 3.8; `packages/components` already has 6 precedents.)

**Signature** (line 37):

```ts
// before
export const getRecordFileName = (primaryKeyVal: string | number) => {
// after
export const getRecordFileName = (primaryKeyVal: PrimaryKeyVal) => {
```

**Keep the body as is; do not merge the branches.** The `typeof primaryKeyVal === 'number'` branch on lines 38–41 is **not dead code** (`GithubDb.test.ts:142/143` cover the two branches separately), and it is exactly what writes "both types are legal" into the code.

**The `GithubDb.ts` import** (line 3) — append `PrimaryKeyVal`:

```ts
// before
import { DatabaseMap, DatabaseSchema, UpdateFileType, DbTable } from './types';
// after
import {
  DatabaseMap,
  DatabaseSchema,
  UpdateFileType,
  DbTable,
  PrimaryKeyVal,
} from './types';
```

> Note: this import is not alphabetical, and the original file was never sorted, so follow the existing order and append at the end.
>
> Why a plain `import` here but `import type` in `utils.ts` in 2.3: this line already mixes four pure types — `DatabaseMap` / `DatabaseSchema` / `UpdateFileType` / `DbTable` — all via a plain `import`; adding one name touches only this **one import statement**. The reason the above is written as 7 wrapped lines is that with `PrimaryKeyVal` the whole line is 94 columns, past the 80 this repo usually holds to (this repo has `max-len` off and no prettier, so a single line is equally legal; the wrap only follows the file's existing layout). Splitting them into `import type` would touch one more place for zero behavioural difference. **Do not split this line just to make "the two spellings agree".**

### Stage 3 (optional, **not done by default**)

Give explicit types to the **remaining inputs in `GithubDb.ts` that still rely on implicit `any`** (the root `tsconfig.json` enables only `strictNullChecks`, not `noImplicitAny`). Note: the rest of this plan **does not touch** the functions below, so this section is independent tidying, not a companion to Stage 2:

- `getDataPath(dbName: string, tableName: string)`
- `getInsightsPath(dbName: string, tableName: string)`
- `getDataUrl(dbName: string, tableName: string)`
- `updateRecordFile(dbName: string, tableName: string, primaryKey: string, record, sha)` — ⚠️ note that `primaryKey` here is a **column id** (the body does `record[primaryKey]` at line 330), not a primary key value, so the type is `string` and not `PrimaryKeyVal`
- `deleteRecordFile(dbName: string, tableName: string, primaryKeyVal: PrimaryKeyVal, sha)` — this one is a **primary key value**

⚠️ Before doing Stage 3 you must know: callers of `updateRecordFile` / `deleteRecordFile` live in `packages/components`; once typed, if they pass something that is not a `string`, `tsc` fails in **another package**. So Stage 3's acceptance must add one type check aimed at `packages/components` (see §5 item 5).

**Recommendation**: don't do it yet. This plan's value is the one line in Stage 2.2; Stage 3 is incidental tidying that easily inflates the diff and makes "what changed" hard to state.

### Stage 4 — Tests (net +4 cases: rewrite the old one + add 3)

#### 4.1 `packages/github/src/GithubDb.test.ts`, rewrite `describe('getRecordFileContentAndSha')`

Today (lines 275–293): a single `it`, passing the string `'1'`, with a vague `see the registered issue in the report` in the comment.

**Replace with**:

```ts
  describe('getRecordFileContentAndSha', () => {
    it('should read the record file for a string primary key', async () => {
      mockGithub.getFileContentAndSha.mockResolvedValueOnce({
        content: [{ code: 'ADMIN' }],
        sha: 'r1',
      });

      const res = await gd.getRecordFileContentAndSha('iam', 'roles', 'ADMIN');

      expect(mockGithub.getFileContentAndSha).toHaveBeenCalledWith(
        'dbs/iam/roles/ADMIN.json',
        undefined,
      );
      expect(res.sha).toBe('r1');
    });

    // The primary column may be declared as NUMBER (see
    // packages/cli/__test_dbs_dir__/iam/dbcfg.json and Github.tt.ts, which uses
    // date.valueOf()). A numeric value is therefore a legal input, not a
    // caller mistake — do not "fix" this test by passing a string.
    it('should read the record file for a numeric primary key', async () => {
      mockGithub.getFileContentAndSha.mockResolvedValueOnce({
        content: [{ userId: 1744820403529 }],
        sha: 'r2',
      });

      const res = await gd.getRecordFileContentAndSha(
        'iam',
        'users',
        1744820403529,
      );

      expect(mockGithub.getFileContentAndSha).toHaveBeenCalledWith(
        'dbs/iam/users/1744820403529.json',
        undefined,
      );
      expect(res.sha).toBe('r2');
    });
  });
```

`1744820403529` comes from the example URL in `UpdatePage/index.tsx:85` (`?userId=1744820403529`), not an invented number.

⚠️ **These two tests are this plan's regression signal**: before the change, the second one cannot pass type checking because `tsc` reports TS2345 (jest transpiles with babel and won't complain, but `npm run build` goes red — see §5).

#### 4.2 `packages/github/src/utils.test.ts`, add `describe('getRecordFileName')`

The file now has only one describe, `formatDate` (9 lines). Change the import to:

```ts
import { formatDate, getRecordFileName } from './utils';
```

**Append** (every expected value below was measured on 2026-10-09 against the build output `dist/utils.js`, not inferred):

```ts
describe('getRecordFileName', () => {
  it('should build the same file name for a numeric primary key and its string form', () => {
    expect(getRecordFileName(1)).toBe('1.json');
    expect(getRecordFileName('1')).toBe('1.json');
    expect(getRecordFileName(1)).toBe(getRecordFileName('1'));
  });

  it('should keep digits, dot and hyphen as-is', () => {
    expect(getRecordFileName(0)).toBe('0.json');
    expect(getRecordFileName(-1)).toBe('-1.json');
    expect(getRecordFileName(1.5)).toBe('1.5.json');
    expect(getRecordFileName(1744820403529)).toBe('1744820403529.json');
  });

  it('should sanitize characters that are not filename safe', () => {
    expect(getRecordFileName('a/b c')).toBe('a_b_c.json');
    expect(getRecordFileName('a#b')).toBe('a_b.json');
    // exponent notation contains "+", which is not portable in a file name
    expect(getRecordFileName(1e21)).toBe('1e_21.json');
  });
});
```

## 4.5 Expected size

Case count: **72 → 76** (`GithubDb.test.ts` net +1, `utils.test.ts` +3).

Per-file line deltas are not estimated — `git diff --stat` after execution is the source of truth.

## 5. Acceptance (all must pass)

Run in order under `packages/github`:

```sh
# 1. Type check — test files are in tsconfig include too, so they get checked as well
npx tsc --noEmit --declaration false --emitDeclarationOnly false

# 2. Tests + coverage
npx jest --coverage --coverageReporters=text

# 3. Build — both push-triggered workflows build this package first, so it must be green
cd ../.. && npm run build -w packages/github

# 4. This package's CI entry point (CI also runs components test/coverage and Cypress E2E, unrelated to this plan)
cd packages/github && npm test

# 5. Only if Stage 3 was done: surface type errors in packages/components.
#    components' tsconfig carries emitDeclarationOnly, so --noEmit cannot be added (TS5053 blocks it).
#    The command below measured exit 0 on 2026-10-09, about 11 seconds, output under /tmp — far cheaper than a full build
cd packages/components && npx tsc --emitDeclarationOnly --declaration --outDir /tmp/dbm-comp-types

# 5b. Only when you want the full chain (babel + tsc, minutes):
# cd ../.. && npm run build
```

> Why the build must be green: `test.yml` and `cypress.yml` **both trigger on push** (the other 4 under `.github/workflows/` are `workflow_call` only and do not run on push), and **both** run `npm run build -w packages/github` first — the former then runs `npm test`, the latter then runs Cypress E2E. And `tsconfig.json`'s `include` is `src/**/*.ts`, so tsc type-checks `*.test.ts` along with everything else; a type error in a test file therefore makes **both pipelines go red at once**, no human watch needed.

**Coverage must not drop** (measured pre-change baseline):

| Metric | Baseline |
|---|---|
| `Github.ts` statements | 96.29% (branches 93.33, functions 100) |
| `GithubDb.ts` statements | 98.66% (branches 97.05, functions 100) |
| `utils.ts` statements | 100% |
| Package overall statements | 97.42% (branches 95.18, functions 98.18) |
| Case count | 72 |

Note: this package has **no** `coverageThreshold`; the `--coverage` step in CI targets only `@db-man/components` (`npm run test:coverage -w packages/components`, whose `package.json` carries the gate) — **this package does not run it**. So this package's coverage can only be compared by hand against the table above; nothing blocks automatically.

### Anti-fragility spot check (at least 1)

Replace `getRecordFileName(primaryKeyVal)` at `GithubDb.ts:138` with a direct template string `` `${primaryKeyVal}.json` `` (i.e. pretend "a primary key value is always filename safe") and run `npx jest`:

**Expected**: `should sanitize a primary key that is not filename safe` in `GithubDb.test.ts` (line 148) **goes red**.

After confirming it goes red, **restore the production code exactly**, and confirm the restore with both `git diff` and a per-file `shasum` (see the 2026-10-09 practice: an empty `git diff` is not enough — compare byte for byte against `HEAD`).

### One spot check that is **expected not to go red** (stated up front so it is not mistaken for a test gap)

Delete the `typeof primaryKeyVal === 'number'` branch at `utils.ts:38` and write `validFilename(String(primaryKeyVal))` directly — **the tests are still all green**.

That is not a test gap: the two branches are **completely equivalent** in behaviour (both end up running `validFilename(String(v))`). The branch's value is **expressing a domain fact** ("both types are legal"), not creating a behavioural difference. So: **do not read this one as a regression signal**.

## 6. Commit

One commit on its own (nothing else smuggled in), suggested message:

```
Type primary key values as string | number across @db-man/github

The primary column of a table may be declared as STRING or as NUMBER — the
CLI fixture ships a NUMBER primary column and Github.tt.ts uses
date.valueOf() — but getRecordFileContentAndSha declared it as `string`,
so a correct numeric call site failed to type-check.

Introduce PrimaryKeyVal = string | number and use it in getRecordPath,
getRecordFileContentAndSha and getRecordFileName, the single place that
turns a primary key into a file name.

No behaviour change: getRecordFileName is untouched, and its numeric branch
is kept deliberately, since both branches legitimately occur.

Tests pin the contract that a numeric primary key and its string form
produce the same file name, and that getRecordFileContentAndSha accepts
both.
```

## 7. Pre-flight checks

Run these before starting, to confirm no other agent has touched the repo:

```sh
git status --short packages/github/src
git log --oneline -3
grep -n "primaryKeyVal:" packages/github/src/GithubDb.ts packages/github/src/utils.ts
```

Expected:

- `git status --short packages/github/src` **must print nothing**. This is a hard condition — if someone else touched the source, stop and read the diff.
- A repo-wide `git status --short` is **not necessarily clean** right now. On the 2026-10-09 review (HEAD `e6b6a1b`) it was exactly these 3 lines:
  `M TODO.md`, `M docs/plans/2026-10-07-github-ut-coverage.md` (this series' own uncommitted changes),
  and `?? docs/plans/2026-10-09-primary-key-val-type.md` (**this plan document itself, untracked**).
  That is not abnormal, but **none of these 3 may be mixed into this commit**.
- **The entire grep output is 3 lines**: `GithubDb.ts:135` and `utils.ts:37` are `string | number`, `GithubDb.ts:278` is `string`. The other two JSDoc spots (`GithubDb.ts:132`, `:271`) say `@param {string|number} primaryKeyVal`, which **contains no colon and will not match this grep** — don't conclude the JSDoc isn't there just because you see only 3 lines.

**If those source lines do not match the expectation, stop and read the diff first**; do not blind-edit line numbers from this plan.

## 8. Awaiting a decision

- **D-A: decided "don't add"** (withdrawn after the 2026-10-09 review). The original idea was to add a primary-key domain invariant to the Gotchas in `AGENTS.md`; the rationale does not hold:
  The test is "**if you get it wrong, do the compiler and the tests catch it on the spot**" —
  "the primary column may be `STRING` or `NUMBER`" is already expressed by `DbColumnType` at `types.ts:20` and the `DbColumn.primary` JSDoc,
  and `packages/components/DOC.md:78` points the way; it falls under "you can see it by reading the code" and does not belong in `AGENTS.md`;
  "a URL query parameter is always a string, never compare with `===`" is the **fix** for that bug in `TODO.md`, settled in passing while fixing it.
  In essence: **this was patching a type hole with docs, and the hole is being plugged by this plan (code).** `AGENTS.md` stays at 117 lines, untouched (measured 2026-10-09, matches HEAD).
- **D-B**: whether to do Stage 3 (explicit parameter types) — **not done by default**.

## 9. Boundaries

- Other plans under `docs/plans/` (`2026-10-07-components-ut-coverage.md`, `2026-10-07-github-ut-coverage.md`) are read-only
- The working tree may hold other agents' in-flight edits. **Stage only those 5 source files for the code commit**;
  docs (this plan, the `TODO.md` entries, the `2026-10-07` status update) form a separate **docs commit**,
  and neither may absorb the other ("don't mix it into the code commit" ≠ "don't commit" — the latter leaves the file existing only on this machine,
  which for other people and other agents means it does not exist)
- No `git add .`, no `git add -A`
