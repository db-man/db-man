import React, { useContext, useEffect } from 'react';

import { Row, Col, Typography, TreeSelect, Table } from 'antd';

import { RowType } from '../../types/Data';
import { useAppContext } from '../../contexts/AppContext';
import CommonPageContext from '../../contexts/commonPage';
import ReactSimpleCodeEditor from '../../components/ReactSimpleCodeEditor';
import {
  expandDbTableNames,
  readSelectedTableNames,
  writeSelectedTableNames,
} from '../../utils';
import DrawerButton from '../../components/DrawerButton';

// Use `Typography` so can apply dark theme to text
const { Text } = Typography;
const { SHOW_PARENT } = TreeSelect;

const sampleCode = `
const rolesUserCountRow = tablesRows['iam/roles'].map((role) => {
  const users = tablesRows['iam/users'].filter((user) => user.roleCode === role.code);
  return {
    role_code: role.code,
    user_count: users.length,
  };
});
console.log('rolesUserCountRow:', rolesUserCountRow);
return rolesUserCountRow;
`;

const getColumns = (obj: any) => {
  // When code box is empty, `obj` is undefined
  if (!obj || obj.length === 0) {
    return [];
  }
  return Object.keys(obj[0] || {}).map((key) => ({
    title: key,
    dataIndex: key,
    key,
  }));
};

