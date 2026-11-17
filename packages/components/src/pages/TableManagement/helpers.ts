import { types } from '@db-man/github';

import { TableRowType } from '../../components/EditableTable';

/** An empty cell means "this key should not be in the file". */
const isEmpty = (value: unknown) =>
  value === undefined || value === null || value === '';

/**
 * Rebuild `columns` from the table rows **without rebuilding the columns**: each
 * row is backfilled onto the original column carrying the same `id`, so every
 * property this page cannot display survives the save untouched.
 *
 * This is the only place that still sees the extended properties — by the time
 * a row exists, `convertDbColumnToTableRowType` has already dropped them — so
 * the base object has to come from `original`, never from the rows.
 *
 * Rules (see `docs/plans/2026-11-17-table-management-save-keeps-column-keys.md` §2):
 *
 * - output order = row order; unknown keys and their order are preserved
 * - `id` / `name` / `type` are written as-is: the form already requires them,
 *   and "delete a column's id" means "delete the column", not this function's call
 * - `primary` is only meaningful as `true`; `false` and `undefined` mean "no key"
 * - an empty `description` removes the key instead of writing `""`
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

    return merged;
  });
};
