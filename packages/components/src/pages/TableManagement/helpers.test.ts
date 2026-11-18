import { types } from '@db-man/github';

import { TableRowType } from '../../components/EditableTable';
import { decodeProp, encodeProp, mergeColumns } from './helpers';

type ColumnFixture = Record<string, unknown>;

/**
 * A slice of the live `db-man/split-table-db` `iam/dbcfg.json` — values copied
 * verbatim, including the handlebars templates. The point of the fixture is the
 * keys this page has no cell for: `ui:*`, `referenceTable`, and `type:listPage`
 * in both of its shapes (`"HIDE"` and `["Link", "{...}"]`).
 */
const buildColumns = (): ColumnFixture[] => [
  {
    id: 'userId',
    name: 'User ID',
    type: 'NUMBER',
    primary: true,
    description: 'An unique user ID',
    'ui:listPage:isFilter': true,
    'ui:listPage:randomView': [
      'ImageLink',
      '{"url":"{{record.photos.[0]}}","imgSrc":"{{record.photos.[0]}}"}',
    ],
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
    id: 'personal_website_url',
    name: 'Personal Website URL',
    type: 'STRING',
    'type:listPage': [
      'Link',
      '{"href":"{{{record.personal_website_url}}}","text":"{{record.personal_website_name}}"}',
    ],
  },
  {
    id: 'notes',
    name: 'Notes',
    type: 'STRING',
    'type:createUpdatePage': 'TextArea',
    'type:listPage': 'HIDE',
  },
];

/** Exactly what the component hands to `EditableTable` (`convertDbColumnToTableRowType`). */
const toRows = (columns: ColumnFixture[]): TableRowType[] =>
  columns.map((column) => ({
    id: column.id as string,
    name: column.name as string,
    type: column.type as string,
    primary: column.primary as boolean | undefined,
    description: column.description as string | undefined,
    // The two extended keys that got a cell of their own; `encodeProp` is the
    // same function the component calls, so this copy cannot drift.
    'type:createUpdatePage': encodeProp(column['type:createUpdatePage']),
    'type:listPage': encodeProp(column['type:listPage']),
  }));

const merge = (
  columns: ColumnFixture[],
  rows: TableRowType[]
): ColumnFixture[] =>
  mergeColumns(
    columns as unknown as types.DbColumn[],
    rows
  ) as unknown as ColumnFixture[];

