import { message } from 'antd';
import type { types } from '@db-man/github';

import { LS_QUERY_PAGE_SELECTED_TABLE_NAMES } from './constants';

/**
 * Whether two primary key values mean the same record.
 *
 * The primary key of a record read from a data file is whatever JSON type the
 * file holds, so a `NUMBER` primary key column is the number `1`. The same key
 * taken from the URL query (`?userId=1`) or from a form field is always the
 * string `'1'`, so `===` never matches the two and the record is never found.
 * Compare the string forms instead.
 *
 * `null` / `undefined` mean "no value" and match nothing, not even each other:
 * a row which has no primary key must not be picked as the record of a missing
 * query parameter.
 */
export const isSamePrimaryKey = (
  a: types.PrimaryKeyVal | null | undefined,
  b: types.PrimaryKeyVal | null | undefined,
) => {
  if (a === null || a === undefined || b === null || b === undefined) {
    return false;
  }
  return String(a) === String(b);
};

export const getUrlParams = () => {
  const urlSearchParams = new URLSearchParams(window.location.search);
  return Object.fromEntries(urlSearchParams.entries());
};

/**
 * The URL of the update page for one row.
 *
 * The primary key is percent-encoded because it is arbitrary data, not a URL.
 * Concatenated raw, `a&b` ends the query value early (and `b` becomes a
 * parameter of its own), `a+b` comes back as `a b`, and `a#b` moves the rest of
 * the key into the fragment — all three then fail to match a row. The read side
 * is `getUrlParams()` above, which decodes them again.
 *
 * `String(value)` because a `NUMBER` primary key is the number `1` in the data
 * file and the string `'1'` in a form field or a URL.
 */
export const buildUpdateUrl = (
  dbName: string,
  tableName: string,
  primaryKey: string,
  value: types.PrimaryKeyVal,
) =>
  `/${dbName}/${tableName}/update?${primaryKey}=${encodeURIComponent(
    String(value),
  )}`;

/**
 * The tables the Query page and the View page load, as persisted across reloads.
 *
 * The value is **always** table-level (`iam/users`), never db-level (`iam`), even
 * though the tree select can emit either: see `expandDbTableNames`.
 */
export const readSelectedTableNames = (): string[] =>
  JSON.parse(localStorage.getItem(LS_QUERY_PAGE_SELECTED_TABLE_NAMES) || '[]');

export const writeSelectedTableNames = (tableNames: string[]) => {
  localStorage.setItem(
    LS_QUERY_PAGE_SELECTED_TABLE_NAMES,
    JSON.stringify(tableNames),
  );
};

export interface ExpandedDbTableNames {
  /** Every element is `db/table` — the only shape the fetch path accepts. */
  tableNames: string[];
  /** Db-level entries the cached schema could not expand; dropped from `tableNames`. */
  unresolved: string[];
}

/**
 * Turn whatever the tree select emitted into table-level names.
 *
 * `TreeSelect` with `showCheckedStrategy: SHOW_PARENT` emits the **db** value
 * (`'iam'`) as soon as all of its tables are checked — one click on the db row,
 * or one click per table, both give `['iam']`. The rest of the app only knows
 * `db/table` (the fetch path builds `<tableName>.data.json` from it), so the
 * db-level form must be expanded at the point where it is written, not patched
 * over by every consumer.
 *
 * A db-level entry is expanded from `dbs`, the cached copy of `dbcfg.json`. It
 * is reported in `unresolved` — never turned into a guessed table name — when
 * the cache does not know the db, or knows it with no tables. `dbs` is passed in
 * rather than read from a context so this stays a pure function.
 */
export const expandDbTableNames = (
  names: string[],
  dbs: types.DatabaseMap,
): ExpandedDbTableNames => {
  const tableNames: string[] = [];
  const unresolved: string[] = [];
  const seen = new Set<string>();

  const add = (tableName: string) => {
    if (seen.has(tableName)) {
      return;
    }
    seen.add(tableName);
    tableNames.push(tableName);
  };

  names.forEach((name) => {
    if (name.includes('/')) {
      add(name);
      return;
    }

    const tables = dbs[name]?.tables;
    if (!tables || tables.length === 0) {
      if (!unresolved.includes(name)) {
        unresolved.push(name);
      }
      return;
    }

    tables.forEach((table) => add(`${name}/${table.name}`));
  });

  return { tableNames, unresolved };
};

export const errMsg = (msg: string, err?: Error) => {
  console.error(`[db-man] ${msg}`, err); // eslint-disable-line no-console
  message.error(msg, 10);
};

// Copy from https://stackoverflow.com/questions/49474775/chrome-65-blocks-cross-origin-a-download-client-side-workaround-to-force-down
export const downloadImage = (imgUrl: string) => {
  function forceDownload(blob: string, filename: string) {
    var a = document.createElement('a');
    a.download = filename;
    a.href = blob;
    // For Firefox https://stackoverflow.com/a/32226068
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  // Current blob size limit is around 500MB for browsers
  function downloadResource(url: string, filename: string) {
    if (!filename) {
      // Try to get the last part of URL as the filename
      // for example `353339.jpg` from `https://img.com/a/b/c/353339.jpg`
      filename = url.split('\\').pop()?.split('/').pop() || '';
    }
    fetch(url, {
      headers: new Headers({
        Origin: window.location.origin,
      }),
      mode: 'cors',
    })
      .then((response) => response.blob())
      .then((blob) => {
        let blobUrl = window.URL.createObjectURL(blob);
        forceDownload(blobUrl, filename);
      })
      .catch((e) => console.error('downloadImage() failed to fetch', e));
  }
  downloadResource(imgUrl, '');
};