export default function QueryPage() {
  const { dbs, getTablesByDbName } = useAppContext();
  const { githubDbV2 } = useContext(CommonPageContext);

  // `dbs` is read synchronously from localStorage (`layout/App.tsx`), so the
  // stored selection can be expanded during the first render. `initial` also
  // keeps the raw stored value around for the migration effect below.
  const [initial] = React.useState(() => {
    const stored = readSelectedTableNames();
    return { stored, ...expandDbTableNames(stored, dbs) };
  });
  const [selectedDbTableNames, setSelectedDbTableNames] = React.useState<
    string[]
  >(initial.tableNames);
  const [unresolvedDbs, setUnresolvedDbs] = React.useState<string[]>(
    initial.unresolved,
  );
  const [loadError, setLoadError] = React.useState('');
  const [code, setCode] = React.useState('return [];');
  const [result, setResult] = React.useState<{ obj: any; err: string }>({
    obj: [],
    err: '',
  });
  // tablesRows={iam:[...], roles:[...]}
  const [tablesRows, setTablesRows] = React.useState<{
    [key: string]: RowType;
  }>({});

  const treeData = Object.keys(dbs || {}).map((dbName) => ({
    // `title` is what the dropdown row renders, `label` is what a tag renders
    // (`treeNodeLabelProp`), so a tag reads `iam / users` instead of `users`
    title: dbName,
    label: dbName,
    value: dbName,
    key: dbName,
    children: getTablesByDbName(dbName).map((table) => ({
      title: table.name,
      label: `${dbName} / ${table.name}`,
      value: `${dbName}/${table.name}`,
      key: `${dbName}/${table.name}`,
    })),
  }));

  // Migrate the value already in the browser: `['iam']` → `['iam/users', ...]`.
  // Skipped while anything is unresolved, otherwise an empty or stale `dbs`
  // cache would rewrite the stored selection into `[]`.
  useEffect(() => {
    if (initial.unresolved.length > 0) {
      return;
    }
    if (
      JSON.stringify(initial.stored) === JSON.stringify(initial.tableNames)
    ) {
      return;
    }
    writeSelectedTableNames(initial.tableNames);
    // Mount only: this reads the mount-time values on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!githubDbV2 || selectedDbTableNames.length === 0) {
      setTablesRows({});
      setLoadError('');
      return;
    }

    let cancelled = false;

    // `allSettled`: one table that 404s (deleted, renamed) must not blank out
    // the tables that loaded fine.
    Promise.allSettled(
      selectedDbTableNames.map((dbTableName) => {
        const [dbName, tableName] = dbTableName.split('/');
        return githubDbV2.getTableRows(dbName, tableName);
      }),
    ).then((results) => {
      if (cancelled) {
        return;
      }

      // Rebuild instead of merging: a deselected table must stop being
      // queryable.
      const rows: { [key: string]: RowType } = {};
      const failures: string[] = [];

      results.forEach((result, index) => {
        // `allSettled` keeps the input order, so the index identifies the name
        // even for a rejected entry.
        const dbTableName = selectedDbTableNames[index];
        if (result.status === 'fulfilled') {
          rows[dbTableName] = result.value.content;
        } else {
          const reason =
            result.reason instanceof Error
              ? result.reason.message
              : String(result.reason);
          failures.push(`${dbTableName} (${reason})`);
        }
      });

      setTablesRows(rows);
      setLoadError(
        failures.length > 0
          ? `Failed to load table(s): ${failures.join(', ')}`
          : '',
      );
    });

    return () => {
      cancelled = true;
    };
  }, [githubDbV2, selectedDbTableNames]);

  useEffect(() => {
    try {
      // eslint-disable-next-line no-new-func
      const fn = Function('tablesRows', code);
      const outputRows = fn(tablesRows);
      // if outputRows is not an array, then print error
      if (!Array.isArray(outputRows)) {
        setResult({ obj: outputRows, err: 'Output is not an array!' });
        return;
      }
      setResult({ obj: outputRows, err: '' });
    } catch (err: any) {
      // console.log('[ERROR] Failed to eval function!');

      setResult({ obj: [], err: err.message });
    }
  }, [tablesRows, code]);

  const handleSelectedTableNamesChange = (newValue: string[]) => {
    // newValue can be ['iam'] (db-level) or ['iam/users', 'iam/roles']
    const { tableNames, unresolved } = expandDbTableNames(newValue, dbs);

    setUnresolvedDbs(unresolved);
    if (unresolved.length > 0) {
      // Nothing to fetch for these dbs, and clearing the selection would look
      // like the click did nothing. Keep both state and storage as they are.
      return;
    }

    setSelectedDbTableNames(tableNames);
    writeSelectedTableNames(tableNames);
  };

  const tProps = {
    treeData,
    value: selectedDbTableNames,
    onChange: handleSelectedTableNamesChange,
    treeCheckable: true,
    showCheckedStrategy: SHOW_PARENT,
    treeNodeLabelProp: 'label',
    placeholder: 'Please select',
    style: {
      width: '100%',
    },
  };

  return (
    <div className="dbm-query-page">
      <div>
        <div>DB Tables Selector:</div>
        <TreeSelect {...tProps} />
      </div>
      {unresolvedDbs.length > 0 && (
        <div style={{ color: 'red' }}>
          <Text>
            Cannot resolve database(s): {unresolvedDbs.join(', ')}. Their tables
            are unknown, select the tables instead.
          </Text>
        </div>
      )}
      <Row>
        <Col span={16}>
          Code:{' '}
          <DrawerButton
            title="Help"
            buttonText="Help"
            buttonProps={{ size: 'small' }}
            content={
              <div>
                <p>Usage</p>
                <p>Sample query:</p>
                <pre>{sampleCode}</pre>
              </div>
            }
          />
          <ReactSimpleCodeEditor
            height="50em"
            value={code}
            onChange={setCode}
          />
          <br />
        </Col>
        <Col span={8}>
          <div>
            <Text>Error:</Text>
          </div>
          <div style={{ color: 'red' }}>{loadError}</div>
          <div style={{ color: 'red' }}>{result.err}</div>
          <div>
            <Text>Result:</Text>
          </div>
          {selectedDbTableNames.length === 0 ? (
            <div>Please select at least one table.</div>
          ) : (
            <Table
              rowKey={(record) => JSON.stringify(record)}
              columns={getColumns(result.obj)}
              dataSource={result.obj}
            />
          )}
        </Col>
      </Row>
    </div>
  );
}
