import React from 'react';

import { GithubDbV2 } from '@db-man/github';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import CommonPageContext from '../../contexts/commonPage';
import TableManagementContainer from './TableManagementContainer';

/**
 * A slice of a real `dbcfg.json`: the columns carry `ui:*` keys that this page
 * cannot edit and — as of `2026-11-17-table-management-save-drops-column-keys.md`
 * — does not preserve either. That is why a click on Save produces a non-empty
 * diff even without editing anything; once that bug is fixed this fixture will
 * yield an empty diff and the test below has to edit a cell first.
 */
const buildDbSchemaFixture = () => ({
  name: 'iam',
  description: 'iam db',
  tables: [
    {
      name: 'users',
      description: 'users table',
      columns: [
        {
          id: 'userId',
          name: 'User ID',
          type: 'NUMBER',
          primary: true,
          'ui:listPage:isFilter': true,
        },
        { id: 'name', name: 'Name', type: 'STRING' },
      ],
    },
  ],
});

const renderContainer = () => {
  const githubDbV2 = {
    getDbTablesSchemaV2: jest
      .fn()
      .mockResolvedValue({ obj: buildDbSchemaFixture(), sha: 'schema-sha' }),
    getDbConfigPath: jest.fn(() => 'db_files_dir/iam/dbcfg.json'),
    updateDatabaseSchema: jest
      .fn()
      .mockResolvedValue({ commit: { html_url: 'https://example.com/commit/1' } }),
  };

  render(
    <CommonPageContext.Provider
      value={{
        appModes: [],
        githubDbV2: githubDbV2 as unknown as GithubDbV2,
      }}
    >
      <TableManagementContainer dbName="iam" tableName="users" />
    </CommonPageContext.Provider>,
  );

  return { githubDbV2 };
};

describe('TableManagementContainer', () => {
  it('does not write dbcfg.json before the diff is confirmed', async () => {
    const { githubDbV2 } = renderContainer();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Save columns' }),
    );

    // The gate is up: the dialog names the file and lists what would be lost.
    expect(await screen.findByText('Save table schema')).toBeInTheDocument();
    expect(screen.getByText('db_files_dir/iam/dbcfg.json')).toBeInTheDocument();
    expect(screen.getByText(/This save will delete/)).toBeInTheDocument();
    expect(githubDbV2.updateDatabaseSchema).not.toHaveBeenCalled();

    const confirmButton = screen.getByRole('button', {
      name: 'Confirm & commit',
    });
    expect(confirmButton).toBeDisabled();

    fireEvent.click(
      screen.getByRole('checkbox', {
        name: 'I understand these properties will be deleted.',
      }),
    );
    expect(confirmButton).toBeEnabled();
    fireEvent.click(confirmButton);

    await waitFor(() => {
      expect(githubDbV2.updateDatabaseSchema).toHaveBeenCalledTimes(1);
    });
    const [newDbSchema, sha] = githubDbV2.updateDatabaseSchema.mock.calls[0];
    expect(sha).toEqual('schema-sha');
    expect(newDbSchema.tables).toHaveLength(1);
  });
});
