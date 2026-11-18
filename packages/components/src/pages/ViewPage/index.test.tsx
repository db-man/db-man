import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { types } from '@db-man/github';

import ViewPage from './index';
import { AppContext, AppContextProps } from '../../contexts/AppContext';
import CommonPageContext from '../../contexts/commonPage';
import { LS_QUERY_PAGE_SELECTED_TABLE_NAMES } from '../../constants';

/**
 * The View page carries its own copy of the selector. This file exists so an
 * edit to one page cannot leave the other on the old behaviour — it is
 * deliberately the same case as the first one in `pages/Query/index.test.tsx`.
 */
const dbs = {
  iam: {
    name: 'iam',
    description: '',
    tables: [
      { name: 'users', columns: [] },
      { name: 'roles', columns: [] },
    ],
  },
} as unknown as types.DatabaseMap;

const view = {
  name: 'v1',
  description: '',
  query: 'return [];',
};

const appContext: AppContextProps = {
  dbs,
  setDbs: jest.fn(),
  getTablesByDbName: (dbName: string) => {
    const db = dbs[dbName];
    if (!db) {
      // Mirrors `layout/App.tsx`, which throws for a db it does not know.
      throw new Error(`Unknown db: ${dbName}`);
    }
    return db.tables;
  },
  getViewsByDbName: () => [view],
  getViewByDbNameViewName: () => view,
};

function makeGithubDbV2() {
  return {
    getTableRows: jest.fn((dbName: string, tableName: string) =>
      Promise.resolve({
        content: [{ db: dbName, table: tableName }],
        sha: 'sha',
      }),
    ),
  };
}

function renderPage(githubDbV2 = makeGithubDbV2()) {
  render(
    <AppContext.Provider value={appContext}>
      <CommonPageContext.Provider value={{ appModes: [], githubDbV2 } as any}>
        <MemoryRouter initialEntries={['/_views/iam/v1']}>
          <Routes>
            <Route path="/_views/:dbName/:viewName" element={<ViewPage />} />
          </Routes>
        </MemoryRouter>
      </CommonPageContext.Provider>
    </AppContext.Provider>,
  );
  return { githubDbV2 };
}

afterEach(() => {
  // `localStorage` is one module-scope mock shared by the whole file.
  localStorage.removeItem(LS_QUERY_PAGE_SELECTED_TABLE_NAMES);
});

describe('ViewPage table selection', () => {
  it('loads the tables of a db-level value stored by an older version', async () => {
    localStorage.setItem(
      LS_QUERY_PAGE_SELECTED_TABLE_NAMES,
      JSON.stringify(['iam']),
    );

    const { githubDbV2 } = renderPage();

    await waitFor(() => {
      expect(githubDbV2.getTableRows).toHaveBeenCalledTimes(2);
    });
    expect(githubDbV2.getTableRows).toHaveBeenCalledWith('iam', 'users');
    expect(githubDbV2.getTableRows).toHaveBeenCalledWith('iam', 'roles');
    githubDbV2.getTableRows.mock.calls.forEach((call) => {
      expect(call[1]).toBeTruthy();
    });

    expect(
      JSON.parse(
        localStorage.getItem(LS_QUERY_PAGE_SELECTED_TABLE_NAMES) || 'null',
      ),
    ).toEqual(['iam/users', 'iam/roles']);

    expect(screen.getByTitle('iam')).toBeInTheDocument();
  });
});
