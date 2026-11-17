/**
 * Semantic diff between "the revision I read" and "the bytes I am about to
 * write".
 *
 * Why not a text diff: the three write paths format JSON differently — the
 * table file uses one space of indent (`GithubDbV2.updateTableFile`), the
 * record file and `dbcfg.json` use two. Comparing the bytes would drown the
 * real change in whitespace noise. This walks the values instead, so key order,
 * indentation and line breaks cannot produce an entry.
 *
 * See `docs/plans/2026-11-17-commit-confirm-diff-preview.md` §3.
 */

export type DiffEntry = {
  /** Readable, stable path. Not guaranteed to parse back as an expression. */
  path: string;
  /** `undefined` means the key was absent on that side. */
  before?: unknown;
  after?: unknown;
};

export type PayloadDiff = {
  removed: DiffEntry[];
  changed: DiffEntry[];
  added: DiffEntry[];
};

export type DiffOptions = {
  /**
   * Align array elements by this field instead of by index. The value is
   * compared through `String()`, which is the same rule as
   * `utils.isSamePrimaryKey` — a row read from a data file holds the number
   * `1`, the same key from a URL or a form holds `'1'`.
   */
  arrayKey?: string;
  /**
   * Key names that never produce an entry, at any depth. Defaults to
   * `['updatedAt']` because the portal stamps it on every save
   * (`UpdatePage/index.tsx:158`, `UpdatePage/helpers.ts:20`), and reporting it
   * would hide the real change behind a one-line lie.
   */
  ignoreKeys?: string[];
};

const IGNORED_KEYS_BY_DEFAULT = ['updatedAt'];

/** Marks an array slot that has no usable `arrayKey` value. */
const INDEX_SLOT_PREFIX = '\u0000index:';

const hasOwn = (obj: object, key: string) =>
  Object.prototype.hasOwnProperty.call(obj, key);

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const isBareKey = (key: string) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key);

const childPath = (base: string, key: string) => {
  if (isBareKey(key)) {
    return base ? `${base}.${key}` : key;
  }
  return `${base}["${key}"]`;
};

/**
 * The slot label, i.e. what goes between the brackets: `userId=1` when aligned
 * by a field, `#3` when the element has no usable key, a bare number when the
 * array is compared by index.
 */
const slotLabel = (
  item: unknown,
  index: number,
  arrayKey?: string,
): string | number => {
  if (!arrayKey || !isPlainObject(item)) {
    return index;
  }
  const value = item[arrayKey];
  if (value === undefined || value === null) {
    return `#${index}`;
  }
  return `${arrayKey}=${String(value)}`;
};

/**
 * Two slots with the same key are candidates for the same pair. Elements
 * without a usable key fall back to index-based matching, which is what the
 * plan asks for: `isSamePrimaryKey` treats `null` / `undefined` as matching
 * nothing, so keying them by value would turn every such row into a
 * removed + added pair.
 */
const slotKey = (item: unknown, index: number, arrayKey?: string) => {
  if (!arrayKey || !isPlainObject(item)) {
    return `${INDEX_SLOT_PREFIX}${index}`;
  }
  const value = item[arrayKey];
  if (value === undefined || value === null) {
    return `${INDEX_SLOT_PREFIX}${index}`;
  }
  return `value:${String(value)}`;
};

type SlotPair = {
  before?: unknown;
  after?: unknown;
  hasBefore: boolean;
  hasAfter: boolean;
  label: string | number;
};

/**
 * Pair the two arrays into slots. Buckets are consumed in order, so duplicate
 * keys fall back to first-with-first rather than being dropped.
 */
const pairSlots = (
  before: unknown[],
  after: unknown[],
  arrayKey?: string,
): SlotPair[] => {
  const afterBuckets = new Map<string, number[]>();
  after.forEach((item, index) => {
    const key = slotKey(item, index, arrayKey);
    const bucket = afterBuckets.get(key);
    if (bucket) {
      bucket.push(index);
    } else {
      afterBuckets.set(key, [index]);
    }
  });

  const consumed = new Set<number>();
  const pairs: SlotPair[] = [];

  before.forEach((item, index) => {
    const bucket = afterBuckets.get(slotKey(item, index, arrayKey));
    const match = bucket && bucket.find((i) => !consumed.has(i));
    if (match === undefined) {
      pairs.push({
        before: item,
        hasBefore: true,
        hasAfter: false,
        label: slotLabel(item, index, arrayKey),
      });
      return;
    }
    consumed.add(match);
    pairs.push({
      before: item,
      after: after[match],
      hasBefore: true,
      hasAfter: true,
      label: slotLabel(item, index, arrayKey),
    });
  });

  after.forEach((item, index) => {
    if (consumed.has(index)) {
      return;
    }
    pairs.push({
      after: item,
      hasBefore: false,
      hasAfter: true,
      label: slotLabel(item, index, arrayKey),
    });
  });

  return pairs;
};

export const diffPayload = (
  baseline: unknown,
  next: unknown,
  options: DiffOptions = {},
): PayloadDiff => {
  const out: PayloadDiff = { removed: [], changed: [], added: [] };
  const ignoreKeys = options.ignoreKeys ?? IGNORED_KEYS_BY_DEFAULT;
  const { arrayKey } = options;

  const isIgnored = (key: string) => ignoreKeys.indexOf(key) !== -1;

  function walkObject(
    before: Record<string, unknown>,
    after: Record<string, unknown>,
    path: string,
  ): void {
    Object.keys(before).forEach((key) => {
      if (isIgnored(key)) {
        return;
      }
      const path2 = childPath(path, key);
      const beforeValue = before[key];
      const afterValue = after[key];
      const beforeMissing = beforeValue === undefined;
      const afterMissing = !hasOwn(after, key) || afterValue === undefined;

      if (beforeMissing && afterMissing) {
        return;
      }
      if (afterMissing) {
        out.removed.push({ path: path2, before: beforeValue });
        return;
      }
      if (beforeMissing) {
        out.added.push({ path: path2, after: afterValue });
        return;
      }
      walkNode(beforeValue, afterValue, path2);
    });

    Object.keys(after).forEach((key) => {
      if (isIgnored(key) || hasOwn(before, key)) {
        return;
      }
      const afterValue = after[key];
      if (afterValue === undefined) {
        // `JSON.stringify` drops it, so it never lands in the file.
        return;
      }
      out.added.push({ path: childPath(path, key), after: afterValue });
    });
  }

  function walkArray(before: unknown[], after: unknown[], path: string): void {
    pairSlots(before, after, arrayKey).forEach((pair) => {
      const path2 = `${path}[${pair.label}]`;
      if (pair.hasBefore && !pair.hasAfter) {
        out.removed.push({ path: path2, before: pair.before });
        return;
      }
      if (!pair.hasBefore && pair.hasAfter) {
        out.added.push({ path: path2, after: pair.after });
        return;
      }
      walkNode(pair.before, pair.after, path2);
    });
  }

  function walkNode(before: unknown, after: unknown, path: string): void {
    if (isPlainObject(before) && isPlainObject(after)) {
      walkObject(before, after, path);
      return;
    }
    if (Array.isArray(before) && Array.isArray(after)) {
      walkArray(before, after, path);
      return;
    }
    if (Object.is(before, after)) {
      return;
    }
    out.changed.push({ path, before, after });
  }

  walkNode(baseline, next, '');

  return out;
};

export const isDiffEmpty = (diff: PayloadDiff) =>
  diff.removed.length === 0 &&
  diff.changed.length === 0 &&
  diff.added.length === 0;
