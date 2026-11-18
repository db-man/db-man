import { getRandomItems, newSeed } from './random';

const rows = Array.from({ length: 20 }, (_, i) => ({ userId: `u${i}` }));

const ids = (items: { [key: string]: any }[]) => items.map((item) => item.userId);

describe('getRandomItems', () => {
  it('returns the same sequence for the same seed', () => {
    expect(getRandomItems(rows, 8, 'abc')).toEqual(
      getRandomItems(rows, 8, 'abc')
    );
  });

  it('returns a different sequence for a different seed', () => {
    // Pinned literals: the two sequences below were recorded from this
    // implementation. If they ever collapse to the same one, the seed stopped
    // reaching the PRNG.
    expect(ids(getRandomItems(rows, 8, 'abc'))).toEqual([
      'u10',
      'u13',
      'u2',
      'u18',
      'u15',
      'u12',
      'u3',
      'u4',
    ]);
    expect(ids(getRandomItems(rows, 8, 'xyz'))).toEqual([
      'u17',
      'u19',
      'u12',
      'u5',
      'u3',
      'u2',
      'u9',
      'u8',
    ]);
  });

  it('never returns the same row twice', () => {
    const items = getRandomItems(rows, 8, 'abc');

    expect(items).toHaveLength(8);
    expect(new Set(ids(items)).size).toBe(8);
  });

  it('returns the input row objects, not copies', () => {
    getRandomItems(rows, 8, 'abc').forEach((item) => {
      expect(rows).toContain(item);
    });
  });

  it('returns every row once when the page size exceeds the row count', () => {
    const items = getRandomItems(rows, 99, 'abc');

    expect(items).toHaveLength(rows.length);
    expect(new Set(ids(items)).size).toBe(rows.length);
  });

  it('returns nothing for an empty table or a page size of 0', () => {
    expect(getRandomItems([], 8, 'abc')).toEqual([]);
    expect(getRandomItems(rows, 0, 'abc')).toEqual([]);
  });

  it('extends the list instead of reshuffling it when asked for more rows', () => {
    const eight = ids(getRandomItems(rows, 8, 'abc'));
    const sixteen = ids(getRandomItems(rows, 16, 'abc'));

    expect(sixteen.slice(0, 8)).toEqual(eight);
  });

  it('does not mutate the rows it was given', () => {
    const before = ids(rows).slice();

    getRandomItems(rows, 5, 'zz');

    expect(ids(rows)).toEqual(before);
  });
});

describe('newSeed', () => {
  it('returns a non-empty URL-safe string', () => {
    const seed = newSeed();

    expect(seed.length).toBeGreaterThan(0);
    expect(encodeURIComponent(seed)).toBe(seed);
  });
});
