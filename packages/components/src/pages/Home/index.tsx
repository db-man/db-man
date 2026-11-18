import React from 'react';
import { Link } from 'react-router-dom';

import { List, Typography } from 'antd';

import { useAppContext } from '../../contexts/AppContext';

const { Title, Text } = Typography;

/**
 * The catalogue is read-only: every row comes from the `dbs` snapshot in
 * `App.tsx` (which is itself one read of localStorage). Nothing here fetches,
 * so the first screen cannot be slower than the shell around it. A row's
 * secondary line is the item's own `description`, because the author already
 * wrote the sentence that explains it; the column count is only the fallback.
 */
const subtitleOf = (
  description: string | undefined,
  columns: unknown[] | undefined
) => {
  if (description) return description;
  const count = columns?.length || 0;
  if (count === 0) return 'no columns';
  return count === 1 ? '1 column' : `${count} columns`;
};

/**
 * A table's data lives at `/<db>/<table>/list`. Linking there directly instead
 * of `/<db>/<table>` skips the redirect in `Table.tsx` and keeps one history
 * entry instead of two.
 */
const TABLE_ACTION = 'list';

const rowStyle: React.CSSProperties = {
  display: 'flex',
  gap: 12,
  alignItems: 'baseline',
  width: '100%',
};

const Home = () => {
  const { dbs } = useAppContext();
  const dbNames = Object.keys(dbs);

  if (dbNames.length === 0) {
    return (
      <div className='dbm-home'>
        {/* `App.tsx` seeds `dbs` with `{}` and guards on `!dbs`, which is never
            true — so an empty catalogue is the only signal that no db exists. */}
        <Title level={4}>No database yet</Title>
        <Text type='secondary'>
          A db is a schema in your GitHub repo. Create one to see its tables and
          views here.
        </Text>
        <div className='dbm-home-actions'>
          <Link to='/create-db'>Create DB</Link>
          <Link to='/settings'>Settings</Link>
        </div>
      </div>
    );
  }

  return (
    <div className='dbm-home'>
      {dbNames.map((dbName) => {
        const dbSchema = dbs[dbName];
        const views = dbSchema.views || [];
        const tables = dbSchema.tables || [];
        return (
          <section key={dbName} className='dbm-home-db'>
            <Title level={4} style={{ marginBottom: 0 }}>
              {dbName}
            </Title>
            {dbSchema.description && (
              <Text type='secondary'>{dbSchema.description}</Text>
            )}

            {views.length > 0 && (
              <>
                <Text type='secondary' className='dbm-home-group'>
                  Views
                </Text>
                <List
                  size='small'
                  dataSource={views}
                  renderItem={({ name, description }) => (
                    <List.Item>
                      <div style={rowStyle}>
                        <Link
                          to={`/_views/${dbName}/${name}`}
                          style={{ minWidth: 160 }}
                        >
                          {name}
                        </Link>
                        {description && (
                          <Text type='secondary'>{description}</Text>
                        )}
                      </div>
                    </List.Item>
                  )}
                />
              </>
            )}

            {tables.length > 0 && (
              <>
                <Text type='secondary' className='dbm-home-group'>
                  Tables
                </Text>
                <List
                  size='small'
                  dataSource={tables}
                  renderItem={({ name, description, columns }) => (
                    <List.Item>
                      <div style={rowStyle}>
                        <Link
                          to={`/${dbName}/${name}/${TABLE_ACTION}`}
                          style={{ minWidth: 160 }}
                        >
                          {name}
                        </Link>
                        <Text type='secondary'>
                          {subtitleOf(description, columns)}
                        </Text>
                      </div>
                    </List.Item>
                  )}
                />
              </>
            )}

            {views.length === 0 && tables.length === 0 && (
              <Text type='secondary'>This db has no tables or views yet.</Text>
            )}
          </section>
        );
      })}

      <div className='dbm-home-actions'>
        <Link to='/create-db'>Create DB</Link>
        <Link to='/query'>Query</Link>
        <Link to='/settings'>Settings</Link>
      </div>
    </div>
  );
};

export default Home;
