import React, { useEffect, useState } from 'react';

import { PlusOutlined, UserOutlined } from '@ant-design/icons';
import { Menu } from 'antd';
import { Link } from 'react-router-dom';

import { useAppContext } from '../contexts/AppContext';

interface LeftSideMenuProps {
  dbName: string;
  tableName?: string;
  action?: string;
  viewName?: string;
  isCreateTablePage?: boolean;
}

const VIEWS_KEY = 'views';
const CREATE_TABLE_KEY = 'create-table';

const encodeViewKey = (dbName: string, viewName: string) =>
  `_views-${dbName}-${viewName}`;
const encodeTableActionKey = (
  dbName: string,
  tableName: string,
  action?: string
) => `${dbName}-${tableName}-${action}`;

/**
 * Which menu group the route asks for, i.e. which one should be open.
 *
 * The single definition of that question: the `useState` initial value and the
 * effect that follows the route both call it, so the first frame and every
 * later navigation cannot disagree.
 *
 * Returns the group's key, or `''` for "open nothing".
 */
export const getAnchorOpenKey = (
  tables: ReadonlyArray<{ name: string }>,
  tableName: string,
  viewName?: string
): string => {
  // a view route wins over a table route; a URL cannot carry both
  if (viewName) {
    return VIEWS_KEY;
  }
  if (!tableName) {
    return '';
  }
  // a URL naming a table that is not in the schema opens nothing
  return tables.some(({ name }) => name === tableName) ? tableName : '';
};

const LeftSideMenu: React.FC<LeftSideMenuProps> = ({
  dbName,
  tableName = '',
  action = '',
  viewName,
  isCreateTablePage = false,
}) => {
  const { getTablesByDbName, getViewsByDbName } = useAppContext();

  const tables = getTablesByDbName(dbName);
  const anchorOpenKey = getAnchorOpenKey(tables, tableName, viewName);

  const [openKeys, setOpenKeys] = useState<string[]>(() =>
    anchorOpenKey ? [anchorOpenKey] : []
  );

  // The menu is not remounted when only the route params change (`PageLayout` is
  // the element of the parent route), so the initial value above is a snapshot.
  // Follow the route instead: replace, never merge — the open group means
  // "where am I", and a log of everywhere you have been is not the same thing.
  //
  // `dbName` is in the list although the body does not read it: switching db is
  // a different context and must drop a group the user opened by hand, which
  // `anchorOpenKey` cannot signal when both dbs have a table of the same name.
  useEffect(() => {
    setOpenKeys(anchorOpenKey ? [anchorOpenKey] : []);
  }, [dbName, anchorOpenKey]);

  const handleOpenChange = (keys: string[]) => {
    setOpenKeys(keys);
  };

  // if table name not given, then no menu item should be selected
  let selectedKeys: string[];
  if (isCreateTablePage) {
    selectedKeys = [CREATE_TABLE_KEY];
  } else if (viewName) {
    selectedKeys = [encodeViewKey(dbName, viewName)];
  } else {
    // With no action segment the route is the table's own page, whose key is
    // exactly `tableName` (the SubMenu's key), so falling back to it marks the
    // group as current instead of asking for `iam-users-` — a key that matches
    // nothing, which is what made `/iam/users` look unresponsive.
    selectedKeys = tableName
      ? [action ? encodeTableActionKey(dbName, tableName, action) : tableName]
      : [];
  }
  return (
    <Menu
      mode="inline"
      selectedKeys={selectedKeys}
      openKeys={openKeys}
      style={{ height: '100%', borderRight: 0 }}
      onOpenChange={handleOpenChange}
      items={[
        // create table: a flat item, not a single-child "Management" group.
        // Keep it at the top: the sider scrolls, and its collapse trigger is
        // pinned to the viewport bottom (`ant-layout-sider-trigger`).
        {
          key: CREATE_TABLE_KEY,
          icon: <PlusOutlined />,
          label: (
            <Link to={`/_management/${dbName}/create`}>Create Table</Link>
          ),
        },
        { type: 'divider' },
        ...tables.map(({ name: tName }) => ({
          key: tName,
          label: tName,
          icon: <UserOutlined />,
          children: [
            {
              key: encodeTableActionKey(dbName, tName, 'list'),
              label: <Link to={`/${dbName}/${tName}/list`}>List</Link>,
            },
            {
              key: encodeTableActionKey(dbName, tName, 'create'),
              label: <Link to={`/${dbName}/${tName}/create`}>Create</Link>,
            },
            {
              key: encodeTableActionKey(dbName, tName, 'schema'),
              label: <Link to={`/${dbName}/${tName}/schema`}>Schema</Link>,
            },
            {
              key: encodeTableActionKey(dbName, tName, 'query'),
              label: <Link to={`/${dbName}/${tName}/query`}>Query</Link>,
            },
            {
              key: encodeTableActionKey(dbName, tName, 'insights'),
              label: <Link to={`/${dbName}/${tName}/insights`}>Insights</Link>,
            },
          ],
        })),
        {
          key: VIEWS_KEY,
          label: 'Views',
          icon: <UserOutlined />,
          children: getViewsByDbName(dbName).map(({ name: vName }) => ({
            key: encodeViewKey(dbName, vName),
            label: <Link to={`/_views/${dbName}/${vName}`}>{vName}</Link>,
          })),
        },
      ]}
    />
  );
};

export default LeftSideMenu;
