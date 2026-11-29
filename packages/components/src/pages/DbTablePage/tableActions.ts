/**
 * The page-level actions of a table, in the order they are shown.
 *
 * This is the **only** definition of them. `TableHeader` renders the tabs from
 * it, and the sidebar no longer repeats the five entries as literals under every
 * table — a second copy is a second thing to keep in step.
 *
 * `get` and `update` are deliberately absent: they need a primary key from the
 * URL, so they are row-level actions offered by the list's Actions column, not
 * pages of the table.
 */
export interface TableAction {
  action: string;
  label: string;
}

export const TABLE_ACTIONS: TableAction[] = [
  { action: 'list', label: 'List' },
  { action: 'create', label: 'Create' },
  { action: 'schema', label: 'Schema' },
  { action: 'query', label: 'Query' },
  { action: 'insights', label: 'Insights' },
];

/**
 * Which tab is current for a route action.
 *
 * `get` / `update` are reached from the list, so they keep `list` lit rather
 * than leaving every tab dark. An unknown action also falls back to `list`: the
 * page then renders a 404 body, and a 404 body is easier to read under the
 * table's own tab than under none.
 */
export const getActiveTab = (action?: string): string =>
  TABLE_ACTIONS.some((tab) => tab.action === action) ? (action as string) : 'list';

/**
 * The three ways the rows can be presented.
 *
 * Defined next to the actions because the same split applies: `TableHeader` owns
 * the switch, `ListPage` only reads the value it is given.
 */
export const TABLE_VIEW = 'table_view';
export const IMAGE_VIEW = 'image_view';
export const RANDOM_VIEW = 'random_view';
