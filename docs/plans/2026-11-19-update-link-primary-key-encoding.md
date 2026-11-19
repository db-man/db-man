# Update links: encode the primary key, everywhere it is put into a URL

- Date: 2026-11-19
- Scope: `packages/components` only. **No change to `packages/github`**, so `./rebuild_github.sh` is not needed.
- Status: **implemented and committed in `fc3f148`** (2026-11-19). All four call sites use
  `utils.buildUpdateUrl`; §5.1 and §5.2 pass (`117` tests across the 9 matching suites, `tsc` clean,
  grep 4 → 0). §5.3 (the manual click) is still outstanding. *(This line said "not committed" until
  2026-11-19: the plan went in with the code, so the back-fill had no commit of its own to ride —
  see the `AGENTS.md` rule against putting a plan in a code commit.)*
- Approval: given 2026-11-19
- Baseline: `0aa2a39`. The working tree is **not** clean and this matters (see §6.1):
  `RandomList.tsx`, `ListPage/index.tsx`, `ListPage/index.test.tsx`, `ListPage/helpers.ts`,
  `ListPage/helpers.test.ts` are modified and `components/random.ts` + `components/random.test.ts`
  are new — that is `docs/plans/2026-11-19-random-view-seeded-sampling.md`
  **being implemented right now, while this plan was being written**.
  Also modified without belonging here: `docs/plans/2026-11-18-page-shell-full-height.md`.
  Do not stage any of it.
- Line numbers: measured on the working tree at 2026-11-19 00:30-00:40, and they **moved twice
  during that window** (`ListPage/index.tsx` 364 → 406, `ListPage/index.test.tsx` 126 → 139).
  Treat every line number below as a hint and locate with `grep -nE`.
- Where: `src/utils.ts`, `src/utils.test.ts`, and four call sites —
  `src/components/RandomList.tsx`, `src/pages/DbTablePage/ListPage/ImageCardTable.tsx`,
  `src/pages/DbTablePage/CreatePage.tsx`, `src/components/StringFormField.tsx`.
  Tests: `src/utils.test.ts`, `src/pages/DbTablePage/ListPage/index.test.tsx`,
  `src/pages/DbTablePage/UpdatePage/index.test.tsx`, `src/components/StringFormField.test.tsx`.

---

## 0. Goal and non-goals

**Goal**: a link that means "open the update page for this row" must survive any primary key value,
and the URL must be built in exactly one place.

Today four call sites build that URL by hand (none of them encode), while two others already encode;
a key containing `&` yields a link that opens a different row or nothing at all, and the update page then
renders **nothing, with no message** (in the default, non-split-table mode).

**Non-goals** (deliberate):

- **Not** touching `UpdatePage`'s read side. `getUrlParams()` already uses `URLSearchParams`, which
  decodes percent-escapes on its own (`utils.ts:29`). Nothing to change there; §4.4 only adds a test
  that pins it.
- **Not** fixing the silent empty page in `renderForm()`. Encoding removes the *"key with `&`"* route into
  it; the *"record genuinely absent / stale link"* route stays. Separate defect, §8.1.
- **Not** the falsy-primary-key case (`0`, `""`) that the same `if (!record[primaryKey])` swallows. §8.2.
- **Not** Random View's sampling behaviour. That is the other plan in flight; this one only changes the
  card's `Link` block (`RandomList.tsx:71-78`).
- **Not** encoding `dbName` / `tableName`. They come from the route path, every existing builder leaves
  them raw, and changing that is a different (larger) decision about what a db name may contain.

---

## 1. Facts this plan is built on

