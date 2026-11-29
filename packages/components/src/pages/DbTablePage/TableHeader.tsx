import React, { useContext } from 'react';

import { Segmented } from 'antd';
import { Link } from 'react-router-dom';

import PageContext from '../../contexts/page';
import {
  IMAGE_VIEW,
  RANDOM_VIEW,
  TABLE_ACTIONS,
  TABLE_VIEW,
  getActiveTab,
} from './tableActions';

const VIEW_OPTIONS = [
  { label: 'Table', value: TABLE_VIEW },
  { label: 'Image', value: IMAGE_VIEW },
  { label: 'Random', value: RANDOM_VIEW },
];

/**
 * The one band above the rows: crumb, table name, the page actions as tabs, and
 * the view switch.
 *
 * It replaces two stacked blocks — `PageLayout`'s breadcrumb and the `h1` that
 * read `list iam/users`. The h1 is now the table name, because that is what the
 * page is about, and the action moved to a tab on the same line, where it no
 * longer pushes the rows down.
 *
 * The db name is not in the h1: it is in the crumb here, in the top nav, and in
 * the sidebar.
 */
const TableHeader = () => {
  const { dbName, tableName, action, view, setView } = useContext(PageContext);

  const activeTab = getActiveTab(action);

  return (
    <div className="dbm-table-header">
      <div className="dbm-crumb">
        <Link to="/">Home</Link>
        <span className="dbm-crumb-sep">/</span>
        <Link to={`/${dbName}`}>{dbName}</Link>
      </div>
      <h1 className="dbm-table-title">{tableName}</h1>
      <nav className="dbm-tabs">
        {TABLE_ACTIONS.map(({ action: tabAction, label }) => {
          const isActive = tabAction === activeTab;
          return (
            <Link
              key={tabAction}
              to={`/${dbName}/${tableName}/${tabAction}`}
              className={isActive ? 'dbm-tab dbm-tab-active' : 'dbm-tab'}
              aria-current={isActive ? 'page' : undefined}
            >
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="dbm-view-switch">
        <Segmented
          size="small"
          value={view}
          options={VIEW_OPTIONS}
          onChange={(value) => setView(value as string)}
        />
      </div>
    </div>
  );
};

export default TableHeader;
