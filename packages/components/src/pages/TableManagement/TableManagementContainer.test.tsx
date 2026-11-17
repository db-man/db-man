import React from 'react';

import { GithubDbV2 } from '@db-man/github';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import CommonPageContext from '../../contexts/commonPage';
import TableManagementContainer from './TableManagementContainer';

/**
 * A slice of a real `dbcfg.json`: the columns carry `primary` / `ui:*` keys this
 * page has no cell for. Those keys are now preserved on save
 * (`docs/plans/2026-11-17-table-management-save-keeps-column-keys.md`), so an
 * unedited save yields an empty diff and never reaches the write — which is what
 * the second test below pins. The first test therefore deletes a column before
 * saving: that is what makes the save genuinely destructive, and the gate is
 * there to put that in front of a human.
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

    // Delete a column first: an unedited save is a no-op now, and this test is
    // about a write a human has to approve.
    fireEvent.click(
      (await screen.findAllByRole('button', { name: 'Delete' }))[0],
    );
    fireEvent.click(await screen.findByRole('button', { name: 'OK' }));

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

  it('writes nothing at all when nothing was changed', async () => {
    const { githubDbV2 } = renderContainer();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Save columns' }),
    );

    // The preserved `ui:*` keys are what makes this diff empty; before that fix
    // the same click asked the user to acknowledge deletions.
    expect(
      await screen.findByText('No changes, nothing committed.'),
    ).toBeInTheDocument();
    expect(githubDbV2.updateDatabaseSchema).not.toHaveBeenCalled();
  });
});
