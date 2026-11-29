import React, { useEffect, useState } from 'react';

import { PlusOutlined, UserOutlined } from '@ant-design/icons';
import { Menu } from 'antd';
import { Link } from 'react-router-dom';

import { useAppContext } from '../contexts/AppContext';

interface LeftSideMenuProps {
  dbName: string;
  tableName?: string;
  viewName?: string;
  isCreateTablePage?: boolean;
}

const VIEWS_KEY = 'views';
const CREATE_TABLE_KEY = 'create-table';

const encodeViewKey = (dbName: string, viewName: string) =>
  `_views-${dbName}-${viewName}`;

/**
 * Which menu group the route asks for, i.e. which one should be open.
 *
 * The single definition of that question: the `useState` initial value and the
 * effect that follows the route both call it, so the first frame and every
 * later navigation cannot disagree.
 *
 * Returns the group's key, or `''` for "open nothing".
 *
 * Tables are flat entries now — a table route opens nothing, because there is
 * nothing to open. `Views` keeps its group: views are query results and can grow
 * without bound, while tables are designed and stay few.
 */
export const getAnchorOpenKey = (viewName?: string): string =>
  viewName ? VIEWS_KEY : '';

const LeftSideMenu: React.FC<LeftSideMenuProps> = ({
  dbName,
  tableName = '',
  viewName,
  isCreateTablePage = false,
}) => {
  const { getTablesByDbName, getViewsByDbName } = useAppContext();

  const tables = getTablesByDbName(dbName);
  const anchorOpenKey = getAnchorOpenKey(viewName);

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
    // Every action of a table now lives on the table page as a tab, so the
    // table's own entry stays current for all of them. Falling back to
    // `iam-users-` (a key that matches nothing) is what used to make
    // `/iam/users` look unresponsive.
    selectedKeys = tableName ? [tableName] : [];
  }
  return (
    <Menu
      mode="inline"
      selectedKeys={selectedKeys}
      openKeys={openKeys}
      style={{ height: '100%', borderRight: 0 }}
      onOpenChange={handleOpenChange}
      items={[
        // A table is one entry, not a group: clicking it opens its rows, which
        // is the page's main use. Its other four actions are tabs on that page.
        ...tables.map(({ name: tName }) => ({
          key: tName,
          label: <Link to={`/${dbName}/${tName}/list`}>{tName}</Link>,
          icon: <UserOutlined />,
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
        { type: 'divider' },
        // Schema work is rare, so it sits last — but still inside `items`, so
        // arrow-key traversal reaches it and it keeps `role="menuitem"`.
        {
          key: CREATE_TABLE_KEY,
          icon: <PlusOutlined />,
          label: (
            <Link to={`/_management/${dbName}/create`}>Create Table</Link>
          ),
          className: 'dbm-create-table-item',
        },
      ]}
    />
  );
};

export default LeftSideMenu;