describe('mergeColumns', () => {
  it('leaves an unedited save byte-identical', () => {
    const columns = buildColumns();

    expect(JSON.stringify(merge(columns, toRows(columns)))).toBe(
      JSON.stringify(columns)
    );
  });

  it('changes only the edited field and keeps the key order', () => {
    const columns = buildColumns();
    const rows = toRows(columns);
    rows[1].name = 'Role';

    const merged = merge(columns, rows);

    expect(merged[1].name).toBe('Role');
    expect(Object.keys(merged[1])).toEqual(Object.keys(columns[1]));
    expect(merged[0]).toEqual(columns[0]);
    expect(merged[2]).toEqual(columns[2]);
    expect(merged[3]).toEqual(columns[3]);
  });

  it('keeps every property the table has no cell for', () => {
    const columns = buildColumns();
    const merged = merge(columns, toRows(columns));

    expect(merged[0]['ui:listPage:isFilter']).toBe(true);
    expect(merged[1].referenceTable).toBe('roles');
    expect(merged[1]['ui:createUpdatePage:enum']).toEqual([
      'maintainer',
      'developer',
    ]);
    expect(merged[3]['type:createUpdatePage']).toBe('TextArea');
    expect(merged[3]['type:listPage']).toBe('HIDE');
  });

  it('round-trips an array-valued type:listPage verbatim', () => {
    const columns = buildColumns();
    const merged = merge(columns, toRows(columns));

    expect(merged[2]['type:listPage']).toEqual(columns[2]['type:listPage']);
    expect(merged[0]['ui:listPage:randomView']).toEqual(
      columns[0]['ui:listPage:randomView']
    );
  });

  it('removes description when the cell is cleared', () => {
    const columns = buildColumns();
    const rows = toRows(columns);
    rows[0].description = '';

    const merged = merge(columns, rows);

    expect('description' in merged[0]).toBe(false);
    expect(JSON.stringify(merged[0])).not.toContain('description');
  });

  it('does not invent a description for a column that never had one', () => {
    const columns: ColumnFixture[] = [
      { id: 'age', name: 'Age', type: 'NUMBER' },
    ];
    const rows = toRows(columns); // description: undefined

    expect('description' in merge(columns, rows)[0]).toBe(false);

    rows[0].description = ''; // what an empty cell yields
    expect('description' in merge(columns, rows)[0]).toBe(false);
  });

  it('never writes primary: false onto a column that had no primary', () => {
    const columns = buildColumns();
    const rows = toRows(columns);
    rows[1].primary = false; // what the unchecked checkbox yields while editing

    expect('primary' in merge(columns, rows)[1]).toBe(false);
  });

  it('removes primary when it is un-checked', () => {
    const columns = buildColumns();
    const rows = toRows(columns);
    rows[0].primary = false;

    expect('primary' in merge(columns, rows)[0]).toBe(false);
  });

  it('gives a new row nothing but its own fields', () => {
    const merged = merge(buildColumns(), [
      {
        id: 'brandNew',
        name: 'Brand New',
        type: 'STRING',
        primary: false,
        description: '',
      },
    ]);

    expect(Object.keys(merged[0])).toEqual(['id', 'name', 'type']);
  });

  it('drops only the deleted column', () => {
    const columns = buildColumns();
    const rows = toRows(columns).filter((row) => row.id !== 'roleCode');

    const merged = merge(columns, rows);

    expect(merged.map((column) => column.id)).toEqual([
      'userId',
      'personal_website_url',
      'notes',
    ]);
    expect(merged[1]['type:listPage']).toEqual(columns[2]['type:listPage']);
  });

  it('does not mutate the columns it was given', () => {
    const columns = buildColumns();
    const before = JSON.stringify(columns);
    const rows = toRows(columns);
    rows[0].name = 'Renamed';
    rows[0].description = '';

    const merged = merge(columns, rows);

    expect(JSON.stringify(columns)).toBe(before);
    expect(merged[0]).not.toBe(columns[0]);
  });

  it('writes the two editable props back as strings', () => {
    const columns = buildColumns();
    const rows = toRows(columns);
    // `userId` had neither key; a string typed into a cell stays a string.
    rows[0]['type:createUpdatePage'] = 'TextArea';
    rows[0]['type:listPage'] = 'HIDE';

    const merged = merge(columns, rows);

    expect(merged[0]['type:createUpdatePage']).toBe('TextArea');
    expect(merged[0]['type:listPage']).toBe('HIDE');
  });

  it('removes both props when their cells are cleared', () => {
    const columns = buildColumns();
    const rows = toRows(columns);
    rows[3]['type:createUpdatePage'] = ''; // `notes` had TextArea
    rows[3]['type:listPage'] = ''; // ... and HIDE

    const merged = merge(columns, rows);

    expect('type:createUpdatePage' in merged[3]).toBe(false);
    expect('type:listPage' in merged[3]).toBe(false);
  });

  it('parses an edited array cell into an array', () => {
    const columns = buildColumns();
    const rows = toRows(columns);
    // `personal_website_url` already held an array, so parse is allowed here.
    rows[2]['type:listPage'] = '["Link","{\\"href\\":\\"x\\"}"]';

    expect(merge(columns, rows)[2]['type:listPage']).toEqual([
      'Link',
      '{"href":"x"}',
    ]);
  });

  it('writes a non-JSON edit on an array column as a string', () => {
    const columns = buildColumns();
    const rows = toRows(columns);
    rows[2]['type:listPage'] = 'HIDEE'; // neither parseable nor the original

    expect(merge(columns, rows)[2]['type:listPage']).toBe('HIDEE');
  });

  it('never turns a string column into an array, edited or not', () => {
    const columns: ColumnFixture[] = [
      { id: 'notes', name: 'Notes', type: 'STRING', 'type:listPage': '["a"]' },
    ];
    const rows = toRows(columns);

    // Untouched: the string that looks like JSON must stay a string.
    expect(merge(columns, rows)[0]['type:listPage']).toBe('["a"]');

    // Edited to another JSON-looking string: still a string.
    rows[0]['type:listPage'] = '["b"]';
    expect(merge(columns, rows)[0]['type:listPage']).toBe('["b"]');
  });

  it('gives a new row the typed props as plain strings', () => {
    const merged = merge(buildColumns(), [
      {
        id: 'brandNew',
        name: 'Brand New',
        type: 'STRING',
        primary: false,
        description: '',
        'type:createUpdatePage': '["x"]', // looks like JSON, but the column is new
        'type:listPage': 'HIDE',
      },
    ]);

    expect(merged[0]['type:createUpdatePage']).toBe('["x"]');
    expect(merged[0]['type:listPage']).toBe('HIDE');
  });

  it('round-trips encodeProp/decodeProp for every fixture value', () => {
    buildColumns().forEach((column) => {
      ['type:createUpdatePage', 'type:listPage'].forEach((key) => {
        const value = column[key];
        expect(decodeProp(encodeProp(value), value)).toEqual(value);
      });
    });
  });

  it('encodes an array as JSON text and a string as itself', () => {
    expect(encodeProp(['ImageLinks', '{"imgs":[]}'])).toBe(
      '["ImageLinks","{\\"imgs\\":[]}"]'
    );
    expect(encodeProp('HIDE')).toBe('HIDE');
    expect(encodeProp(undefined)).toBe('');
  });
});
