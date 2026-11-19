# Random View: sample once per (pool, page size, seed), with the seed in the URL

- Date: 2026-11-19
- Scope: `packages/components` only. **No change to `packages/github`**, so `./rebuild_github.sh` is not needed.
- Status: implemented 2026-11-19 — every §3 landing point is done, in `8898a71`. Whole package green:
  57 suites / 488 tests, including `random` 9 and `ListPage` 3 suites / 77. `tsc` (the §4.1 form) and the
  §4.1 `eslint` command are clean; the 4 `react-hooks/exhaustive-deps` warnings in `index.tsx` are
  pre-existing. The three sampling cases were confirmed **red** against the old with-replacement draw
  before the change, and green after.
- Approval: approved 2026-11-19
- Baseline: `6cbec39`. The working tree also holds an uncommitted edit to
  `docs/plans/2026-11-18-page-shell-full-height.md` and the untracked
  `docs/plans/2026-11-19-home-page-catalogue.md` — neither belongs to this task, do not stage them.
- Where: `src/components/random.ts` (new), `src/components/random.test.ts` (new),
  `src/components/RandomList.tsx`, `src/pages/DbTablePage/ListPage/index.tsx`,
  `src/pages/DbTablePage/ListPage/index.test.tsx`, `src/pages/DbTablePage/ListPage/helpers.ts`,
  `src/pages/DbTablePage/ListPage/helpers.test.ts`

---

## 0. Goal and non-goals

**Goal**: make Random View a *stable, shareable random sample* instead of a re-roll on every render.

1. The sample is a pure function of three inputs — the filtered pool, the page size, and a **seed carried in
   the URL**. Same URL, same cards, in the same order, in another tab or another browser.
2. A row cannot appear twice on one screen.
3. Re-renders that change none of those three inputs do not reshuffle.
4. `r` means "give me another sample", implemented as "new seed" — and it does not fill the Back history.

**Non-goals** (deliberate):

- **Not** changing when a random view is offered, what a card shows, or the `ui:listPage:randomView`
  component lookup. The card body is untouched.
