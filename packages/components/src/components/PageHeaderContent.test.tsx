import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import { types } from '@db-man/github';

import { PageHeaderContent, getSelectedNavKey } from './PageHeaderContent';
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

const renderAt = (path: string, params: { dbName?: string } = {}) =>
  render(
    <AppContext.Provider value={appContextValue}>
      <MemoryRouter initialEntries={[path]}>
        <PageHeaderContent params={params} />
      </MemoryRouter>
    </AppContext.Provider>
  );

describe('getSelectedNavKey', () => {
  it('maps each route to the nav item that owns it', () => {
    expect(getSelectedNavKey('/create-db', undefined)).toBe('create-db');
    expect(getSelectedNavKey('/query', undefined)).toBe('query');
    expect(getSelectedNavKey('/settings', undefined)).toBe('settings');
    expect(getSelectedNavKey('/iam/users/list', 'iam')).toBe('iam');
    expect(getSelectedNavKey('/_management/iam/create', 'iam')).toBe('iam');
    expect(getSelectedNavKey('/_views/iam/v1', 'iam')).toBe('iam');
    expect(getSelectedNavKey('/', undefined)).toBe('home');
    expect(getSelectedNavKey('/demos', undefined)).toBe('home');
  });
});

describe('PageHeaderContent', () => {
  it('highlights Create DB on /create-db', () => {
    renderAt('/create-db');

    expect(screen.getByRole('menuitem', { name: 'Create DB' })).toHaveClass(
      'ant-menu-item-selected'
    );
  });

  it('highlights the db and nothing else on a db page', () => {
    renderAt('/iam/users/list', { dbName: 'iam' });

    expect(screen.getByRole('menuitem', { name: /iam\(1\)/ })).toHaveClass(
      'ant-menu-item-selected'
    );
    expect(
      screen.getByRole('menuitem', { name: 'Create DB' })
    ).not.toHaveClass('ant-menu-item-selected');
  });

  it('puts Create DB next to the db entries, ahead of Query', () => {
    renderAt('/iam', { dbName: 'iam' });

    expect(screen.getAllByRole('menuitem').map((el) => el.textContent)).toEqual(
      ['Home', 'iam(1)', 'Create DB', 'Query', 'Settings']
    );
  });
});
