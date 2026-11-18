import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { types } from '@db-man/github';

import LeftSideMenu, { getAnchorOpenKey } from './LeftSideMenu';
import { AppContext, AppContextProps } from '../contexts/AppContext';

const dbs: types.DatabaseMap = {
  iam: {
    name: 'iam',
    description: 'Identity and access management',
    tables: [
      {
        name: 'users',
        columns: [
          { id: 'userId', name: 'User ID', type: 'STRING', primary: true },
        ],
      },
      // a second table, so the "only one group is open" cases can tell the two
      // groups apart (plan §4.2)
      {
        name: 'roles',
        columns: [
          { id: 'roleId', name: 'Role ID', type: 'STRING', primary: true },
        ],
      },
    ],
  },
  // A second db with the *same* table names. It is what makes the `dbName`
  // dependency of the open-state effect observable: the anchor key does not
  // change when only the db changes, so nothing else can trigger the reset.
  other: {
    name: 'other',
    description: 'Another db, same table names',
    tables: [
      {
        name: 'users',
        columns: [
          { id: 'userId', name: 'User ID', type: 'STRING', primary: true },
        ],
      },
      {
        name: 'roles',
        columns: [
          { id: 'roleId', name: 'Role ID', type: 'STRING', primary: true },
        ],
      },
    ],
  },
};

const appContextValue: AppContextProps = {
  dbs,
  setDbs: jest.fn(),
  getTablesByDbName: (dbName: string) => dbs[dbName]?.tables || [],
  getViewsByDbName: (dbName: string) => dbs[dbName]?.views || [],
  getViewByDbNameViewName: (dbName: string, viewName: string) =>
    dbs[dbName]?.views?.find(({ name }) => name === viewName) || null,
};

type MenuProps = Partial<React.ComponentProps<typeof LeftSideMenu>>;

// A rendered tree rather than a call to `render`, so `rerender` can hand a new
// set of props to the same mounted component — that is the whole point of the
// regression cases below: a route change does not remount the sidebar.
const menuTree = (props: MenuProps = {}) => (
  <AppContext.Provider value={appContextValue}>
    <MemoryRouter>
      <LeftSideMenu dbName='iam' {...props} />
    </MemoryRouter>
  </AppContext.Provider>
);

const renderMenu = (props: MenuProps = {}) => render(menuTree(props));

/**
 * Locate a SubMenu title by its `textContent`.
 *
 * Never by accessible name: every table and `Views` carries `UserOutlined`,
 * whose `aria-label="user"` joins the name, so the table `users` is announced
 * as `user users` and `{ name: 'users' }` matches nothing (plan §1, measured).
 * `aria-expanded !== null` is what tells a SubMenu title apart from a plain
 * item — `Create Table` has no such attribute.
 */
const submenuTitle = (label: string) =>
  screen
    .getAllByRole('menuitem')
    .find(
      (e) => e.getAttribute('aria-expanded') !== null && e.textContent === label
    )!;

/**
 * The `li` that owns a menu entry, which is where antd puts the state classes.
 *
 * For a leaf item the `li` *is* the `menuitem`; for a SubMenu the `menuitem` is
 * the title `div` inside the `li` (plan §1). There is no ARIA attribute that
 * says "this group is current", so reaching the parent is the only way to
 * assert it — hence the one suppression.
 */
const menuItemLi = (el: HTMLElement) => {
  // eslint-disable-next-line testing-library/no-node-access
  return el.closest('li') as HTMLElement;
};

// The item carries `PlusOutlined`, whose `aria-label="plus"` joins the
// accessible name, so every query on it is a regex (plan §4.2).
const CREATE_TABLE_NAME = /Create Table/;

describe('LeftSideMenu', () => {
  it('renders Create Table as a flat item pointing at the create-table page', () => {
    renderMenu();

    expect(
      screen.getByRole('menuitem', { name: CREATE_TABLE_NAME })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: CREATE_TABLE_NAME })
    ).toHaveAttribute('href', '/_management/iam/create');
  });

  it('no longer groups it under a Management submenu', () => {
    renderMenu();

    expect(screen.queryByText('Management')).not.toBeInTheDocument();
  });

  it('selects Create Table only when told that page is current', () => {
    const { unmount } = renderMenu({ isCreateTablePage: true });

    expect(
      screen.getByRole('menuitem', { name: CREATE_TABLE_NAME })
    ).toHaveClass('ant-menu-item-selected');
    unmount();

    renderMenu({ tableName: 'users', action: 'list' });
    expect(
      screen.getByRole('menuitem', { name: CREATE_TABLE_NAME })
    ).not.toHaveClass('ant-menu-item-selected');
  });

  it('keeps selecting the table action when the prop is absent', () => {
    renderMenu({ tableName: 'users', action: 'list' });

    expect(screen.getByRole('menuitem', { name: 'List' })).toHaveClass(
      'ant-menu-item-selected'
    );
  });
});

