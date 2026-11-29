import { TABLE_ACTIONS, getActiveTab } from './tableActions';

describe('tableActions', () => {
  it('lists the five page-level actions, rows first', () => {
    expect(TABLE_ACTIONS.map(({ action }) => action)).toEqual([
      'list',
      'create',
      'schema',
      'query',
      'insights',
    ]);
  });

  it('lights the tab of the route action', () => {
    TABLE_ACTIONS.forEach(({ action }) => {
      expect(getActiveTab(action)).toBe(action);
    });
  });

  it('keeps List lit for the row-level actions', () => {
    // `get` / `update` need a primary key from the URL, so they are reached from
    // the list: leaving every tab dark would read as "you are nowhere"
    expect(getActiveTab('get')).toBe('list');
    expect(getActiveTab('update')).toBe('list');
  });

  it('keeps List lit for an unknown action', () => {
    // the page renders a 404 body under the table's own tab
    expect(getActiveTab('no-such-action')).toBe('list');
    expect(getActiveTab(undefined)).toBe('list');
  });
});
