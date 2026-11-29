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
      {
        name: 'roles',
        columns: [
          { id: 'roleId', name: 'Role ID', type: 'STRING', primary: true },
        ],
      },
    ],
    views: [{ name: 'active_users', query: 'return [];' }],
  },
  // A second db with the *same* view name. It is what makes the `dbName`
  // dependency of the open-state effect observable: the anchor key does not
  // change when only the db changes, so nothing else can trigger the reset.
  other: {
    name: 'other',
    description: 'Another db, same table and view names',
    tables: [
      {
        name: 'users',
        columns: [
          { id: 'userId', name: 'User ID', type: 'STRING', primary: true },
        ],
      },
    ],
    views: [{ name: 'active_users', query: 'return [];' }],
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
 * Never by accessible name: every entry carries `UserOutlined`, whose
 * `aria-label="user"` joins the name, so `Views` is announced as `user Views`.
 * `aria-expanded !== null` is what tells a SubMenu title apart from a plain
 * item — a table entry and `Create Table` have no such attribute.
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

  it('puts Create Table last, not first', () => {
    renderMenu();

    const items = screen.getAllByRole('menuitem');
    expect(items[items.length - 1].textContent).toMatch(CREATE_TABLE_NAME);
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

    renderMenu({ tableName: 'users' });
    expect(
      screen.getByRole('menuitem', { name: CREATE_TABLE_NAME })
    ).not.toHaveClass('ant-menu-item-selected');
  });

  it('has no action children: a table links straight to its rows', () => {
    renderMenu({ tableName: 'users' });

    expect(screen.getByRole('link', { name: 'users' })).toHaveAttribute(
      'href',
      '/iam/users/list'
    );
    // The five actions moved to the table page's tabs, so none of them is a
    // sidebar entry any more
    ['List', 'Create', 'Schema', 'Query', 'Insights'].forEach((action) => {
      expect(
        screen.queryByRole('link', { name: action })
      ).not.toBeInTheDocument();
    });
  });

  it('keeps the table selected whatever the action is', () => {
    // The sidebar no longer receives the action: a table is one entry, and the
    // action is a tab on the table page, so nothing here can depend on it.
    renderMenu({ tableName: 'users' });

    expect(menuItemLi(screen.getByRole('link', { name: 'users' }))).toHaveClass(
      'ant-menu-item-selected'
    );
  });

  it('selects nothing when the route names no table', () => {
    renderMenu();

    expect(
      menuItemLi(screen.getByRole('link', { name: 'users' }))
    ).not.toHaveClass('ant-menu-item-selected');
  });
});

describe('getAnchorOpenKey', () => {
  it('returns nothing when the route names no view', () => {
    expect(getAnchorOpenKey(undefined)).toBe('');
    // a table route opens nothing: tables are flat entries
    expect(getAnchorOpenKey('')).toBe('');
  });

  it('opens the Views group for a view route', () => {
    expect(getAnchorOpenKey('active_users')).toBe('views');
  });
});

describe('LeftSideMenu open state', () => {
  it('opens nothing on a db page', () => {
    renderMenu();

    expect(submenuTitle('Views')).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByRole('link', { name: 'active_users' })
    ).not.toBeInTheDocument();
  });

  it('opens the Views group on first mount when the route names a view', () => {
    renderMenu({ viewName: 'active_users' });

    expect(submenuTitle('Views')).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getByRole('link', { name: 'active_users' })
    ).toBeInTheDocument();
  });

  it('opens the group when the route changes after mount', () => {
    const { rerender } = renderMenu();

    expect(submenuTitle('Views')).toHaveAttribute('aria-expanded', 'false');

    rerender(menuTree({ viewName: 'active_users' }));

    expect(submenuTitle('Views')).toHaveAttribute('aria-expanded', 'true');
  });

  it('keeps a group opened by hand until the route moves', () => {
    const { rerender } = renderMenu();

    fireEvent.click(submenuTitle('Views'));
    expect(submenuTitle('Views')).toHaveAttribute('aria-expanded', 'true');

    // same anchor: the effect must not fire, so the hand-opened group survives
    rerender(menuTree({ tableName: 'users' }));
    expect(submenuTitle('Views')).toHaveAttribute('aria-expanded', 'true');

    // the route moves to a view: the group is open because the route says so
    rerender(menuTree({ viewName: 'active_users' }));
    expect(submenuTitle('Views')).toHaveAttribute('aria-expanded', 'true');

    // …and moving back to a table closes it again
    rerender(menuTree({ tableName: 'roles' }));
    expect(submenuTitle('Views')).toHaveAttribute('aria-expanded', 'false');
  });

  it('drops a hand-opened group when the db changes under the same view name', () => {
    const { rerender } = renderMenu();

    fireEvent.click(submenuTitle('Views'));
    expect(submenuTitle('Views')).toHaveAttribute('aria-expanded', 'true');

    // `anchorOpenKey` is still `''`, so `dbName` is the only dependency that can
    // fire here — this is the case that fails if it is ever dropped from the
    // effect's list as "unused by the body"
    rerender(menuTree({ dbName: 'other' }));

    expect(submenuTitle('Views')).toHaveAttribute('aria-expanded', 'false');
  });
});