- **Not** fixing the card's `Update` link, which is missing `encodeURIComponent` on the primary key
  (`RandomList.tsx`, the `Link`'s `search`). It is a real defect with a separate owner; it is listed in §8
  so it does not get lost, but folding it in here would make two importable changes one review.
- **Not** reconciling the `pageSize` default of 10 with the Select's 8/16/32/64 options (fact 7).
- **Not** a weighted or "fresh first" sampling. Uniform, as today.
- **Not** removing `seed` from the URL when the user leaves Random View (fact 5 — no delete path).

---

## 1. Facts this plan is built on

| # | Fact | Evidence |
|---|---|---|
| 1 | The sample is drawn **in the render path**, with no memo: `dataSource={getRandomItems(rows, pageSize)}`. Every re-render of `RandomList` re-rolls, including re-renders caused by typing in a filter box | `src/components/RandomList.tsx`, the `<List>`'s `dataSource` |
| 2 | The draw is **with replacement** — `getAny(arr)` per slot — so one row can fill two cards. `numberOfItems = Math.min(pageSize, rows.length)` | `RandomList.tsx`, `getAny` + `getRandomItems` |
| 3 | `r` does not hold a seed: it bumps an `idx` counter whose only job is to force a re-render. "The same shuffle again" is not representable today | `RandomList.tsx`, `const [idx, setIdx] = useState(0)` and the keydown effect on `[idx]` |
| 4 | The pool is the **whole table**, filtered, **not sorted**: `rows={getFilteredData(columns, filter, rows)}` | `ListPage/index.tsx`, the `case RandomView:` branch |
| 5 | `updateUrl` merges keys into the current query string and uses **`history.pushState`**; there is no way to delete a param | `ListPage/helpers.ts`, `updateUrl` |
| 6 | `getFilteredData` returns **the same array reference** as its input when every filter value is blank, and a **new array** otherwise | `ListPage/helpers.ts`, `getFilteredData`: the early `return originalRows` before `originalRows.filter(...)` |
| 7 | `pageSize` defaults to `10` while the Random View Select offers `8 / 16 / 32 / 64`, so `10` is a value the Select cannot show as a choice | `ListPage/index.tsx`, `defaultPageSize` vs the `<Select options={[8, 16, 32, 64]...}>` in `RandomList.tsx` |
| 8 | Random View's `r` listener has **no input guard**, unlike `ListPage`'s arrow-key listener which returns early when `document.activeElement` is an `INPUT`. Typing the letter `r` into a filter box reshuffles | `RandomList.tsx` keydown effect vs `ListPage/index.tsx` `handleKeyDown` |
| 9 | `RandomList` is **not** exported from the package; only `ListPage` imports it. Its props are therefore not public API | `src/lib.ts` (no `RandomList` line); repo-wide grep finds one importer, `ListPage/index.tsx`. `packages/components/es/**` also contains a compiled copy, but that directory is untracked build output (`git ls-files` → 0 files) |
| 10 | `utils` **is** public (`export * as utils`), so seed/sampling helpers must not land there | `src/lib.ts` |
| 11 | `ListPage` reads `view` from the URL on mount and falls back to `table_view`; `RandomView = 'random_view'` is a local const | `ListPage/index.tsx`, the `useState` initialisers and the const block |
| 12 | The existing random-view test asserts `.dbm-random-list` exists and that picking 16 writes `pageSize=16` after the 20 ms debounce mock; `flushDebouncedUrl`, `switchView` and `pressKey` helpers already exist | `ListPage/index.test.tsx`, `switches to the random view and changes the page size` |
| 13 | jsdom is the test environment; `window.history` is real, and `packages/components` runs with `resetMocks: true` | `src/setupTests.ts`, note at the top of `ListPage/index.test.tsx` |
| 14 | `getColumns` returns the schema's own array **by reference** (`return currentTable.columns`), which is what lets D5's `columns` dependency stay stable | `src/dbs.ts`, `getColumns`'s last line |

---

## 2. Decisions

### D1 — The seed lives in the URL and is the only identity of "this sample"

`?view=random_view&seed=<opaque>` is the whole state. Copying the URL is the share mechanism; the browser
Back button is unaffected by shuffles (D4 writes with `replaceState`). A seed in `localStorage` was
rejected (§7) because two tabs would then disagree about what the URL means.

The seed is **opaque**: never `parseInt` it, never persist it in a schema. Any non-empty string is valid; an
empty or absent value counts as "no seed" (D3).

### D2 — Sample with a seeded partial Fisher–Yates over the pool

**This deviates from the "seed + hash sort" wording of the option as it was chosen.** The deviation is
deliberate and is the one thing in this plan most worth disagreeing with:

| | hash sort (`sort by hash(pk + seed)`) | seeded partial Fisher–Yates (**chosen**) |
|---|---|---|
| duplicate rows | none | none |
| 32-bit collisions | possible; needs a tie-break rule, and the rule (stable sort → file order) becomes a silent invariant | impossible — it is a permutation |
| cost | O(N) hashing + O(N log N) sort | O(N) copy + O(k) swaps (k ≤ N) |
| prefix property | yes | yes |

Cost is **not** the deciding factor here — the pool is already in memory and tables are small, so both are
sub-millisecond. The deciding factor is the tie-break: a permutation cannot collide, a hash can. Hash sort is
kept in §7 rather than deleted; if the executor prefers it, it must state and test its tie-break rule
explicitly. D1 and D3–D6 are unchanged either way.

### D3 — A random-view URL with no seed is completed once, without a history entry

````tsx
useEffect(() => {
  if (view !== RandomView || seed) return;
  const next = newSeed();
  setSeed(next);
  updateUrl({ seed: next }, { replace: true });
}, [view, seed]);
````

Two alternatives were rejected. *Refusing to render* would break every existing shared link and the
Segmented control's own transition into the view. *Using a fixed default seed* would make every unseeded
link show the same order, which is worse than no feature.

This is a URL write on mount, so it must use `replaceState` — a `pushState` here would put a duplicate page
in history every time someone opens a random-view link, and Back would return to the same screen without
the seed.

`updateUrl` therefore gains an optional second argument (D4), defaulting to today's `pushState`; existing
callers are untouched.

### D4 — `r` generates a new seed; the `idx` counter is deleted

````ts
const reshuffle = useCallback(() => {
  const next = newSeed();
  setSeed(next);
  updateUrl({ seed: next }, { replace: true });
}, []);
````

`replaceState`, not `pushState`: shuffling five times should not leave five pages between the user and
whatever they came from. This is a deliberate difference from `page` / `pageSize` / `filter`, which keep
using the debounced `pushState` writer — those are navigation-relevant, a shuffle is a re-render.

`useCallback` matters here, not for performance: `RandomList`'s keydown effect depends on this callback, and
an unstable identity would re-subscribe the listener on every `ListPage` render (harmless, but it hides
real dep bugs).

### D5 — Two memos, and the inner one needs the outer one to work

> **2026-11-19 revised: the decision stands, the reason below does not.** Now that sampling is a pure
> function of `(pool, pageSize, seed)`, a missed memo only *recomputes the same array* — it cannot
> re-roll anything. Measured, not argued: deleting the `RandomList` memo entirely and re-running the
> five random-view cases leaves all five green, including "keeps the sample when a re-render changes
> none of its inputs". So both memos are a cost optimisation (one filter pass, k swaps), not what makes
> the sample stable — the seed is. Two consequences: that test asserts the *behaviour* (goal 3) and can
> never fail for a memo-shaped reason; and §6's `columns` warning is overstated in the same way —
> losing that identity costs work, not a different screen.

````tsx
// ListPage
const randomPool = useMemo(
  () => (rows ? getFilteredData(columns, filter, rows) : []),
  [columns, filter, rows]
);

// RandomList
const items = useMemo(
  () => getRandomItems(rows, pageSize, seed),
  [rows, pageSize, seed]
);
````

Sequence before → after, to show both are load-bearing:

| | without the ListPage memo | with both |
|---|---|---|
| no filter set | `getFilteredData` returns the raw `rows` state (fact 6) → identity stable → inner memo holds | holds |
| a filter is set | `getFilteredData` builds a new array every render → inner memo misses **every** render → re-rolls on any re-render | holds |

The inline `[]` in the `rows === null` branch needs no named constant: the factory only runs when a dep
changes, so the literal is not created on ordinary re-renders, and nothing downstream can see it anyway
(neither `RandomList` nor its parent renders a sample without rows).

`columns` comes from `PageContext`, whose provider sits in `DbTablePage`. Its identity is stable across
`ListPage`'s own state changes because the provider does not re-render with them — and, one level down,
because `getColumns` returns `currentTable.columns` **by reference** rather than mapping a copy (`dbs.ts`,
`getColumns`'s last line). That is an assumption the memo rests on, not something enforced — see §6.

### D6 — A filter change reshuffles, on purpose; clearing the filter restores the same screen

A different pool is a different sample, so re-rolling while filtering is correct, not a bug. The seed does
**not** change when the filter does, which gives a property worth testing: type a filter, then clear it, and
the original cards come back in their original order — same seed, same pool, same permutation.

What D5 buys is the other half: re-renders that change none of `(pool, pageSize, seed)` — arrow-key page
clamping, `loading` bumps, a parent re-render — no longer reshuffle.

### D7 — Distinct rows, by construction

`getRandomItems` returns `Math.min(pageSize, rows.length)` **different** rows: the Fisher–Yates prefix has no
repeats. The existing clamp is kept as-is, so a 5-row table still shows 5 cards, not 8 with duplicates.

### D8 — The `r` listener gets the input guard its sibling already has

````ts
if (document.activeElement?.tagName === 'INPUT') return;
````

Same line as `ListPage.handleKeyDown`'s (fact 8). Today it is invisible because keystrokes reshuffle anyway;
after D5 it would be a seed change per typed `r`, i.e. a visible jump on a keystroke that was meant for the
filter box.

---

## 3. Landing points

| File | Change |
|---|---|
| `src/components/random.ts` | **New.** `hashSeed(seed)`, `mulberry32(state)`, `getRandomItems(rows, pageSize, seed)`, `newSeed()`. No React, no imports beyond `RowType`. Code in §3.1. |
| `src/components/random.test.ts` | **New.** §4.2. |
| `src/components/RandomList.tsx` | Props gain `seed: string` and `onShuffle: () => void`; `getRandomItems` is imported from `../random` and wrapped in `useMemo` (D5); `idx` state and its `setIdx` are **deleted**; the keydown effect calls `onShuffle()` and gains the input guard (D8); `dataSource={items}`. The local `getAny` and `getRandomItems` move out (D2). |
| `src/pages/DbTablePage/ListPage/index.tsx` | `useMemo` / `useCallback` imports; `seed` state read from the URL; `randomPool` memo (D5); the seed-completion effect (D3); `reshuffle` (D4); the `RandomView` branch passes `rows={randomPool}`, `seed`, `onShuffle={reshuffle}`; the URL-params doc comment above the component gains `seed`. |
| `src/pages/DbTablePage/ListPage/helpers.ts` | `updateUrl(states, options = {})` — `options.replace` selects `replaceState` (D3/D4). Two explicit branches rather than a computed method name, so the diff says plainly which history call each path makes. |
| `src/pages/DbTablePage/ListPage/helpers.test.ts` | One case for `replace` (§4.4). |
| `src/pages/DbTablePage/ListPage/index.test.tsx` | Existing random-view test gains a `seed` assertion; new cases in §4.3. |

No change to `getFilteredData`, `PageContext`, `packages/github`, `src/lib.ts`, or the card body.

### 3.1 `src/components/random.ts`

````ts
import { RowType } from '../types/Data';

/**
 * FNV-1a over UTF-16 code units. The seed is opaque, so it is hashed rather
 * than parsed: any string is a valid seed, and no caller has to police it.
 */
const hashSeed = (seed: string): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

/** mulberry32 — a 32-bit PRNG, deterministic for a given state. */
const mulberry32 = (state: number) => {
  let a = state;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * `count` distinct rows of `rows`, in an order that depends only on `seed`.
 * Partial Fisher-Yates: the first `count` slots of the permutation, so asking
 * for more rows extends the list instead of reshuffling it.
 */
export const getRandomItems = (
  rows: RowType[],
  pageSize: number,
  seed: string
): RowType[] => {
  const count = Math.min(pageSize, rows.length);
  if (count <= 0) return [];

  const random = mulberry32(hashSeed(seed));
  const pool = [...rows];
  for (let i = 0; i < count; i += 1) {
    const j = i + Math.floor(random() * (pool.length - i));
    const picked = pool[j];
    pool[j] = pool[i];
    pool[i] = picked;
  }
  return pool.slice(0, count);
};

/** A fresh, short, URL-friendly seed. Only used to *choose* a seed. */
export const newSeed = (): string =>
  Math.floor(Math.random() * 0x100000000).toString(36);
````

`Math.random()` appears only in `newSeed` — it picks which permutation the URL will name. Everything that
determines the result is the seed string, which is why two browsers agree.

### 3.2 Reference values, computed from the code above

Ran once against 20 rows `u0..u19`, page size 8:

| seed | result |
|---|---|
| `abc` | `u10, u13, u2, u18, u15, u12, u3, u4` |
| `xyz` | `u17, u19, u12, u5, u3, u2, u9, u8` |

Use these as the pinned pair in §4.2 cases 1–2 and §4.3 case 3 instead of hunting for a non-colliding pair.
Verified on this code: same seed reproduces exactly, the two seeds differ, all 8 are distinct, the result
objects are the input objects, `pageSize > rows.length` yields all 20 once, `pageSize = 0` and `rows = []`
yield `[]`, the 8-prefix of the 16-item result equals the 8-item result, and the input array is not mutated.

Swapping the PRNG later (for another 32-bit one) changes these numbers, and with them the meaning of every
seed already in circulation. Old links keep working — they just name a different screen. That is acceptable
for a browse feature, but it is the reason the PRNG is not left as an implementation detail to be replaced
casually.

---

## 4. Tests

### 4.1 Commands

````sh
cd packages/components
CI=true npx react-scripts test --watchAll=false --testPathPattern='components/random'
CI=true npx react-scripts test --watchAll=false --testPathPattern='ListPage'
npx eslint src/components/random.ts src/components/RandomList.tsx \
  src/pages/DbTablePage/ListPage/index.tsx src/pages/DbTablePage/ListPage/helpers.ts
cd ../.. && npx tsc -p packages/components/tsconfig.json --noEmit --emitDeclarationOnly false
````

The `tsc` line needs `--emitDeclarationOnly false`: that tsconfig sets `emitDeclarationOnly` (verified in
`packages/components/tsconfig.json`), and `--noEmit` alone fails with `TS5053`
(`docs/plans/2026-11-19-home-page-catalogue.md` §8.2 item 4). Both the `tsc` form and the `eslint` form were
run against the current tree before this plan was written: exit 0, no diagnostics, no lint output.

Not `npm run test -w packages/components -- --testPathPattern=...`: the outer script is
`CI=true npm run test-cra` and the argument is eaten by the inner `npm run`.

### 4.2 `src/components/random.test.ts`

Fixture: 20 rows `{ userId: 'u0'..'u19' }`. All assertions below are deterministic — no `Math.random`, no
timers.

| # | Case |
|---|---|
| 1 | Same seed, same rows → identical sequence (two calls, `toEqual`) |
| 2 | Different seeds → different sequences (the pinned pair in §3.2) |
| 3 | No duplicates: length is `min(pageSize, rows.length)` and `new Set(ids).size` equals it |
| 4 | Every returned object is one of the input objects (`toBe` on identity, not deep equality) |
| 5 | `pageSize > rows.length` → all rows, each once |
| 6 | `pageSize = 0` and `rows = []` → `[]` |
| 7 | Prefix property: `getRandomItems(rows, 8, s)` equals the first 8 of `getRandomItems(rows, 16, s)` |
| 8 | Does not mutate the input array (compare a copy before/after) |

### 4.3 `ListPage/index.test.tsx` — additions

| # | Case | Notes |
|---|---|---|
| 1 | Switching to Random View writes a non-empty `seed` into the URL | Assert straight after `switchView('Random View')` with `waitFor` — this write is **not** debounced, which is what makes it testable without `flushDebouncedUrl` |
| 2 | Rendering twice from `?view=random_view&seed=fixed` yields the same card sequence | Seed the URL the way the existing `unknown view` test does — `window.history.replaceState({}, '', '/?view=random_view&seed=fixed')` before `renderListPage()`. `manyRows` is 12 rows, default pageSize 10 → 10 cards; read the sequence out of `.dbm-random-list .ant-card` texts |
| 3 | A different seed yields a different sequence | Same fixture; pin two seeds, as in §4.2 case 2 |
| 4 | Pressing `r` changes the URL seed and leaves `view=random_view` alone | Start from `?view=random_view&seed=fixed` (case 2's setup) rather than from a click on the Segmented control: that click's own `view=` write is debounced, and asserting it right after `r` would race the 20 ms timer. `pressKey('r')` fires on `window`, where both listeners sit |
| 5 | A re-render that changes no input leaves the sequence alone | Start from `?view=random_view&seed=fixed&page=2`, then `pressKey('ArrowLeft')` — a real `setPage(1)` (the guard test at the bottom of the file already proves the key path works, and `window.scrollTo` is stubbed in `setupTests.ts`). Do **not** try to trigger the re-render by re-setting the same value: `setPage(prev => prev)` bails out and never re-renders, so the test would pass vacuously |
| 6 | 10 cards, none repeated | Fact 2 as an assertion. On today's code this fails 99.6 % of the time (`12!/(2!·12¹⁰)` runs clean) — so expect it red before the change and green after; after the change it is deterministic, not flaky |

The existing `switches to the random view and changes the page size` keeps its two assertions and gains
"`window.location.search` contains `seed=`". `flushDebouncedUrl` is still needed for `pageSize`.

### 4.4 `ListPage/helpers.test.ts` — one case

`updateUrl({ seed: 'abc' }, { replace: true })` updates the query string **and** takes the `replaceState`
branch. Assert the branch with `jest.spyOn(window.history, 'replaceState')` inside the `it()`. `history.length`
would also separate the two (measured in jsdom: 1 → 2 on `pushState`, unchanged on `replaceState`), but it is
file-wide state that other cases move, so the spy is the direct assertion. The existing two cases stay green
as the "default is still `pushState`" guard.

`resetMocks: true` is on in this package: every spy and implementation goes inside `it()` / `beforeEach()`.

---

## 5. Acceptance

| # | Observable |
|---|---|
| 1 | Open `/<db>/<table>/list?view=random_view` → the URL grows `seed=<something>`; Back still leaves the page (no extra entry) |
| 2 | Copy that URL into another tab → the same cards, same order |
| 3 | `r` → different cards, `seed` changes, Back does not walk through the shuffles |
| 4 | Type into a filter → a smaller pool; clear it → exactly the original cards return, in the original order |
| 5 | No screen shows the same row twice |
| 6 | 8 → 16 keeps the first 8 cards where they were, and appends 8 more |
| 7 | Typing `r` inside a filter input changes the filter, not the sample |

---

## 6. Notes for the executor

- **Hooks order.** `randomPool`'s `useMemo` must sit above any early return. `ListPage` has none today —
  keep it that way instead of adding a guard clause above the hooks.
- **The `columns` assumption.** D5 relies on `columns` keeping its identity across `ListPage`'s own
  re-renders. Two things make that true today: the provider lives in `DbTablePage`, so `ListPage`'s own state
  changes do not recompute it; and `getColumns` returns `currentTable.columns` by reference. Neither is
  enforced.
  > **2026-11-19 revised:** the consequence stated below ("silently degrades to re-rolling on every
  > keystroke") is wrong — see D5's blockquote. Losing the identity costs a recompute per render, and the
  > recompute returns the same screen. The assumption is still worth a comment; it is a cost assumption,
  > not a correctness one. If a future refactor maps or filters columns into a fresh array, the memo silently degrades to
  today's behaviour — reshuffle on every keystroke — and **no test will fail**, because D5's stability is a
  `useMemo` dependency, not an assertion. Leave a one-line comment on the memo saying so.
- **Hash sort, if you take that route anyway** (D2, §7): the tie-break must be deterministic. `Array#sort` is
  stable in every runtime here, so equal hashes fall back to file order — which is deterministic only as long
  as the pool order is, i.e. it silently depends on fact 4's "not sorted" and on `.filter` preserving order.
  Say so in a comment, and add a test with a colliding pair if you can construct one.
- **Keep `Math.min(pageSize, rows.length)`.** Removing it turns a 5-row table into 8 cards with repeats —
  the exact defect this plan removes, in a new form.
- **Do not put these helpers in `utils`** (fact 10): `utils` is public, and this changes no public API.
- **32-bit is enough here, and only here.** mulberry32 is for deciding which card goes where. Never reuse it
  for anything that needs unpredictability.
- **`RandomList`'s prop change is free** (fact 9) — it is not in `lib.ts`, and `ListPage` is its only
  importer.
- **The pool is computed on every render, in every view.** That mirrors the existing unconditional
  `getFilteredSortedData(...)` call two lines above it; do not "optimise" it into a lazy path in this change,
  it is one filter pass over an array that is already in memory.
- **Do not "fix" the `Update` link here** (§0): it is a separate change with its own test.

---

## 7. Rejected alternatives

| Option | Why not |
|---|---|
| Keep the current with-replacement draw (fact 2) | Repeats on one screen are a visible defect on a card wall, and there is no seed to name the result |
| `sort(() => Math.random() - 0.5)` | Biased — the comparator is not transitive, so some permutations are likelier than others. Never |
| Seed in `localStorage` instead of the URL | Not shareable, and two tabs would disagree about what the same URL means |
| Random on the server | There is no server: the pool is already in memory, and `getTableRows` has read the whole table |
| Hash sort instead of Fisher–Yates | D2's table. Kept as a live option, not as a dismissal |
| No memo, "just re-roll less often" | There is no "less often" without an identity for the sample; the seed is that identity |
| Making the seed required, refusing to render without one | Breaks existing links and the Segmented transition; D3 completes it instead |

---

## 8. Out of scope, recorded so it is not lost

1. **`RandomList`'s `Update` link is missing `encodeURIComponent`** on the primary key, unlike the table
   view's `Actions` column. A key containing `&` produces a link that opens the wrong row, or none — the
   update page then renders nothing at all, silently. Separate change, separate approval.
2. **`pageSize` default 10 vs the Select's 8/16/32/64** (fact 7): an unseeded link shows 10 cards while the
   dropdown cannot display 10 as a choice.
3. **`debouncedUpdateUrl` is one shared debounce** for `filter` / `page` / `pageSize`: two writes inside
   500 ms collapse into the last one. Pre-existing, unrelated to the seed (which does not use it).
4. **`seed` lingers in the URL** after switching to Table or Image View (fact 5 — `updateUrl` has no delete
   path). Cosmetic; a `deleteUrlParams` helper would be its own change.
5. `ListPage` still fetches twice on mount (`AGENTS.md`, Gotchas) — untouched.
