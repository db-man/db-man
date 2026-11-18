import { useState } from 'react';

import { types } from '@db-man/github';
import { Button, Tabs } from 'antd';

import EditableTable, {
  isEditingType,
  editableTableColumnType,
  TableRowType,
} from '../../components/EditableTable';
import { obj2str } from '../../components/EditorBody/helpers';
import JsonEditor from '../../components/JsonEditor';
import * as constants from '../../constants';
import { encodeProp, mergeColumns } from './helpers';

// Type 'DbColumn[]' is not assignable to type 'TableRowType[]'.
const convertDbColumnToTableRowType = (
  columns: types.DbColumn[],
): TableRowType[] => {
  return columns.map((column) => {
    // `types.DbColumn` (from @db-man/github) does not declare these two keys;
    // they are this package's extension, see `src/types/DbColumn.ts`.
    const props = column as unknown as Record<string, unknown>;
    return {
      id: column.id,
      name: column.name,
      type: column.type,
      primary: column.primary,
      description: column.description,
      [constants.TYPE_CREATE_UPDATE_PAGE]: encodeProp(
        props[constants.TYPE_CREATE_UPDATE_PAGE],
      ),
      [constants.TYPE_LIST_PAGE]: encodeProp(props[constants.TYPE_LIST_PAGE]),
    };
  });
};

// TODO: should merge with the columns in SchemaPage (DbTablePage/SchemaPage.tsx)
const dbTableColumns = [
  {
    title: 'id',
    dataIndex: 'id',
    editable: true,
    'form:required': true,
  },
  {
    title: 'name',
    dataIndex: 'name',
    editable: true,
    'form:required': true,
  },
  {
    title: 'type',
    dataIndex: 'type',
    editable: true,
    'form:required': true,
    'ui:type': 'select',
    'ui:options': [
      // one of DbColumnType in @db-man/github
      { label: 'STRING', value: 'STRING' },
      { label: 'STRING_ARRAY', value: 'STRING_ARRAY' },
      { label: 'NUMBER', value: 'NUMBER' },
      { label: 'BOOL', value: 'BOOL' },
    ],
  },
  {
    title: 'primary',
    dataIndex: 'primary',
    editable: true,
    'form:valueType': 'boolean',
    'ui:type': 'checkbox',
  },
  {
    title: 'description',
    dataIndex: 'description',
    editable: true,
  },
  {
    // Rendered by the Create/Update page. `'HIDE'` hides the field there.
    title: constants.TYPE_CREATE_UPDATE_PAGE,
    dataIndex: constants.TYPE_CREATE_UPDATE_PAGE,
    editable: true,
    width: '220px',
  },
  {
    // Rendered by the List page. Either a render name / `[name, tpl]` pair, which
    // is shown as JSON text, or `'HIDE'`.
    title: constants.TYPE_LIST_PAGE,
    dataIndex: constants.TYPE_LIST_PAGE,
    editable: true,
    width: '220px',
  },
];

/**
 * Create new columns for an existing table (manage the table schema)
 */
const TableManagementEditableTable = ({
  isLoading,
  defaultTableSchema,
  onUpdateTableSchema,
}: {
  isLoading: boolean;
  defaultTableSchema: types.DbTable;
  // When table state changes, callback to parent component to send http request.
  onUpdateTableSchema: (tableSchema: types.DbTable) => void;
}) => {
  const [jsonStr, setJsonStr] = useState(obj2str(defaultTableSchema));

  const handleTableDataSave = (tableData: TableRowType[]) => {
    setJsonStr(obj2str(tableData));
  };

  const getColumns = (
    operationColumn: editableTableColumnType,
    isEditing: isEditingType,
  ) => {
    const columns = [...dbTableColumns, operationColumn];

    const mergedColumns = columns.map((col) => {
      if (!col.editable) {
        return col;
      }

      return {
        ...col,
        onCell: (record: TableRowType) => ({
          record,
          dataIndex: col.dataIndex,
          title: col.title,
          editing: isEditing(record),
          'ui:type': col['ui:type'],
          'ui:options': col['ui:options'],
          'form:required': col['form:required'],
          'form:valueType': col['form:valueType'],
        }),
      };
    });

    return mergedColumns;
  };

  const getFooter = (tableData: TableRowType[]) => {
    const handleSaveColumns = () => {
      onUpdateTableSchema({
        ...defaultTableSchema,
        // Backfill onto the original columns: this page only edits 5 fields, and
        // rebuilding the columns from the rows would drop every other property.
        columns: mergeColumns(defaultTableSchema.columns, tableData),
      });
    };
    return (
      <div>
        <Button type="primary" disabled={isLoading} onClick={handleSaveColumns}>
          Save columns
        </Button>
      </div>
    );
  };

  const tabsItems = [
    {
      label: 'Table',
      key: 'table',
      children: (
        <EditableTable
          rowKey="id"
          loading={isLoading}
          columns={dbTableColumns}
          getColumns={getColumns}
          defaultData={convertDbColumnToTableRowType(
            defaultTableSchema.columns,
          )}
          onSaveTableData={handleTableDataSave}
          getFooter={getFooter}
        />
      ),
    },
    {
      label: 'JSON',
      key: 'json',
      children: (
        <JsonEditor
          value={jsonStr}
          onTextAreaChange={setJsonStr}
          onJsonObjectChange={() => {
            // TODO: When JSON editor value changes and value is a valid JSON object, send http request to update table schema.
            alert('Not implemented');
          }}
          onSave={() => {
            // TODO: When press 's' key in JSON editor, send http request to update table schema.
            alert('Not implemented');
          }}
        />
      ),
    },
  ];

  return (
    <>
      <Tabs defaultActiveKey="table" items={tabsItems} />
    </>
  );
};

export default TableManagementEditableTable;