| #   | Fact                                                                                                                                                                                                 | Evidence                                                                                                                                                     |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `RandomList`'s card link is raw concatenation — **the reported bug**                                                                                                                                | `RandomList.tsx:71-78`, `search: \`?${primaryKey}=${item[primaryKey]}\`` at line 74                                                                             |
| 2   | `ImageCardTable`'s card link is the same raw concatenation — the same defect, copied                                                                                                                | `ImageCardTable.tsx:99-106`, `search: \`?${primaryKey}=${item[primaryKey]}\``                                                                                 |
| 3   | `CreatePage.warnPrimaryKeyInvalid` builds a raw `<a href>` — same defect                                                                                                                            | `CreatePage.tsx:204-212`, `` href={`/${dbName}/${tableName}/update?${primaryKey}=${value}`} `` at line 208                                                      |
| 4   | `StringFormField.warnPrimaryKeyInvalid` is **a copy of fact 3** — same defect, second copy                                                                                                          | `StringFormField.tsx:38-48`, identical body at line 43 (it reads `pageCtx.*`, which is why a `?${primaryKey}`-shaped grep misses it — see §5.2); both are the "Found duplicated item in db" toast, whose link is supposed to open the *other* row |
| 5   | Two call sites already encode, and one of them is directly adjacent to the bug                                                                                                                       | `ListPage/index.tsx:406` (`encodeURIComponent(id)`, with the `https://example.com?id=1&name=John` example in the comment; it was at 364 when first read 20 minutes earlier in the same session — the working tree moved, see §6.1), `NavBar.tsx:77` |
| 6   | The encoding is **not** supplied anywhere downstream: the router concatenates `search` verbatim, and `pathname` + `search` is the whole href                                                          | measured: `createPath(parsePath('?id=a&b'))` → `/db/table/update?id=a&b` (`@remix-run/router`, v6.27.0)                                                       |
| 7   | Unencoded, the URL loses the key in three distinct ways — truncation is not the only failure                                                                                                          | measured with `new URL(...).search` + `URLSearchParams`: `a&b` → `a`; `a+b` → `a b`; `a#b` → `a` with `#b` in `.hash`. `a=b`, `a b`, `张三` survive            |
| 8   | `a+b` is the nastiest: it comes back as a **valid but different** key, so the page can show another row's data instead of failing visibly                                                                 | fact 7, second row                                                                                                                                           |
| 9   | `getUrlParams` decodes for free, so fixing the writer is enough                                                                                                                                       | `utils.ts:29-32`, `new URLSearchParams(window.location.search)` → `Object.fromEntries(entries())`                                                             |
| 10  | A record that does not match renders **nothing**: no alert, no spinner, no text                                                                                                                      | `UpdatePage/index.tsx:344` `if (!record[primaryKey]) return null`; `SharedFeedbackAlert.tsx:19-21` returns `null` when `feedback` is `null`                   |
| 11  | In **split-table** mode the symptom differs: `getRow` resolves `null` on 404 (it does not throw), so the page shows `Record not found in <db>/<table>/<truncated key>`                                 | `GithubDbV2.ts:565-590` (the `NOT_FOUND` → `return null` branch), `UpdatePage/index.tsx:311-319` (the `else` that sets the feedback)                          |
| 12  | The Actions column already has a test that pins its encoding; the four broken sites never assert an href. The duplicate-key toast is half-covered: one test exists and only counts the call             | `ListPage/index.test.tsx:308` (`renders Update and Detail links for every row`, asserts `userId=${encoded}` with `encoded = encodeURIComponent('https://example.com?id=1&name=John')`); `StringFormField.test.tsx:97-109` (`warns when the primary key duplicates an existing row`) asserts `toHaveBeenCalledTimes(1)` and a `div`, **not** the `href`; `CreatePage.test.tsx` has no such case at all |
| 13  | `ListPage/index.test.tsx` already knows how to reach Random View and Image View, so no new harness is needed                                                                                          | `switchView` at line 139 (`getByRole('option', {name})`); `switchView('Random View')` at 526; `switchView('Image View')` at 464 and 486                     |
| 14  | `UpdatePage/index.test.tsx` takes the URL as a parameter, so the encoded-key case is one more call                                                                                                    | `renderPage({url})` at line 50-53, `window.history.replaceState({}, '', url)`                                                                                |
| 15  | `RandomList` has no test file of its own, and does not need one — the ListPage harness already renders it                                                                                             | no `RandomList.test.*` exists; `ListPage/index.test.tsx` renders `.dbm-random-list` in the test at line 526                                                  |
| 16  | There is no shared URL builder today; `encodeURIComponent` appears at 2 production sites, both hand-rolled                                                                                           | `grep -rn buildUpdateUrl packages/components/src` returns nothing; `grep -rn encodeURIComponent packages/components/src` returns only the 2 hits of fact 5 (the rest are tests) |

