import { useEffect, useState } from 'react';

import { types } from '@db-man/github';
import { ConfigProvider, theme } from 'antd';
import { BrowserRouter } from 'react-router-dom';

import Settings from '../pages/Settings';
import AppRoutes from './AppRoutes';
import { LS_IS_DARK_THEME, LS_KEY_DBS_SCHEMA } from '../constants';
import { AppContext } from '../contexts/AppContext';

const { defaultAlgorithm, darkAlgorithm } = theme;

export default function App() {
  /**
   * The snapshot is read once (lazily) instead of on every render. React state
   * is what the tree renders from; localStorage stays the storage every client
   * is built from, and `setDbs` is what keeps the two in step after a create.
   */
  const [dbs, setDbs] = useState<types.DatabaseMap>(() =>
    JSON.parse(localStorage.getItem(LS_KEY_DBS_SCHEMA) || '{}')
  );

  useEffect(() => {
    if (localStorage.getItem(LS_IS_DARK_THEME) === 'true') {
      document.body.style.backgroundColor = 'black';
    }
  }, []);

  if (!dbs) return <Settings />;
  return (
    <AppContext.Provider
      value={{
        dbs,
        setDbs,
        getTablesByDbName: (dbName: string) => {
          return dbs[dbName].tables || [];
        },
        getViewsByDbName: (dbName: string) => {
          return dbs[dbName].views || [];
        },
        getViewByDbNameViewName: (dbName: string, viewName: string) => {
          const { views } = dbs[dbName];
          if (!views) {
            return null;
          }
          return views.find(({ name }) => name === viewName) || null;
        },
      }}
    >
      <BrowserRouter>
        <ConfigProvider
          theme={{
            algorithm:
              localStorage.getItem(LS_IS_DARK_THEME) === 'true'
                ? darkAlgorithm
                : defaultAlgorithm,
          }}
        >
          <AppRoutes />
        </ConfigProvider>
      </BrowserRouter>
    </AppContext.Provider>
  );
}
