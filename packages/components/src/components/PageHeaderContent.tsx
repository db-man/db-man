import { GithubOutlined } from '@ant-design/icons';
import { Col, Menu, Row } from 'antd';
import PropTypes from 'prop-types';
import { useLocation, useParams } from 'react-router';
import { Link } from 'react-router-dom';

import { LS_KEY_GITHUB_OWNER, LS_KEY_GITHUB_REPO_NAME } from '../constants';
import { useAppContext } from '../contexts/AppContext';

type PropsType = { params?: { dbName?: string } };

// `selectedKeys` used to be `[dbName || '']`, which matched nothing on
// /create-db, /query and /settings. Derive the key from where we are instead.
export const getSelectedNavKey = (pathname: string, dbName?: string) => {
  if (pathname.startsWith('/create-db')) return 'create-db';
  if (pathname.startsWith('/query')) return 'query';
  if (pathname.startsWith('/settings')) return 'settings';
  return dbName || 'home';
};

// TODO: should implement this in GithubDbV2 or GithubV2 in @db-man/github, but first need to make sure GithubDbV2 is initialized at the app level.
const getGitHubRepoPath = () => {
  return `https://github.com/${localStorage.getItem(
    LS_KEY_GITHUB_OWNER,
  )}/${localStorage.getItem(LS_KEY_GITHUB_REPO_NAME)}`;
};

const withRouter = (Component: any) => {
  function Wrapper(props: PropsType) {
    const params = useParams();
    // eslint-disable-next-line react/jsx-props-no-spreading
    return <Component params={params} {...props} />;
  }
  return Wrapper;
};
export function PageHeaderContent(props: PropsType) {
  const { params = {} } = props;
  const { dbs, getTablesByDbName } = useAppContext();
  const { pathname } = useLocation();

  if (!dbs) {
    return null;
  }

  return (
    <div className="dbm-page-header">
      <div key="logo" className="logo" />
      <Row>
        <Col span={20}>
          <Menu
            key="menu"
            theme="dark"
            mode="horizontal"
            className="dbm-top-navbar-menu"
            selectedKeys={[getSelectedNavKey(pathname, params?.dbName)]}
            items={[
              { key: 'home', label: <Link to="/">Home</Link> },
              ...Object.keys(dbs || {})
                .sort((dbNameA, dbNameB) => dbNameA.localeCompare(dbNameB))
                .map((dbName) => ({
                  key: dbName,
                  label: (
                    <Link to={`/${dbName}`}>
                      {dbName}({getTablesByDbName(dbName).length})
                    </Link>
                  ),
                })),
              {
                // next to the db entries it adds to, not after Query
                key: 'create-db',
                label: <Link to="/create-db">Create DB</Link>,
              },
              { key: 'query', label: <Link to="/query">Query</Link> },
              { key: 'settings', label: <Link to="/settings">Settings</Link> },
            ]}
          />
        </Col>
        <Col span={4} style={{ textAlign: 'right' }}>
          <a
            href={getGitHubRepoPath()}
            target="_blank"
            rel="noreferrer"
            className="dbm-github-db-link"
          >
            <GithubOutlined />
          </a>
        </Col>
      </Row>
    </div>
  );
}

PageHeaderContent.propTypes = {
  params: PropTypes.shape({
    dbName: PropTypes.string,
  }),
};

export default withRouter(PageHeaderContent);
