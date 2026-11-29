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

// The state classes live on the `li` that wraps the entry.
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
    // Two entries: this page's list and the sidebar's — both go to the rows
    screen.getAllByRole('link', { name: 'users' }).forEach((link) => {
      expect(link).toHaveAttribute('href', '/iam/users/list');
    });
  });

  it('keeps Create Table off the db landing page when the db has tables', () => {
    renderAt('/iam');

    // Two buttons for one rare action would compete with the table list; the
    // sidebar's last item is where it lives now
    expect(
      screen.queryByRole('button', { name: /Create Table/ })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('menuitem', { name: /Create Table/ })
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

  it('highlights the table entry when its content link is clicked', async () => {
    // `/iam` → `/iam/users/list` only changes route params of the same matched
    // route, so `PageLayout` and the sidebar are not remounted. The table entry
    // is a plain item now: one click reaches the rows, with nothing to expand.
    renderAt('/iam');

    // The sidebar renders before the content, so its entry is the first match
    fireEvent.click(screen.getAllByRole('link', { name: 'users' })[0]);

    expect(await screen.findByText('DB TABLE PAGE STUB')).toBeInTheDocument();
    expect(
      menuItemLi(screen.getByRole('link', { name: 'users' }))
    ).toHaveClass('ant-menu-item-selected');
  });

  it('highlights the table entry on a direct load of /:dbName/:tableName', () => {
    renderAt('/iam/users');

    expect(
      menuItemLi(screen.getByRole('link', { name: 'users' }))
    ).toHaveClass('ant-menu-item-selected');
  });
});
