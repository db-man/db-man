import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import CreateDbPage from './index';
import CommonPageContext from '../../contexts/commonPage';
import { AppContext } from '../../contexts/AppContext';
import * as constants from '../../constants';

/**
 * `syncDbsSchemaAsync` constructs its own `GithubV2` client and hits the
 * network, so it is the only export of the helper module that is mocked. The
 * rest (`validateDbsSchema`) stays real: it is the pre-commit gate, and faking
 * it would hide the very behaviour these tests are about.
 */
jest.mock('../../pages/Settings/helpers', () => ({
  ...jest.requireActual('../../pages/Settings/helpers'),
  syncDbsSchemaAsync: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { syncDbsSchemaAsync } = jest.requireMock('../../pages/Settings/helpers');

const syncMock = syncDbsSchemaAsync as jest.Mock;

const commit = { html_url: 'https://github.com/db-man/db.test/commit/7' };

const createdDb = { name: 'blog', description: 'My blog', tables: [] };

function makeGithubDbV2(overrides: Record<string, unknown> = {}) {
  return {
    createDatabaseSchema: jest.fn().mockResolvedValue({ commit }),
    ...overrides,
  };
}

function renderPage(githubDbV2 = makeGithubDbV2()) {
  const setDbs = jest.fn();
  render(
    <AppContext.Provider
      value={{
        dbs: {},
        setDbs,
        getTablesByDbName: () => [],
        getViewsByDbName: () => [],
        getViewByDbNameViewName: () => null,
      }}
    >
      <CommonPageContext.Provider value={{ appModes: [], githubDbV2 } as any}>
        <CreateDbPage />
      </CommonPageContext.Provider>
    </AppContext.Provider>,
  );
  return { githubDbV2, setDbs };
}

const nameInput = () => screen.getAllByRole('textbox')[0] as HTMLInputElement;
const descriptionInput = () =>
  screen.getAllByRole('textbox')[1] as HTMLInputElement;
const createButton = () => screen.getByRole('button', { name: 'Create' });

const fillForm = () => {
  fireEvent.change(nameInput(), { target: { value: 'blog' } });
  fireEvent.change(descriptionInput(), { target: { value: 'My blog' } });
};

beforeEach(() => {
  localStorage.clear();
  // CRA sets `resetMocks: true`, so the implementation has to be set here.
  syncMock.mockReset();
  syncMock.mockResolvedValue({ blog: createdDb });
});

describe('CreateDbPage', () => {
  it('creates the database schema from the form values', async () => {
    const { githubDbV2 } = renderPage();

    fillForm();
    fireEvent.click(createButton());

    await waitFor(() => {
      expect(githubDbV2.createDatabaseSchema).toHaveBeenCalledWith({
        name: 'blog',
        description: 'My blog',
        tables: [],
      });
    });
    expect(
      await screen.findByText('Database schema created.'),
    ).toBeInTheDocument();
  });

  it('creates the database schema from the JSON editor', async () => {
    const { githubDbV2 } = renderPage();
    syncMock.mockResolvedValue({
      'json-db': { name: 'json-db', description: 'from json', tables: [] },
    });

    fireEvent.click(screen.getByRole('tab', { name: 'JSON' }));
    const textareas = (await screen.findAllByRole(
      'textbox',
    )) as HTMLTextAreaElement[];
    const jsonTextarea = textareas.find((t) => t.value.startsWith('{'));
    fireEvent.change(jsonTextarea as HTMLElement, {
      target: {
        value: '{"name": "json-db", "description": "from json", "tables": []}',
      },
    });
    fireEvent.click(createButton());

    await waitFor(() => {
      expect(githubDbV2.createDatabaseSchema).toHaveBeenCalledWith({
        name: 'json-db',
        description: 'from json',
        tables: [],
      });
    });
  });

  it('shows an error alert when creation fails', async () => {
    const githubDbV2 = makeGithubDbV2({
      createDatabaseSchema: jest.fn().mockRejectedValue(new Error('boom')),
    });
    renderPage(githubDbV2);

    fillForm();
    fireEvent.click(createButton());

    expect(
      await screen.findByText('Failed to create database schema on server!'),
    ).toBeInTheDocument();
  });

  it('does not commit when the form does not pass validation', async () => {
    const { githubDbV2 } = renderPage();

    fireEvent.click(createButton());

    expect(
      await screen.findByText(/Missing database name/),
    ).toBeInTheDocument();
    expect(githubDbV2.createDatabaseSchema).not.toHaveBeenCalled();
    expect(syncMock).not.toHaveBeenCalled();
  });

  it('re-reads the schema with the stored connection after a successful commit', async () => {
    localStorage.setItem(constants.LS_KEY_GITHUB_PERSONAL_ACCESS_TOKEN, 'tok');
    localStorage.setItem(constants.LS_KEY_GITHUB_OWNER, 'db-man');
    localStorage.setItem(constants.LS_KEY_GITHUB_REPO_NAME, 'db');
    renderPage();

    fillForm();
    fireEvent.click(createButton());

    await waitFor(() => {
      expect(syncMock).toHaveBeenCalledWith('tok', 'db-man', 'db');
    });
  });

  it('puts the synced schema into React state so the nav updates without a reload', async () => {
    const { setDbs } = renderPage();

    fillForm();
    fireEvent.click(createButton());

    await waitFor(() => {
      expect(setDbs).toHaveBeenCalledWith({ blog: createdDb });
    });
  });

  it('clears the form after a successful create, so a second click cannot hit an existing file', async () => {
    renderPage();

    fillForm();
    fireEvent.click(createButton());

    await screen.findByText('Database schema created.');
    await waitFor(() => expect(nameInput().value).toBe(''));
    expect(descriptionInput().value).toBe('');
  });

  it('warns when the commit worked but the listing does not show the new database yet', async () => {
    // GitHub-side propagation has no guarantee: the commit exists, the listing
    // does not reflect it yet. Say so out loud instead of inventing an entry.
    const { setDbs } = renderPage();
    syncMock.mockResolvedValue({});

    fillForm();
    fireEvent.click(createButton());

    expect(
      await screen.findByText(/does not show this database yet/),
    ).toBeInTheDocument();
    expect(setDbs).toHaveBeenCalledWith({});
    expect(nameInput().value).toBe('');
  });

  it('reports a failed sync as a warning, not as a failed create', async () => {
    renderPage();
    syncMock.mockRejectedValue(new Error('rate limited'));

    fillForm();
    fireEvent.click(createButton());

    expect(
      await screen.findByText(/Committed to GitHub, but the local schema was not refreshed: rate limited/),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Failed to create database schema on server!'),
    ).toBeNull();
    expect(nameInput().value).toBe('');
  });
});
