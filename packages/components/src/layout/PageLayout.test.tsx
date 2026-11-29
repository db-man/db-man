import React from 'react';

import { types } from '@db-man/github';
import { ConfigProvider, theme } from 'antd';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render, screen, within } from '@testing-library/react';

import PageLayout from './PageLayout';
import { AppContext, AppContextProps } from '../contexts/AppContext';

// `PageLayout` calls `useAppContext()`, which throws without a provider — the same
// reason `AppRoutes.test.tsx` always wraps its renders. The fixture is copied from
// there on purpose: one db, one table, nothing this file's assertions depend on
// beyond "the sider renders a real menu" (see the last case).
const dbs: types.DatabaseMap = {
  iam: {
    name: 'iam',
    description: 'Identity and access management',
    tables: [
      {
        name: 'users',
        columns: [
          { id: 'userId', name: 'User ID', type: 'STRING', primary: true },
        ],
      },
    ],
  },
};

const appContextValue: AppContextProps = {
  dbs,
  setDbs: jest.fn(),
  getTablesByDbName: (dbName: string) => dbs[dbName]?.tables || [],
  getViewsByDbName: (dbName: string) => dbs[dbName]?.views || [],
  getViewByDbNameViewName: (dbName: string, viewName: string) =>
    dbs[dbName]?.views?.find(({ name }) => name === viewName) || null,
};

// `PageLayout` reads `dbName` from the route params, so it has to be rendered by a
// `Route`, not bare — bare, `useParams()` yields `{}` and the sider renders empty.
const renderShell = (
  initialEntries: string[] = ['/iam'],
  wrapper: (node: React.ReactElement) => React.ReactElement = (node) => node
) =>
  render(
    wrapper(
      <AppContext.Provider value={appContextValue}>
        <MemoryRouter initialEntries={initialEntries}>
          <Routes>
            <Route path='/:dbName' element={<PageLayout />}>
              {/* A table route: `PageLayout` is the parent, so a child stands in
                  for `DbTablePage` and the layout is exercised as routed. */}
              <Route
                path=':tableName/:action'
                element={<div>TABLE PAGE BODY</div>}
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppContext.Provider>
    )
  );

const inDarkTheme = (node: React.ReactElement) => (
  <ConfigProvider theme={{ algorithm: theme.darkAlgorithm }}>
    {node}
  </ConfigProvider>
);

// jsdom has no layout engine, so none of this asserts a pixel height. These cases pin
// the DOM and style facts the CSS chain in `PageLayout` depends on: the root layout's
// `min-height`, the sider's container-coloured variant, and the content's opaque
// background. The real check is visual — see the plan's §5.
describe('PageLayout shell', () => {
  it('constrains the root layout to the viewport height', () => {
    const { container } = renderShell();

    // The root `Layout` is a plain `div` (antd `layout.js`: `tagName: 'div'`) — no role
    // and no test id, so there is nothing for a Testing Library query to match.
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveClass('ant-layout');
    expect(root).toHaveStyle({ minHeight: '100vh' });
  });

  it('renders the sider as the container-coloured variant, not the navy one', () => {
    renderShell();

    // antd's `Sider` renders `<aside>`, hence the implicit `complementary` role.
    const sider = screen.getByRole('complementary');

    // The class comes from the `theme` prop (antd `Sider.js`: `ant-layout-sider-${theme}`),
    // so it is stable across antd versions in a way a colour assertion is not.
    expect(sider).toHaveClass('ant-layout-sider-light');
    expect(sider).not.toHaveClass('ant-layout-sider-dark');
  });

  it('gives the content an opaque background instead of the bare body', () => {
    renderShell();

    // antd's `Content` renders `<main>`, hence the implicit `main` role.
    const content = screen.getByRole('main');

    // The default (light) `colorBgContainer`. If an antd bump changes that token this
    // line is the one to update — it is here to prove the background is not transparent.
    expect(content).toHaveStyle({ backgroundColor: '#ffffff' });
  });

  it('no longer uses the undefined site-layout-background class', () => {
    const { container } = renderShell();

    // An absence assertion: there is no query for "this class is missing everywhere".
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    expect(container.querySelectorAll('.site-layout-background')).toHaveLength(0);
  });

  it('follows the dark theme', () => {
    renderShell(['/iam'], inDarkTheme);

    // `colorBgContainer` for `darkAlgorithm` is black lightened by 8% (antd
    // `theme/themes/dark/colors.js`), i.e. #141414 — this is the assertion the
    // "just add `background: #fff` to App.css" shortcut would fail.
    expect(screen.getByRole('main')).toHaveStyle({
      backgroundColor: '#141414',
    });
    expect(screen.getByRole('complementary')).toHaveClass(
      'ant-layout-sider-light'
    );
  });

  it('still renders the sidebar menu inside the sider', () => {
    renderShell();

    const sider = screen.getByRole('complementary');
    expect(within(sider).getByRole('menu')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Create Table' })
    ).toBeInTheDocument();
  });

  it('keeps its breadcrumb on a db page', () => {
    renderShell(['/iam']);

    // antd's `Breadcrumb` renders `<nav>`, i.e. the implicit `navigation` role
    expect(screen.getByRole('navigation')).toBeInTheDocument();
  });

  it('leaves the breadcrumb to the table page band on a table route', () => {
    renderShell(['/iam/users/list']);

    expect(screen.getByText('TABLE PAGE BODY')).toBeInTheDocument();
    // `TableHeader` renders crumb + title + tabs as one 44px band; a second
    // breadcrumb above it would be a second band saying the same thing
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});
