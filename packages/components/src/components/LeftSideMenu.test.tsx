import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import { types } from '@db-man/github';

import LeftSideMenu from './LeftSideMenu';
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
  getTablesByDbName: (dbName: string) => dbs[dbName]?.tables || [],
  getViewsByDbName: (dbName: string) => dbs[dbName]?.views || [],
  getViewByDbNameViewName: (dbName: string, viewName: string) =>
    dbs[dbName]?.views?.find(({ name }) => name === viewName) || null,
};

const renderMenu = (
  props: Partial<React.ComponentProps<typeof LeftSideMenu>> = {}
) =>
  render(
    <AppContext.Provider value={appContextValue}>
      <MemoryRouter>
        <LeftSideMenu dbName='iam' {...props} />
      </MemoryRouter>
    </AppContext.Provider>
  );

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
