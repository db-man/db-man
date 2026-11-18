import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import type { types } from '@db-man/github';

import QueryPage from './index';
import { AppContext, AppContextProps } from '../../contexts/AppContext';
import CommonPageContext from '../../contexts/commonPage';
import { LS_QUERY_PAGE_SELECTED_TABLE_NAMES } from '../../constants';

/**
 * `setupTests` seeds `dbm_dbs_schema` in an older shape, so the schema cache is
 * supplied here. The selector reads it through the app context, exactly like the
 * real layout does (`layout/App.tsx` reads the same localStorage key).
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
  getViewsByDbName: () => [],
  getViewByDbNameViewName: () => null,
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
        <QueryPage />
      </CommonPageContext.Provider>
    </AppContext.Provider>,
  );
  return { githubDbV2 };
}

const storedSelection = () =>
  JSON.parse(
    localStorage.getItem(LS_QUERY_PAGE_SELECTED_TABLE_NAMES) || 'null',
  );

afterEach(() => {
  // `localStorage` is one module-scope mock shared by the whole file.
  localStorage.removeItem(LS_QUERY_PAGE_SELECTED_TABLE_NAMES);
});

describe('QueryPage table selection', () => {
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
    // The bug: a db-level value reached the fetch path as an `undefined` table
    // name, producing a request for `undefined.data.json`.
    githubDbV2.getTableRows.mock.calls.forEach((call) => {
      expect(call[1]).toBeTruthy();
    });

    // Migrated in storage, so the next reload no longer needs the expansion.
    expect(storedSelection()).toEqual(['iam/users', 'iam/roles']);

    // ...while the selector still shows the single collapsed `iam` tag: the
    // value is table-level, the display is `SHOW_PARENT`'s folded form.
    expect(screen.getByTitle('iam')).toBeInTheDocument();
  });

  it('asks for a selection instead of fetching when nothing is stored', () => {
    const { githubDbV2 } = renderPage();

    expect(
      screen.getByText('Please select at least one table.'),
    ).toBeInTheDocument();
    expect(githubDbV2.getTableRows).not.toHaveBeenCalled();
  });

  it('reports a db it cannot expand and leaves the stored value alone', () => {
    localStorage.setItem(
      LS_QUERY_PAGE_SELECTED_TABLE_NAMES,
      JSON.stringify(['nope']),
    );

    const { githubDbV2 } = renderPage();

    expect(screen.getByText(/Cannot resolve database/).textContent).toContain(
      'nope',
    );
    expect(githubDbV2.getTableRows).not.toHaveBeenCalled();
    // Not rewritten to `[]`: losing the user's selection is worse than retrying
    // once the schema is available.
    expect(storedSelection()).toEqual(['nope']);
  });

  it('names the table that failed and still loads the rest', async () => {
    localStorage.setItem(
      LS_QUERY_PAGE_SELECTED_TABLE_NAMES,
      JSON.stringify(['iam/users', 'iam/roles']),
    );

    const githubDbV2 = {
      getTableRows: jest.fn((dbName: string, tableName: string) =>
        tableName === 'roles'
          ? Promise.reject(new Error('Not Found'))
          : Promise.resolve({ content: [], sha: 'sha' }),
      ),
    };

    renderPage(githubDbV2);

    await waitFor(() => {
      expect(screen.getByText(/Failed to load table/)).toBeInTheDocument();
    });

    const errorText = screen.getByText(/Failed to load table/).textContent;
    expect(errorText).toContain('iam/roles');
    expect(errorText).not.toContain('iam/users');
    // `allSettled`, not `all`: the readable table was still requested.
    expect(githubDbV2.getTableRows).toHaveBeenCalledWith('iam', 'users');
  });
});
