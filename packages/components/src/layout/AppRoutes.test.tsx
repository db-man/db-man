import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { types } from '@db-man/github';

import AppRoutes from './AppRoutes';
import { AppContext, AppContextProps } from '../contexts/AppContext';

// The action-less table URL redirects to the list (docs/plans/
// 2026-11-19-home-page-catalogue.md D4), so a click from `/iam` now mounts
// `DbTablePage`, which wants a GitHub token and a network. Stub it.
//
// The factory returns a string rather than JSX on purpose: `jest.mock` calls are
// hoisted above the imports, so a factory that referenced the React binding
// would throw "Cannot access 'React' before initialization".
jest.mock('../pages/DbTablePage/DbTablePage', () => ({
  __esModule: true,
  default: () => 'DB TABLE PAGE STUB',
}));

// `PageLayout` calls `useAppContext()`, which throws when there is no provider.
// That is why rendering `<AppRoutes />` on its own used to fail, and why this
// test file was disabled. Always wrap it in `AppContext.Provider`.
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

const renderAt = (path: string) =>
  render(
    <AppContext.Provider value={appContextValue}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AppContext.Provider>
  );

// Every table SubMenu carries `UserOutlined`, whose `aria-label="user"` joins
// the accessible name, so `users` is announced as `user users` and an exact
// name match finds nothing. Locate by `textContent` instead, and use
// `aria-expanded` to tell a SubMenu title apart from a plain item.
const submenuTitle = (label: string) =>
  screen
    .getAllByRole('menuitem')
    .find(
      (e) => e.getAttribute('aria-expanded') !== null && e.textContent === label
    )!;

// The state classes live on the `li` that wraps the entry — for a SubMenu the
// `menuitem` is the title `div` inside that `li`, and no ARIA attribute reports
// "this group is current" (plan §1).
const menuItemLi = (el: HTMLElement) => {
  // eslint-disable-next-line testing-library/no-node-access
  return el.closest('li') as HTMLElement;
};

describe('AppRoutes', () => {
  it('renders the Settings page for "/settings"', () => {
    renderAt('/settings');

    expect(
      screen.getByRole('heading', { level: 1, name: 'Settings' })
    ).toBeInTheDocument();
  });

  it('renders the catalogue of what can be read at "/"', () => {
    renderAt('/');

    expect(screen.getByRole('heading', { name: 'iam' })).toBeInTheDocument();
    // One click to the rows: the catalogue links to the action, not the table.
    expect(screen.getByRole('link', { name: 'users' })).toHaveAttribute(
      'href',
      '/iam/users/list'
    );
  });

  it('renders "db not found" when the db has no schema', () => {
    renderAt('/foo');

    expect(screen.getByText(/db not found/i)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Go to Settings' })
    ).toBeInTheDocument();
  });

  it('lists the tables of the db when the route only has a dbName', () => {
    renderAt('/iam');

    expect(screen.getByText(/List of tables in DB/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'users' })).toBeInTheDocument();
  });

  it('offers Create Table on the db landing page', () => {
    renderAt('/iam');

    // The button carries `PlusOutlined`, whose aria-label joins the accessible
    // name, so the matcher is a regex (docs/plans/2026-11-18-create-entry-placement.md §4.2).
    expect(
      screen.getByRole('button', { name: /Create Table/ })
    ).toBeInTheDocument();
  });

  it('highlights the sidebar item on /_management/:dbName/create', () => {
    // The page body needs a GitHub token (`CommonPageWrapper`), the sidebar does
    // not — which is all this case needs: `useMatch` → prop → `selectedKeys`.
    renderAt('/_management/iam/create');

    expect(
      screen.getByRole('menuitem', { name: /Create Table/ })
    ).toHaveClass('ant-menu-item-selected');
  });

  it('opens and highlights the table group when its content link is clicked', async () => {
    // `/iam` → `/iam/users` only changes route params of the same matched
    // route, so `PageLayout` and the sidebar are not remounted and cannot
    // recompute a mount-time snapshot. This is the reported bug end to end.
    renderAt('/iam');

    fireEvent.click(screen.getByRole('link', { name: 'users' }));

    // The click lands on `/iam/users`, which has no action, so `Table.tsx`
    // redirects to the list. The transfer screen that used to be here is gone.
    expect(
      screen.queryByText(/List of actions in table/i)
    ).not.toBeInTheDocument();
    expect(await screen.findByText('DB TABLE PAGE STUB')).toBeInTheDocument();
    // waiting on the link rather than on a class: "the user can see it" is the
    // observable, and rc-menu registers paths in an effect after the render
    expect(
      await screen.findByRole('link', { name: 'List' })
    ).toBeInTheDocument();
    expect(submenuTitle('users')).toHaveAttribute('aria-expanded', 'true');
    expect(menuItemLi(submenuTitle('users'))).toHaveClass(
      'ant-menu-submenu-selected'
    );
  });

  it('opens and highlights the table group on a direct load of /:dbName/:tableName', () => {
    renderAt('/iam/users');

    expect(submenuTitle('users')).toHaveAttribute('aria-expanded', 'true');
    expect(menuItemLi(submenuTitle('users'))).toHaveClass(
      'ant-menu-submenu-selected'
    );
  });
});
