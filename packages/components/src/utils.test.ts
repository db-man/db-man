import type { types } from '@db-man/github';

import {
  buildUpdateUrl,
  expandDbTableNames,
  getUrlParams,
  isSamePrimaryKey,
  readSelectedTableNames,
  writeSelectedTableNames,
} from './utils';
import { LS_QUERY_PAGE_SELECTED_TABLE_NAMES } from './constants';

// `setupTests` seeds `dbm_dbs_schema` in an older shape (an array under `iam`),
// so the cache used by these cases is built here instead of being read from it.
const dbs = {
  iam: {
    name: 'iam',
    description: '',
    tables: [
      { name: 'users', columns: [] },
      { name: 'roles', columns: [] },
    ],
  },
  empty: { name: 'empty', description: '', tables: [] },
} as unknown as types.DatabaseMap;

describe('isSamePrimaryKey', () => {
  it('matches two equal strings', () => {
    expect(isSamePrimaryKey('foo', 'foo')).toBe(true);
  });

  it('matches two equal numbers', () => {
    expect(isSamePrimaryKey(1, 1)).toBe(true);
  });

  it('matches a number from a data file against the string from the URL', () => {
    // A NUMBER primary key column holds the JSON number 1 in the data file,
    // while the URL query holds the string '1'. `1 === '1'` is false.
    expect(isSamePrimaryKey(1, '1')).toBe(true);
    expect(isSamePrimaryKey('1', 1)).toBe(true);
  });

  it('matches the string form of a number as the app writes it into a URL', () => {
    // ListPage builds the link from the value read out of the data file, so the
    // URL holds `String(value)` and not the digits a human would type.
    expect(isSamePrimaryKey(1e22, '1e+22')).toBe(true);
  });

  it('does not match two different values', () => {
    expect(isSamePrimaryKey(1, 2)).toBe(false);
    expect(isSamePrimaryKey('foo', 'bar')).toBe(false);
    expect(isSamePrimaryKey(1, '1a')).toBe(false);
  });

  it('treats null and undefined as absent, matching nothing', () => {
    expect(isSamePrimaryKey(null, null)).toBe(false);
    expect(isSamePrimaryKey(undefined, undefined)).toBe(false);
    expect(isSamePrimaryKey(null, undefined)).toBe(false);
    expect(isSamePrimaryKey(undefined, '1')).toBe(false);
    expect(isSamePrimaryKey('1', undefined)).toBe(false);
    expect(isSamePrimaryKey(null, 1)).toBe(false);
  });

  it('does not treat the empty string as absent', () => {
    expect(isSamePrimaryKey('', '')).toBe(true);
  });
});

describe('getUrlParams', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/');
  });

  it('returns an empty object when there is no query string', () => {
    expect(getUrlParams()).toEqual({});
  });

  it('decodes the query string into an object', () => {
    window.history.replaceState({}, '', `/iam/users/update?userId=1&name=${encodeURIComponent('张 三')}`);

    expect(getUrlParams()).toEqual({ userId: '1', name: '张 三' });
  });
});

describe('buildUpdateUrl', () => {
  const key = 'userId';

  beforeEach(() => {
    window.history.replaceState({}, '', '/');
  });

  it('encodes the characters that would otherwise break the query', () => {
    // Each of these is a real failure mode, measured against URLSearchParams:
    // `&` ends the value, `+` reads back as a space, `#` moves the rest of the
    // key into the fragment, and `%` starts an escape sequence.
    expect(buildUpdateUrl('iam', 'users', key, 'a&b')).toBe(
      '/iam/users/update?userId=a%26b',
    );
    expect(buildUpdateUrl('iam', 'users', key, 'a+b')).toBe(
      '/iam/users/update?userId=a%2Bb',
    );
    expect(buildUpdateUrl('iam', 'users', key, 'a#b')).toBe(
      '/iam/users/update?userId=a%23b',
    );
    expect(buildUpdateUrl('iam', 'users', key, '100%')).toBe(
      '/iam/users/update?userId=100%25',
    );
  });

  it('round-trips every awkward key through the real URL', () => {
    const values = ['a&b', 'a+b', 'a#b', '100%', '张 三', 'a b', 'u1'];

    values.forEach((value) => {
      window.history.replaceState(
        {},
        '',
        buildUpdateUrl('iam', 'users', key, value),
      );

      expect(getUrlParams()).toEqual({ [key]: value });
    });
  });

  it('writes a numeric primary key as its string form', () => {
    // A NUMBER column holds the JSON number 1 in the data file; the URL can
    // only carry '1', which is what `isSamePrimaryKey` compares as a string.
    window.history.replaceState({}, '', buildUpdateUrl('iam', 'users', key, 1));

    expect(getUrlParams()).toEqual({ [key]: '1' });
  });

  it('leaves the path and the key name alone', () => {
    expect(buildUpdateUrl('iam', 'users', key, 'u1')).toBe(
      '/iam/users/update?userId=u1',
    );
  });
});

describe('expandDbTableNames', () => {
  it('passes a table-level value through untouched', () => {
    expect(expandDbTableNames(['iam/users'], dbs)).toEqual({
      tableNames: ['iam/users'],
      unresolved: [],
    });
  });

  it('expands a db-level value into the tables of that db', () => {
    // This is the reported bug at the unit level: the tree select emits 'iam'
    // when the whole db is checked (even when the tables are checked one by
    // one), and the fetch path turns that into `undefined.data.json`.
    expect(expandDbTableNames(['iam'], dbs)).toEqual({
      tableNames: ['iam/users', 'iam/roles'],
      unresolved: [],
    });
  });

  it('reports an unknown db instead of inventing a table name', () => {
    expect(expandDbTableNames(['nope'], dbs)).toEqual({
      tableNames: [],
      unresolved: ['nope'],
    });
  });

  it('reports a db that the cache knows with no tables', () => {
    expect(expandDbTableNames(['empty'], dbs)).toEqual({
      tableNames: [],
      unresolved: ['empty'],
    });
  });

  it('returns each table once when a db and one of its tables are both present', () => {
    expect(expandDbTableNames(['iam', 'iam/users'], dbs).tableNames).toEqual([
      'iam/users',
      'iam/roles',
    ]);
  });

  it('only ever emits `db/table` values', () => {
    const inputs = [
      ['iam/users'],
      ['iam'],
      ['nope'],
      ['empty'],
      ['iam', 'iam/users'],
    ];

    inputs.forEach((names) => {
      expandDbTableNames(names, dbs).tableNames.forEach((tableName) => {
        expect(tableName).toContain('/');
        expect(tableName.split('/')).toHaveLength(2);
        expect(tableName).not.toContain('undefined');
      });
    });
  });
});

describe('selected table names in localStorage', () => {
  afterEach(() => {
    localStorage.removeItem(LS_QUERY_PAGE_SELECTED_TABLE_NAMES);
  });

  it('reads an empty list when nothing was stored', () => {
    expect(readSelectedTableNames()).toEqual([]);
  });

  it('reads back what was written', () => {
    writeSelectedTableNames(['iam/users', 'iam/roles']);

    expect(readSelectedTableNames()).toEqual(['iam/users', 'iam/roles']);
  });
});