---

## 2. Decisions

### D1 — One helper in `src/utils.ts`, and all four sites use it

Not "add `encodeURIComponent` four times". Facts 3 and 4 are already a copy-paste pair, and facts 1 and 2
are a second copy-paste pair; a fifth copy is the likely next outcome. `utils.ts` already owns the two
functions that read this URL back (`isSamePrimaryKey`, `getUrlParams`), so the writer belongs beside them.

```ts
/**
 * The URL of the update page for one row.
 *
 * The primary key is percent-encoded because it is arbitrary data, not a URL:
 * a key such as `a&b` would otherwise end the query value early, `a+b` would
 * come back as `a b`, and `a#b` would move the rest into the fragment. All
 * three are read back by `getUrlParams()` above, which decodes them.
 */
export const buildUpdateUrl = (
  dbName: string,
  tableName: string,
  primaryKey: string,
  value: types.PrimaryKeyVal,
) => `/${dbName}/${tableName}/update?${primaryKey}=${encodeURIComponent(String(value))}`;
```

`String(value)` because a `NUMBER` primary key arrives as `1` from the data file and as `'1'` from a form
field; `encodeURIComponent` throws on a non-string in some engines and returns `"undefined"` for
`undefined` in all of them, so make the coercion explicit and let the value be what it is.

Returning a **whole path** rather than a bare `search` is what makes one helper serve both call shapes:
`<Link to={...}>` takes a string in react-router v6, and a plain `<a href={...}>` needs the path anyway.

### D2 — `encodeURIComponent`, not `createSearchParams`

`createSearchParams({[primaryKey]: value})` would also be correct, but it serialises a space as `+`
(let the `URLSearchParams` reader turn it back into a space) while the two sites that already work use
`encodeURIComponent` (space → `%20`). Two encodings for one URL is how fact 12's test and the new tests
start disagreeing about what the "right" href is. Keep the encoding the codebase already uses.

### D3 — `UpdatePage` is not modified

Fact 9. The read side is already correct, and `utils.test.ts:78` already proves `getUrlParams` round-trips
a `%20`. The only thing missing is a test that the *page* consumes an encoded key end to end (§4.4).

### D4 — Landing order relative to the seeded-sampling change (fact: the working tree is dirty)

Both this plan and `2026-11-19-random-view-seeded-sampling.md` touch `RandomList.tsx`. The overlap is the
`Link`'s `to` prop (this plan, 5 lines) and everything above it (that plan: `useMemo`, `seed`, the `r`
handler). They do not conflict semantically, but they will conflict in a patch.

So: **whichever lands second rebases onto the first, and neither plan edits the other's hunk.** If the
sampling change is still uncommitted when this one starts, do this change on top of the working tree
(do not `git stash` it — that would mix two reviews), and state in the commit message that the sampling
change is still in progress. §5 acceptance assumes the sampling work is either landed or still present
unmodified; if it lands *during* this work, re-read lines 60-90 of `RandomList.tsx` before editing.

### D5 — The four sites, and what each one becomes

| Site                           | Shape today                         | After                                                                  |
| ------------------------------ | ----------------------------------- | ---------------------------------------------------------------------- |
| `RandomList.tsx:71-78`         | `<Link to={{pathname, search}}>`    | `<Link to={buildUpdateUrl(dbName, tableName, primaryKey, item[primaryKey])}>` |
| `ImageCardTable.tsx:99-106`    | `<Link to={{pathname, search}}>`    | same                                                                    |
| `CreatePage.tsx:204-212`       | `<a href={...}>`                    | `<a href={buildUpdateUrl(dbName, tableName, primaryKey, value)}>`        |
| `StringFormField.tsx:38-48`    | `<a href={...}>`                    | same (note the `pageCtx.` prefix)                                       |

`CreatePage` already imports `* as utils` (line 11), so it is a one-line change. The other three need an
import added; all three already import from `antd`, so `utils.ts`'s `message` import adds no new weight.

---

## 3. Landing points

### 3.1 `src/utils.ts` — the helper

Add `buildUpdateUrl` immediately after `getUrlParams` (line 29-32). No new imports: `types` is already
imported at line 2.

### 3.2 The four call sites

Use the table in D5 verbatim. Two mechanical points:

- `Link`'s `to` becomes a **string**, so the surrounding `to={{...}}` braces go away — do not leave
  `to={{pathname: ..., search: ...}}` with an encoded `search`, that splits the helper's output in two again.
- `CreatePage` and `StringFormField` keep their `message.warning(<div>...</div>, 10)` shape; only the `href`
  expression changes.

### 3.3 `src/utils.test.ts` — the round-trip that the helper exists for

One table-driven test, using the same `window.history.replaceState` idiom as line 78:

| value       | expected `search` after `buildUpdateUrl` + `getUrlParams` |
| ----------- | --------------------------------------------------------- |
| `'a&b'`     | `'a&b'`                                                   |
| `'a+b'`     | `'a+b'` (not `'a b'`)                                     |
| `'a#b'`     | `'a#b'`                                                   |
| `'100%'`    | `'100%'`                                                  |
| `'张 三'`   | `'张 三'`                                                 |
| `1` (number) | `'1'`                                                    |

Also assert the **encoded** form once (`%26`, `%2B`, `%23`, `%25`) so the test fails if someone
"simplifies" the helper into `createSearchParams`, which would produce `+` for the space.

---

## 4. Tests

### 4.1 Commands

```sh
npm run test -w packages/components -- --testPathPattern "ListPage/index|UpdatePage/index|StringFormField|utils"
```

CRA runs `CI=true react-scripts test`, which does **not** collect coverage; do not reach for
`coverage-summary.json` (`AGENTS.md`, Gotchas — it goes stale). Read the stdout table. A full
`npm test` is CI's job, not this change's.

### 4.2 `ListPage/index.test.tsx` — Random View, the reported case

New case, modelled on the existing Random View test at line 526 and the Actions-encoding test at 308:

```ts
it('encodes the primary key in the random view update link', async () => {
  const key = 'a&b';
  mockGetTableRows.mockResolvedValue({ content: [row(key, 'David')] });

  renderListPage();                         // the default `columns` already has the primary key, see 4.2.1
  await screen.findByText('David');
  switchView('Random View');

  const link = await screen.findByRole('link', { name: 'Update' });
  expect(link).toHaveAttribute('href', `/iam/users/update?userId=${encodeURIComponent(key)}`);
});
```

#### 4.2.1 No extra column key is needed

`RandomList.renderItem` first looks the column up with `columns.find((col) => col.id === primaryKey)`
(`RandomList.tsx:62`) and returns a bare "No primary column found" div when that fails (line 63) — so the
test **must** pass columns containing the primary key, and the suite's default `columns` already does
(`userId`, `primary: true`). The `ui:listPage:randomView` renderer key is a separate lookup and falls back
to identity (lines 64-65), so its absence only means the card body prints the raw value — which is exactly
what this test does not care about. Do not add the key.

Note the difference from a `columns`-less render: that would hit the "No primary column found" branch and
there would be no `Update` link to assert on.

#### 4.2.2 One row, so `getByRole` stays unambiguous

With several rows there are several `Update` links and `getByRole('link', {name})` throws "found multiple
elements". One row gives exactly one link, whatever the page size (the sample is `min(pageSize, rows.length)`).

### 4.3 `ListPage/index.test.tsx` — Image View, the same defect

`imageColumns` is a **local `const` inside the existing Image View test** (`index.test.tsx:445`), not a
module-level fixture, so a new case has to declare its own copy (or the assertion can be folded into the
existing test, which is cheaper but muddies what it proves). With one row whose `userId` is `a&b`, after
`renderListPage({cols: imageColumns})` and `switchView('Image View')`:

```ts
expect(await screen.findByRole('link', { name: 'Update' }))
  .toHaveAttribute('href', `/iam/users/update?userId=a%26b`);
