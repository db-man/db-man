import React, { useContext, useEffect, useState } from 'react';

import { Typography, TreeSelect, Table, Collapse, CollapseProps } from 'antd';

import { RowType } from '../../types/Data';
import { useAppContext } from '../../contexts/AppContext';
import CommonPageContext from '../../contexts/commonPage';
import ReactSimpleCodeEditor from '../../components/ReactSimpleCodeEditor';
import { useParams } from 'react-router';
import {
  expandDbTableNames,
  readSelectedTableNames,
  writeSelectedTableNames,
} from '../../utils';

// Use `Typography` so can apply dark theme to text
const { Text } = Typography;
const { SHOW_PARENT } = TreeSelect;

/**
 * A virutal view for a db table, can be used to join with other tables to construct a complex query
 */
export default function ViewPage() {
  const { dbs, getTablesByDbName, getViewByDbNameViewName } = useAppContext();
  const { dbName, viewName } = useParams();
  const { githubDbV2 } = useContext(CommonPageContext);
  const [pageError, setPageError] = useState<string | null>(null);

  // `dbs` is read synchronously from localStorage (`layout/App.tsx`), so the
  // stored selection can be expanded during the first render. `initial` also
  // keeps the raw stored value around for the migration effect below.
  const [initial] = useState(() => {
    const stored = readSelectedTableNames();
    return { stored, ...expandDbTableNames(stored, dbs) };
  });
  const [selectedDbTableNames, setSelectedDbTableNames] = useState<string[]>(
    initial.tableNames,
  );
  const [unresolvedDbs, setUnresolvedDbs] = useState<string[]>(
    initial.unresolved,
  );
  const [loadError, setLoadError] = useState('');
  const [code, setCode] = React.useState('');
  const [result, setResult] = React.useState({ obj: [], err: '' });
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
    if (!dbName || !viewName) {
      setPageError('dbName or viewName is missing');
      return;
    }

    const view = getViewByDbNameViewName(dbName || '', viewName || '');
    if (!view) {
      setResult({ obj: [], err: 'View not found' });
      return;
    }
    // TODO: no hard code `query`, should defined in @db-man/github package
    const codeOrFile = view.query || '';
    console.log('codeOrFile:', codeOrFile);

    if (codeOrFile.startsWith('query_file:')) {
      githubDbV2
        ?.getDbViewScriptFileContentAndSha(
          dbName,
          codeOrFile.replace('query_file:', ''),
        )
        .then((code: string) => {
          console.log('code:', code);
          setCode(code);
        });
    } else {
      setCode(codeOrFile);
    }
  }, [dbName, viewName, getViewByDbNameViewName]);

  useEffect(() => {
    try {
      // eslint-disable-next-line no-new-func
      const fn = Function('tablesRows', code);
      const outputRows = fn(tablesRows);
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

  const items: CollapseProps['items'] = [
    {
      key: '1',
      label: 'View Query Code',
      children: (
        <div>
          <ReactSimpleCodeEditor
            height="50em"
            value={code}
            onChange={setCode}
          />
        </div>
      ),
    },
  ];

  const renderTable = () => {
    if (typeof result.obj !== 'object') {
      return (
        <div>
          Result is not an object, but result content:{' '}
          {JSON.stringify(result.obj)}
        </div>
      );
    }
    return (
      <div>
        {result.obj && result.obj.length > 0 && (
          <Table
            rowKey={(record) => JSON.stringify(record)}
            columns={Object.keys(result.obj[0] || {}).map((key) => ({
              title: key,
              dataIndex: key,
              key,
              // @ts-ignore
              sorter: (a, b) => a[key] - b[key],
            }))}
            dataSource={result.obj}
          />
        )}
      </div>
    );
  };

  return (
    <div className="dbm-view-page">
      {pageError && (
        <div style={{ color: 'red' }}>
          <Text>Error: {pageError}</Text>
        </div>
      )}
      <div>View Name: {viewName}</div>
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
      <div>
        <Collapse items={items} defaultActiveKey={['2']} />
      </div>
      <div>
        <div>
          <Text>Error:</Text>
        </div>
        <div style={{ color: 'red' }}>{loadError}</div>
        <div style={{ color: 'red' }}>{result.err}</div>
        <div>
          <Text>Result:</Text>
        </div>
        {renderTable()}
      </div>
    </div>
  );
}
