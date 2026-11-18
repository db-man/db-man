import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, within } from '@testing-library/react';
import { types } from '@db-man/github';

import Home from '.';
import { AppContext, AppContextProps } from '../../contexts/AppContext';

// Twelve columns, so the fallback line is the count rather than a coincidence
// with the one-column case. The annotation is what narrows `type: 'STRING'` to
// `DbColumnType`; without it TS widens it to `string` and the fixture fails.
const manyColumns: types.DbColumn[] = Array.from({ length: 12 }, (_, i) => ({
  id: `c${i}`,
  name: `C${i}`,
  type: 'STRING',
}));

// Two dbs on purpose: the whole point of the catalogue is that it holds more
// than one db, and a one-db fixture cannot tell a group from a page.
// `shop` deliberately has **no `views` key** (`DatabaseSchema.views` is
// optional) and **no table description** — the two optional fields that must
// not throw and must fall back.
const dbs: types.DatabaseMap = {
  iam: {
    name: 'iam',
    description: 'Identity and access management',
    views: [
      { name: 'role_count', description: 'Users per role', query: 'return []' },
    ],
    tables: [
      { name: 'users', description: 'People', columns: manyColumns },
      { name: 'roles', columns: [] },
    ],
  },
  shop: {
    name: 'shop',
    description: '',
    tables: [{ name: 'orders', columns: manyColumns.slice(0, 1) }],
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

const renderHome = (dbsFixture: types.DatabaseMap = dbs) => {
  const value: AppContextProps = {
    ...appContextValue,
    dbs: dbsFixture,
    getTablesByDbName: (dbName: string) => dbsFixture[dbName]?.tables || [],
    getViewsByDbName: (dbName: string) => dbsFixture[dbName]?.views || [],
  };
  return render(
    <AppContext.Provider value={value}>
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    </AppContext.Provider>
  );
};

// Scoped to one db's `<section>`: the action strip at the bottom is also a list
// of links, and asserting on the whole document would mix the two.
const sectionOf = (dbName: string) => {
  // eslint-disable-next-line testing-library/no-node-access
  return screen.getByRole('heading', { name: dbName }).closest('section')!;
};

const hrefsIn = (el: HTMLElement) =>
  within(el)
    .getAllByRole('link')
    .map((link) => link.getAttribute('href'));

describe('Home', () => {
  it('renders one heading per db, in the order the snapshot lists them', () => {
    renderHome();

    const headings = screen
      .getAllByRole('heading', { level: 4 })
      .map((h) => h.textContent);
    expect(headings).toEqual(['iam', 'shop']);
  });

  it('puts views before tables inside a group and links each to where the data is', () => {
    renderHome();

    // Document order is the observable: "views come first" is not satisfied by
    // both being present.
    expect(hrefsIn(sectionOf('iam'))).toEqual([
      '/_views/iam/role_count',
      '/iam/users/list',
      '/iam/roles/list',
    ]);
  });

  it('renders a db that has no `views` key without throwing', () => {
    renderHome();

    expect(hrefsIn(sectionOf('shop'))).toEqual(['/shop/orders/list']);
  });

  it('uses the description as the secondary line and falls back to the column count', () => {
    renderHome();

    const iam = sectionOf('iam');
    expect(within(iam).getByText('Users per role')).toBeInTheDocument();
    expect(within(iam).getByText('People')).toBeInTheDocument();
    // `roles` has no description and no columns
    expect(within(iam).getByText('no columns')).toBeInTheDocument();
    // `orders` has no description; one column is singular
    expect(within(sectionOf('shop')).getByText('1 column')).toBeInTheDocument();
  });

  it('counts the columns when the table has many and no description', () => {
    renderHome({
      shop: {
        name: 'shop',
        description: '',
        tables: [{ name: 'orders', columns: manyColumns }],
      },
    });

    expect(screen.getByText('12 columns')).toBeInTheDocument();
  });

  it('shows the onboarding text and no db group when the snapshot is empty', () => {
    renderHome({});

    expect(screen.getByText('No database yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create DB' })).toBeInTheDocument();
    // The onboarding title is itself an `h4`, so "no group heading" has to mean
    // "that is the only one" rather than "there are none".
    expect(
      screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)
    ).toEqual(['No database yet']);
  });

  it('renders a db that has neither tables nor views', () => {
    renderHome({
      lonely: { name: 'lonely', description: 'A db with nothing in it', tables: [] },
    });

    expect(
      screen.getByText('This db has no tables or views yet.')
    ).toBeInTheDocument();
  });
});
