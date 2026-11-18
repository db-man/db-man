import React from 'react';
import { Outlet, Link, useNavigate, useParams } from 'react-router-dom';

import { PlusOutlined } from '@ant-design/icons';
import { Button } from 'antd';

import { useAppContext } from '../../contexts/AppContext';
import NotFound from '../../components/NotFound';

function Database() {
  const params = useParams();
  const navigate = useNavigate();
  const { dbs, getTablesByDbName } = useAppContext();

  if (!dbs) return <div>Failed to get dbs from localStorage</div>;
  if (!params.dbName) return <div>db name is required</div>;

  const { dbName, tableName } = params;

  const selectedDb = dbs[dbName];
  if (!selectedDb) {
    // Normally this is because we dont have db schema in localStorage
    return <NotFound name='db' />;
  }

  const tablesOfSelectedDb = getTablesByDbName(dbName);

  const renderTableList = () => {
    if (!dbs) return null;
    return (
      <div>
        {tablesOfSelectedDb.map(({ name: tName }) => (
          <li key={tName}>
            {/* `/list` rather than the bare table URL: the bare one redirects
                (see `Table.tsx`), and linking to the destination saves the hop. */}
            <Link to={`/${dbName}/${tName}/list`}>{tName}</Link>
          </li>
        ))}
      </div>
    );
  };

  return (
    <div>
      {!tableName && (
        <div>
          <div className='dbm-create-table-action'>
            <Button
              type='primary'
              icon={<PlusOutlined />}
              onClick={() => navigate(`/_management/${dbName}/create`)}
            >
              Create Table
            </Button>
          </div>
          {tablesOfSelectedDb.length === 0 ? (
            <p>This db has no tables yet.</p>
          ) : (
            <>
              List of tables in DB:
              {renderTableList()}
            </>
          )}
        </div>
      )}
      <Outlet />
    </div>
  );
}

export default Database;
