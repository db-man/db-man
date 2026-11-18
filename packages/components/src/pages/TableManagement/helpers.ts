import { types } from '@db-man/github';

import { TableRowType } from '../../components/EditableTable';

/** An empty cell means "this key should not be in the file". */
const isEmpty = (value: unknown) =>
  value === undefined || value === null || value === '';

/**
 * The keys that have a cell of their own besides the five core ones. Everything
 * else still rides along on `{...base}`; this list only exists because these two
 * keys can now be edited, so their values have to be encoded and decoded.
 */
const EDITABLE_PROP_KEYS = [
  'type:createUpdatePage',
  'type:listPage',
] as const;

/**
 * Column value → the text shown in an editable cell.
 *
 * A structured value (the array form of `type:listPage`, e.g.
 * `["ImageLinks","{...}"]`) becomes JSON text, because an `Input` can only hold
 * a string. `decodeProp` reverses this; the pair must stay in one place — two
 * copies of the rule would drift.
 */
export const encodeProp = (value: unknown): string => {
  if (isEmpty(value)) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
};

/**
 * Cell text → the value to write back onto the column.
 * `undefined` means "this key should not be in the file".
 *
 * Parsing is gated on the **original** value's type, never on the text: a column
 * whose value was the string `'["a"]'` must not turn into an array just because
 * the text happens to parse (measured 2026-11-18: `JSON.parse('["a"]')` is
 * `['a']`). So a string column is always written as a string, and only a column
 * that already held an array can get one back.
 */
export const decodeProp = (
  text: TableRowType[string],
  originalValue: unknown,
): unknown => {
  if (isEmpty(text)) return undefined;

  // `TableRowType` also allows `boolean` (the checkbox cells); `String` keeps
  // this total without pretending the value is already a string.
  const str = String(text);
  const originalIsStructured =
    originalValue !== null && typeof originalValue === 'object';

  if (!originalIsStructured) return str;
  if (str === JSON.stringify(originalValue)) return originalValue;

  try {
    return JSON.parse(str);
  } catch {
    return str;
  }
};

/**
 * Fold the two editable extended properties into `target`. `base` is the
 * original column, which decides whether a value may be parsed (`decodeProp`).
 */
const assignEditableProps = (
  target: types.DbColumn,
  row: TableRowType,
  base?: types.DbColumn,
) => {
  // `types.DbColumn` does not declare these keys; they are the components
  // package's own extension (`src/types/DbColumn.ts`).
  const props = target as unknown as Record<string, unknown>;
  const baseProps = base as unknown as Record<string, unknown> | undefined;

  EDITABLE_PROP_KEYS.forEach((key) => {
    const value = decodeProp(row[key], baseProps?.[key]);
    if (value === undefined) {
      delete props[key];
    } else {
      props[key] = value;
    }
  });
};

/**
 * Rebuild `columns` from the table rows **without rebuilding the columns**: each
 * row is backfilled onto the original column carrying the same `id`, so every
 * property this page cannot display survives the save untouched.
 *
 * This is the only place that still sees the extended properties — by the time
 * a row exists, `convertDbColumnToTableRowType` has already dropped them — so
 * the base object has to come from `original`, never from the rows.
 *
 * Rules (see `docs/plans/2026-11-17-table-management-save-keeps-column-keys.md` §2
 * and `docs/plans/2026-11-17-table-management-render-columns.md` §2 D3):
 *
 * - output order = row order; unknown keys and their order are preserved
 * - `id` / `name` / `type` are written as-is: the form already requires them,
 *   and "delete a column's id" means "delete the column", not this function's call
 * - `primary` is only meaningful as `true`; `false` and `undefined` mean "no key"
 * - an empty `description` removes the key instead of writing `""`
 * - `type:createUpdatePage` / `type:listPage`: empty removes the key; otherwise
 *   the text is written back as a string, or as the original structured value
 *   when the column already held one (`decodeProp`)
 * - a row whose `id` is unknown adds a new column which inherits nothing
 */
export const mergeColumns = (
  original: types.DbColumn[],
  rows: TableRowType[]
): types.DbColumn[] => {
  const originalById = new Map<string, types.DbColumn>();
  original.forEach((column) => {
    // Duplicate ids cannot be produced by the form; first one wins, as
    // `rowKey="id"` already leaves the table in an ambiguous state.
    if (!originalById.has(column.id)) {
      originalById.set(column.id, column);
    }
  });

  return rows.map((row) => {
    const id = row.id as string;
    const base = originalById.get(id);

    if (!base) {
      const created: types.DbColumn = {
        id,
        name: row.name as string,
        type: row.type as types.DbColumnType,
      };
      if (row.primary === true) {
        created.primary = true;
      }
      if (!isEmpty(row.description)) {
        created.description = row.description as string;
      }
      assignEditableProps(created, row);
      return created;
    }

    const merged: types.DbColumn = { ...base };

    merged.id = id;
    merged.name = row.name as string;
    merged.type = row.type as types.DbColumnType;

    if (row.primary === true) {
      merged.primary = true;
    } else {
      delete merged.primary;
    }

    if (isEmpty(row.description)) {
      delete merged.description;
    } else {
      merged.description = row.description as string;
    }

    assignEditableProps(merged, row, base);

    return merged;
  });
};
