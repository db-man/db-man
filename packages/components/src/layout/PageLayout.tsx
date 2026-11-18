import React from 'react';

import { types } from '@db-man/github';
import { Layout, theme } from 'antd';
import { Outlet, useMatch, useParams } from 'react-router-dom';

import BreadcrumbWrapper from './BreadcrumbWrapper';
import LeftSideMenu from '../components/LeftSideMenu';
import PageHeaderContent from '../components/PageHeaderContent';
import { useAppContext } from '../contexts/AppContext';

const { Header, Content, Sider } = Layout;

// PageLayout provides a layout for the page with top nav, a left side menu and right content
// the right content is defined in <Outlet /> which pass from `element` props in `<Route path='/' element={<PageLayout />}>`
export default function PageLayout() {
  const { dbs }: { dbs: types.DatabaseMap } = useAppContext();
  const { dbName, tableName, action, viewName } = useParams();
  const { token } = theme.useToken();
  // `/_management/:dbName/create` has no `tableName`, so the params alone cannot
  // tell the sidebar which item is current; the route match can.
  const isCreateTablePage = Boolean(useMatch('/_management/:dbName/create'));
  return (
    // The shell has to be viewport-tall: antd's `.ant-layout` only grows to its content, so without this the
    // sider ends where the page's content ends and the area below it is the bare body background.
    <Layout style={{ minHeight: '100vh' }}>
      <Header className='header' style={{ height: '30px', lineHeight: '30px' }}>
        <PageHeaderContent />
      </Header>
      <Layout>
        {/* `light` means "use the theme's colorBgContainer", not "light theme": a dark sider's background is
            the hard-coded #001529, which used to show as a navy strip under the menu. */}
        <Sider width={300} theme='light' collapsible>
          {dbName && dbs[dbName] ? (
            <LeftSideMenu
              dbName={dbName}
              tableName={tableName}
              action={action}
              viewName={viewName}
              isCreateTablePage={isCreateTablePage}
            />
          ) : null}
        </Sider>
        <Layout style={{ padding: '0 24px 24px' }}>
          <BreadcrumbWrapper
            dbName={dbName}
            tableName={tableName}
            action={action}
          />
          <Content
            style={{
              // padding: 24,
              margin: 0,
              minHeight: 280,
              background: token.colorBgContainer,
            }}
          >
            <Outlet />
          </Content>
        </Layout>
      </Layout>
    </Layout>
  );
}
