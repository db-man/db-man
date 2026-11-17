import { types } from '@db-man/github';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import TableManagementEditableTable from './TableManagementEditableTable';

/**
 * The `users` table from the live `db-man/split-table-db` `iam/dbcfg.json`,
 * trimmed to the columns that matter here. Every column but `age` carries
 * properties this page cannot display.
 */
const buildTable = () => ({
  name: 'users',
  description: 'users table',
  large: true,
  columns: [
    {
      id: 'userId',
      name: 'User ID',
      type: 'NUMBER',
      primary: true,
      description: 'An unique user ID',
      'ui:listPage:isFilter': true,
      'ui:listPage:randomView': ['ImageLink', '{"url":"..."}'],
    },
    {
      id: 'roleCode',
      name: 'Role Code',
      type: 'STRING',
      description: 'The role code of the user',
      referenceTable: 'roles',
      'ui:createUpdatePage:enum': ['maintainer', 'developer'],
    },
    {
      id: 'photos',
      name: 'Photos',
      type: 'STRING_ARRAY',
      description: 'The photos of the user',
      'type:listPage': ['ImageLinks', '{"imgs":[]}'],
      'type:createUpdatePage': 'MultiLineInputBox',
    },
  ],
});

const renderTable = () => {
  const table = buildTable();
  const onUpdateTableSchema = jest.fn();

  render(
    <TableManagementEditableTable
      isLoading={false}
      defaultTableSchema={table as unknown as types.DbTable}
      onUpdateTableSchema={onUpdateTableSchema}
    />
  );

  return { table, onUpdateTableSchema };
};

const saveColumns = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Save columns' }));

const sentColumns = (onUpdateTableSchema: jest.Mock) =>
  (onUpdateTableSchema.mock.calls[0][0] as types.DbTable).columns;

describe('TableManagementEditableTable', () => {
  it('saves the columns untouched when nothing was edited', () => {
    const { table, onUpdateTableSchema } = renderTable();

    saveColumns();

    // The bug this pins: before the fix, this click dropped every `ui:*`,
    // `referenceTable` and `type:*` key.
    expect(JSON.stringify(sentColumns(onUpdateTableSchema))).toBe(
      JSON.stringify(table.columns)
    );
  });

  it('keeps the table-level keys outside columns', () => {
    const { onUpdateTableSchema } = renderTable();

    saveColumns();

    const sent = onUpdateTableSchema.mock.calls[0][0] as types.DbTable;
    expect(sent.name).toBe('users');
    expect(sent.description).toBe('users table');
    expect(sent.large).toBe(true);
  });

  it('keeps the extended properties of the row it just edited', async () => {
    const { table, onUpdateTableSchema } = renderTable();

    fireEvent.click(screen.getAllByText('Edit')[1]); // roleCode
    fireEvent.change(screen.getByDisplayValue('Role Code'), {
      target: { value: 'Role' },
    });
    // The row's Save is `await form.validateFields()`, so wait for it to land.
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() =>
      expect(screen.queryByText('Save')).not.toBeInTheDocument()
    );

    saveColumns();

    const columns = sentColumns(onUpdateTableSchema) as unknown as Record<
      string,
      unknown
    >[];
    expect(columns[1].name).toBe('Role');
    expect(columns[1].referenceTable).toBe('roles');
    expect(columns[1]['ui:createUpdatePage:enum']).toEqual([
      'maintainer',
      'developer',
    ]);
    expect(JSON.stringify(columns[0])).toBe(JSON.stringify(table.columns[0]));
    expect(JSON.stringify(columns[2])).toBe(JSON.stringify(table.columns[2]));
  });
});