```

This is the case that makes the change worth a helper: without it, the second copy of the bug ships fixed
in one view and broken in the other.

### 4.4 `UpdatePage/index.test.tsx` — the read side already works

```ts
it('opens the record whose primary key contains & ', async () => {
  const key = 'a&b';
  renderPage({
    url: `/iam/users/update?userId=${encodeURIComponent(key)}`,
    githubDbV2: makeGithubDbV2({
      getTableRows: jest.fn().mockResolvedValue({
        content: [{ userId: key, name: 'Alice' }],
        sha: 'table-sha',
      }),
    }),
  });

  expect(await screen.findByDisplayValue('Alice')).toBeInTheDocument();
});
```

This is the assertion that closes the failure chain: it fails today only because nothing ever sends an
encoded key; the page itself already handles it.

### 4.5 `StringFormField.test.tsx` — extend the test that already exists

`StringFormField.test.tsx:97-109` is `warns when the primary key duplicates an existing row`. It spies on
`message.warning`, asserts it was called once, and asserts the argument is a `div` — **it never looks at the
`href` inside**. Extending it is about four lines, no new scaffolding (`renderField`, `makePageCtx` and the
spy idiom are all in that file already):

```ts
it('encodes the primary key in the duplicate-row link', () => {
  const warnSpy = jest.spyOn(message, 'warning').mockImplementation(() => undefined as any);
  renderField({ rows: [{ userId: 'a&b' }] as RowType[], onChange: jest.fn() });
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'a&b' } });

  render(warnSpy.mock.calls[0][0] as React.ReactElement);
  expect(screen.getByRole('link')).toHaveAttribute(
    'href',
    `/iam/users/update?userId=${encodeURIComponent('a&b')}`,
  );
});
```

(`.<a>` is native, so no router wrapper is needed around that `render`.)

### 4.6 What is deliberately not unit-tested

`CreatePage.tsx:204-212` holds the **other** copy of the same toast, and `CreatePage.test.tsx` has no
duplicate-key scenario at all (`grep -nE "duplicated|Found duplicated"` → nothing). Building one means
seeding a whole table with a colliding key just to assert one `href`, which is the wrong ratio when §3.3
already pins the encoding and the call site is one line. Recorded as a conscious gap — if a reviewer
disagrees, port the §4.5 test to that suite rather than inventing a new harness.

**Caution for whoever greps for this later**: `grep -nE "duplicated"` misses the existing §4.5 test
entirely, because it is named "…the primary key **duplicates** an existing row". That false negative was
made once while writing this plan; search for `primary key`, or the test title, not the noun.

---

## 5. Acceptance

1. `npm run test -w packages/components -- --testPathPattern "ListPage/index|UpdatePage/index|StringFormField|utils"` is green,
   including the four new cases (§4.2-4.5) and the table-driven round-trip (§3.3).
2. This command, run from the repo root, goes from **4 hits to 0** (all four measured today):

   ```sh
   grep -rnE "(href=|search:).*primaryKey[}]=[$][{]" packages/components/src \
     --include=*.tsx | grep -v encodeURIComponent | grep -vE "\.test\."
   ```

   Two details make this the right shape, both learned by running it:
   - `(href=|search:)` restricts the match to a URL context. Without it the pattern also hits
     `UpdatePage/index.tsx:236`, which is the **text** of the delete-confirmation warning
     (`` `${primaryKey}=${currentId()}` ``), not a link.
   - `primaryKey[}]=` rather than `\?[$][{]primaryKey[}]` because `StringFormField.tsx:43` writes
     `${pageCtx.primaryKey}`. A `?${primaryKey}`-shaped pattern reports 3 hits and silently omits the
     fourth — i.e. it would pass while that call site still ships broken.
3. Manual check, because no test can prove the composed page renders (see §6.3):
   first find or create a table with a row whose primary key contains `&` (the public `split-table-db`
   data was **not** checked for one — look before assuming), then point the dev portal at it, open List
   View, switch to Random View, click `Update`; the form must appear with the full key in the first field.
   Repeat in Image View. In split-table mode, the same click must **not** show `Record not found in …/a`.
4. `Table View`'s Actions links still pass their existing test (fact 12) — the helper must reproduce
   `?userId=<encoded>` exactly, not a re-encoding of an already-encoded value.

---

## 6. Notes for the executor

### 6.1 Coordinates

- **The working tree is moving while this plan is being read.** Measured during the 20 minutes this
  plan took to write: `ListPage/index.tsx`'s `encodeURIComponent(id)` went 364 → 406, and
  `ListPage/index.test.tsx`'s `switchView` went 126 → 139, because the seeded-sampling change landed
  edits in both files. Every line number in §1 is a hint, not an address; re-locate with `grep -nE`.
- Before editing, run `git status --short`. If `ListPage/index.test.tsx` is modified, the sampling work
  is still in flight **and §4.2's new case will be added to a file someone else is editing** — append it
  at the end of the `describe` and expect to re-read the file after the other change settles.
- Use `grep -nE` with `|`. Under BSD grep, `\|` alternation silently returns nothing and has already caused
  two false "this does not exist" conclusions in this repo.
- Do not `git add` anything listed in the header as belonging to someone else (currently: the five modified
  `RandomList`/`ListPage` files, `random.ts`, `random.test.ts`, and `2026-11-18-page-shell-full-height.md`).
  Do not commit at all without a separate, explicit instruction.

### 6.2 Things that will bite

- `resetMocks: true` (CRA): every `jest.fn()` implementation must be set inside the test or `beforeEach`,
  never at module scope (`AGENTS.md`, Gotchas; the comment at the top of `ListPage/index.test.tsx` says the
  same).
- antd `Segmented` renders as `role="option"`, and the existing `switchView` helper relies on that. Do not
  query it by text.
- In Random View the card body also prints the raw key (`RandomList.tsx:69`), so `findByText('a&b')` matches
  the card **and** may match toast leftovers; scope to the link instead.
- `findByDisplayValue` in 4.4: `EditorBody` renders fields through `FieldWrapperForCreateUpdatePage`, so if
  `findByDisplayValue` is flaky, assert on the input inside `.dbm-form-field` the way `fieldInput()` in that
  suite already does.

### 6.3 Why §5.3 is manual

Every link in the failure chain has been verified individually (facts 6-11), but nobody has clicked the
card in a browser during this investigation. The composed "blank page" claim is therefore inference over
verified parts, not an observation. The manual step exists to close exactly that gap, and it is cheap:
one click in a view the dev server already renders.

---

## 7. Rejected alternatives

| Alternative                                                            | Why not                                                                                                                                                     |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `encodeURIComponent` at the four sites, no helper                      | Facts 3 and 4 are already copies; facts 1 and 2 are copies. The fifth copy is the predictable outcome, and §5.2's grep would have nothing to assert        |
| `createSearchParams({[primaryKey]: value})`                            | Correct, but encodes a space as `+` while the Actions column (`ListPage/index.tsx:406`) uses `%20`. Two encodings, two sets of expectations                  |
| Encode in `getUrlParams` instead (decode-side workaround)              | The URL itself is malformed before it is read: `a&b` has already become two parameters, and `a+b` has already become `a b`. Decoding later cannot recover the `&` |
| Encode the whole `search` string once (`?${pk}=${encodeURIComponent(...)}` vs `encodeURIComponent(search)`) | The latter also encodes `=` and `&` separators, producing a single-parameter URL with a garbage name                                                     |
| Fix `renderForm`'s silent `null` as part of this                       | Real defect (fact 10), but a different contract change — it needs a decision about *what* to show. §8.1                                                      |
| Do it inside the seeded-sampling change                                | Two importable changes, one review; that plan already states the same boundary from its side                                                              |

---

## 8. Out of scope, recorded so it is not lost

1. **`UpdatePage.renderForm` returns `null` when no row matches** (`UpdatePage/index.tsx:344`), so a stale or
   hand-edited link shows a blank page with no message. Encoding removes one way in; the "record missing"
   way remains. Needs a UX decision (message? redirect to list?).
2. **`if (!record[primaryKey])` also swallows falsy keys** — a row whose primary key is `0` or `""` renders
   nothing, and `isSamePrimaryKey` explicitly treats `null`/`undefined` as non-matching. The check probably
   wants "no `primaryKey` property", not "falsy value".
3. **`dbName` / `tableName` are never encoded** in any of the six builders. Left alone deliberately (§0).
4. **`getRecordFileName`'s own sanitisation** of a key into a file name (used by `GithubDbV2.getRowPath`) was
   not examined here. If it is lossy, split-table mode has a second, unrelated key problem.
5. `StringFormField.tsx:38-48` and `CreatePage.tsx:204-212` remain duplicate functions after this change.
   Deduplicating them is a refactor of its own (they differ in which context object they read).
