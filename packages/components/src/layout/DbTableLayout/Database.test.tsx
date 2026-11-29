import React from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { types } from '@db-man/github';

import Database from './Database';
import { AppContext, AppContextProps } from '../../contexts/AppContext';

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
  empty: {
    name: 'empty',
    description: 'A db with no tables',
    tables: [],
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

// A sentinel route stands in for the create-table page: the button navigates
// through `useNavigate`, so there is no href to assert (plan §4.6).
const renderAt = (path: string) =>
  render(
    <AppContext.Provider value={appContextValue}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path='/_management/:dbName/create'
            element={<div>CREATE TABLE TARGET</div>}
          />
          <Route path='/:dbName' element={<Database />} />
        </Routes>
      </MemoryRouter>
    </AppContext.Provider>
  );

describe('Database', () => {
  it('offers no Create Table button when the db already has tables', () => {
    renderAt('/iam');

    // The sidebar's last item is the same action now (D5), and two buttons for
    // one rare action would compete with the table list for the eye
    expect(
      screen.queryByRole('button', { name: /Create Table/ })
    ).not.toBeInTheDocument();
    expect(screen.getByText(/List of tables in DB/i)).toBeInTheDocument();
  });

  it('links a table straight to its rows instead of to the redirecting URL', () => {
    renderAt('/iam');

    expect(screen.getByRole('link', { name: 'users' })).toHaveAttribute(
      'href',
      '/iam/users/list'
    );
  });

  it('offers the same action for a db with no tables', () => {
    renderAt('/empty');

    expect(screen.getByText('This db has no tables yet.')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Create Table/ })
    ).toBeInTheDocument();
    expect(screen.queryByText(/List of tables in DB/i)).not.toBeInTheDocument();

    // …and it goes where it says it does
    fireEvent.click(screen.getByRole('button', { name: /Create Table/ }));
    expect(screen.getByText('CREATE TABLE TARGET')).toBeInTheDocument();
  });
});