describe('getAnchorOpenKey', () => {
  const tables = [{ name: 'users' }, { name: 'roles' }];

  it('returns the table name when the route names a table', () => {
    expect(getAnchorOpenKey(tables, 'users', undefined)).toBe('users');
  });

  it('returns nothing when the route names no table', () => {
    expect(getAnchorOpenKey(tables, '', undefined)).toBe('');
  });

  it('returns nothing when the route names a table that is not in the schema', () => {
    expect(getAnchorOpenKey(tables, 'no-such-table', undefined)).toBe('');
  });

  it('lets a view route win over a table route', () => {
    expect(getAnchorOpenKey(tables, '', 'v1')).toBe('views');
    expect(getAnchorOpenKey(tables, 'users', 'v1')).toBe('views');
  });
});

describe('LeftSideMenu open state', () => {
  it('opens nothing on a db page', () => {
    renderMenu();

    expect(screen.queryByRole('link', { name: 'List' })).not.toBeInTheDocument();
  });

  it('opens the table group on first mount when the route names a table', () => {
    renderMenu({ tableName: 'users' });

    expect(submenuTitle('users')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'List' })).toBeInTheDocument();
  });

  it('opens the group when the route changes after mount', () => {
    // the reported bug: `/iam` → click a table, which only changes route params,
    // so the sidebar keeps its state unless it follows the route
    const { rerender } = renderMenu();

    expect(screen.queryByRole('link', { name: 'List' })).not.toBeInTheDocument();

    rerender(menuTree({ tableName: 'users' }));

    expect(screen.getByRole('link', { name: 'List' })).toBeInTheDocument();
    expect(submenuTitle('users')).toHaveAttribute('aria-expanded', 'true');
  });

  it('replaces the open group instead of accumulating groups', () => {
    const { rerender } = renderMenu({ tableName: 'roles' });

    rerender(menuTree({ tableName: 'users' }));

    expect(screen.getAllByRole('link', { name: 'List' })).toHaveLength(1);
    expect(submenuTitle('roles')).toHaveAttribute('aria-expanded', 'false');
    expect(submenuTitle('users')).toHaveAttribute('aria-expanded', 'true');
  });

  it('opens nothing when the route names a table that is not in the schema', () => {
    renderMenu({ tableName: 'ghost' });

    expect(screen.queryByRole('link', { name: 'List' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: /ghost/ })
    ).not.toBeInTheDocument();
  });

  it('keeps a group opened by hand until the route moves', () => {
    const { rerender } = renderMenu({ tableName: 'users' });

    fireEvent.click(submenuTitle('roles'));
    expect(submenuTitle('roles')).toHaveAttribute('aria-expanded', 'true');

    // same anchor: the effect must not fire, so the hand-opened group survives
    rerender(menuTree({ tableName: 'users' }));
    expect(submenuTitle('roles')).toHaveAttribute('aria-expanded', 'true');

    // still the same anchor — only the action changed
    rerender(menuTree({ tableName: 'users', action: 'create' }));
    expect(submenuTitle('roles')).toHaveAttribute('aria-expanded', 'true');

    // the route moves to another table: the old group closes
    rerender(menuTree({ tableName: 'roles' }));
    expect(submenuTitle('users')).toHaveAttribute('aria-expanded', 'false');
    expect(submenuTitle('roles')).toHaveAttribute('aria-expanded', 'true');
  });

  it('drops a hand-opened group when the db changes under the same table name', () => {
    const { rerender } = renderMenu({ tableName: 'users' });

    fireEvent.click(submenuTitle('roles'));
    expect(submenuTitle('roles')).toHaveAttribute('aria-expanded', 'true');

    // `anchorOpenKey` is still `users`, so `dbName` is the only dependency that
    // can fire here — this is the case that fails if it is ever dropped from
    // the effect's list as "unused by the body"
    rerender(menuTree({ dbName: 'other', tableName: 'users' }));

    expect(submenuTitle('roles')).toHaveAttribute('aria-expanded', 'false');
    expect(submenuTitle('users')).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('LeftSideMenu selection', () => {
  it('marks the table as current when the route has no action segment', () => {
    renderMenu({ tableName: 'users' });

    // the classes live on the parent `li`; the `menuitem` node is the title div
    expect(menuItemLi(submenuTitle('users'))).toHaveClass(
      'ant-menu-submenu-selected'
    );
    // and no action item is selected, because none of them is current
    expect(
      menuItemLi(screen.getByRole('link', { name: 'List' }))
    ).not.toHaveClass('ant-menu-item-selected');
  });

  it('does not mark anything as current when the route names a missing table', () => {
    renderMenu({ tableName: 'ghost' });

    expect(menuItemLi(submenuTitle('users'))).not.toHaveClass(
      'ant-menu-submenu-selected'
    );
    expect(menuItemLi(submenuTitle('roles'))).not.toHaveClass(
      'ant-menu-submenu-selected'
    );
  });
});
