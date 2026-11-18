import { GithubV2, types } from '@db-man/github';
import type { MessageInstance } from 'antd/es/message/interface';

import * as constants from '../../constants';
import { errMsg } from '../../utils';

import {
  InvalidDbsSchemaError,
  reloadDbsSchemaAsync,
  saveConnectionToLocalStorage,
  syncDbsSchemaAsync,
  validateDbsSchema,
} from './helpers';

// `syncDbsSchemaAsync` builds its own client with `new GithubV2(...)`, so the
// value has to be injected through a module mock. There is nothing to pass in.
jest.mock('@db-man/github', () => ({
  GithubV2: jest.fn(),
}));

// `errMsg` is the canonical way this module reports a failure, and it also
// writes to the console. Mock it so the error paths stay quiet and countable.
jest.mock('../../utils', () => ({
  errMsg: jest.fn(),
}));

const GithubV2Mock = GithubV2 as unknown as jest.Mock;
const errMsgMock = errMsg as unknown as jest.Mock;

const makeMessageApi = () =>
  ({
    info: jest.fn(),
    error: jest.fn(),
    warning: jest.fn(),
    success: jest.fn(),
  }) as unknown as MessageInstance;

/** Wire `new GithubV2(...)` to a fake client and return it. */
const makeGithubV2 = () => {
  const client: jest.Mocked<GithubV2> = {
    context: {
      owner: 'owner',
      repoName: 'repo',
      personalAccessToken: 'tok',
    },
    getGitHubUrl: jest.fn(),
    getBlob: jest.fn(),
    getBlobContentAndSha: jest.fn(),
    getContentByPathV2: jest.fn(),
    getPlainTextByPath: jest.fn(),
    getFileRawContent: jest.fn(),
    createFile: jest.fn(),
    saveFile: jest.fn(),
    deleteFile: jest.fn(),
    getDbsCfg: jest.fn(),
    getRawContentByPath: jest.fn(),
    getFileContentAndSha: jest.fn(),
    listDir: jest.fn(),
    // createOrUpdateFile: jest.fn(),
  } as unknown as jest.Mocked<GithubV2>;
  GithubV2Mock.mockImplementation(() => client);
  return client;
};

const table: types.DbTable = {
  name: 'users',
  columns: [{ id: 'userId', name: 'User ID', type: 'STRING' }],
};
const dbSchema = {
  name: 'iam',
  description: 'iam desc',
  tables: [table],
} as types.DatabaseSchema;

const resolveSchema = (
  githubV2: jest.Mocked<GithubV2>,
  db: types.DatabaseSchema,
) => {
  githubV2.getDbsCfg.mockResolvedValue({
    content: { repoPath: 'dbs', dbModes: 'split-table' },
    sha: 'sha0',
  });
  // `FileOrDir` is just `{ name }` — listDir is the consumer-facing shape,
  // the raw GitHub dir-entry fields stay inside the library.
  githubV2.listDir.mockResolvedValue([{ name: 'iam' }]);
  githubV2.getFileContentAndSha.mockResolvedValue({
    content: db,
    sha: 'sha1',
  } as unknown as types.FileContentAndSha);
};

const expectNothingWritten = () => {
  expect(localStorage.getItem(constants.LS_KEY_GITHUB_REPO_PATH)).toBeNull();
  expect(localStorage.getItem(constants.LS_KEY_GITHUB_REPO_MODES)).toBeNull();
  expect(localStorage.getItem(constants.LS_KEY_DBS_SCHEMA)).toBeNull();
};

describe('saveConnectionToLocalStorage', () => {
  it('should write the token, the owner and the repo name', () => {
    saveConnectionToLocalStorage('tok', 'owner1', 'repo1');

    expect(
      localStorage.getItem(constants.LS_KEY_GITHUB_PERSONAL_ACCESS_TOKEN),
    ).toBe('tok');
    expect(localStorage.getItem(constants.LS_KEY_GITHUB_OWNER)).toBe('owner1');
    expect(localStorage.getItem(constants.LS_KEY_GITHUB_REPO_NAME)).toBe(
      'repo1',
    );
  });
});

describe('validateDbsSchema', () => {
  it('should return no problem for a valid map', () => {
    expect(validateDbsSchema({ iam: dbSchema })).toEqual([]);
    expect(validateDbsSchema({})).toEqual([]);
  });

  it('should report a missing database name', () => {
    expect(validateDbsSchema({ iam: { ...dbSchema, name: '' } })).toEqual([
      'Missing database name, dbName:iam',
    ]);
  });

  it('should report a missing database description', () => {
    expect(
      validateDbsSchema({ iam: { ...dbSchema, description: '' } }),
    ).toEqual(['Missing database description, dbName:iam']);
  });

  it('should report a database with no tables field instead of throwing', () => {
    const broken = {
      ...dbSchema,
      tables: undefined,
    } as unknown as types.DatabaseSchema;

    expect(validateDbsSchema({ iam: broken })).toEqual([
      'Missing tables, dbName:iam',
    ]);
  });

  it('should report a table with no columns field instead of throwing', () => {
    const broken = {
      ...dbSchema,
      tables: [{ name: 'users' }],
    } as unknown as types.DatabaseSchema;

    expect(validateDbsSchema({ iam: broken })).toEqual([
      'Missing table columns, tableName: users, dbName:iam',
    ]);
  });

  it('should report a table without a name', () => {
    expect(validateDbsSchema({ iam: { ...dbSchema, tables: [{ ...table, name: '' }] } })).toEqual([
      'Missing table name, dbName:iam, index:0',
    ]);
  });

  it('should report the three missing column fields', () => {
    const column = { id: '', name: '', type: '' } as unknown as types.DbColumn;

    expect(
      validateDbsSchema({
        iam: { ...dbSchema, tables: [{ ...table, columns: [column] }] },
      }),
    ).toEqual([
      'Missing column id, tableName: users, dbName:iam, colIndex:0',
      'Missing column name, tableName: users, dbName:iam, colIndex:0',
      'Missing column type, tableName: users, dbName:iam, colIndex:0',
    ]);
  });

  it('should report every database, not just the first one', () => {
    const errors = validateDbsSchema({
      iam: { ...dbSchema, name: '' },
      blog: { ...dbSchema, description: '' },
    } as types.DatabaseMap);

    expect(errors).toEqual([
      'Missing database name, dbName:iam',
      'Missing database description, dbName:blog',
    ]);
  });
});

describe('syncDbsSchemaAsync', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('should return the map and write the three keys', async () => {
    const githubV2 = makeGithubV2();
    resolveSchema(githubV2, dbSchema);

    const result = await syncDbsSchemaAsync('tok', 'owner', 'repo');

    expect(result).toEqual({ iam: dbSchema });
    expect(localStorage.getItem(constants.LS_KEY_GITHUB_REPO_PATH)).toBe('dbs');
    expect(localStorage.getItem(constants.LS_KEY_GITHUB_REPO_MODES)).toBe(
      'split-table',
    );
    expect(
      JSON.parse(localStorage.getItem(constants.LS_KEY_DBS_SCHEMA) as string),
    ).toEqual({ iam: dbSchema });
  });

  it('should throw when dbs.json cannot be read, and write nothing', async () => {
    const githubV2 = makeGithubV2();
    githubV2.getDbsCfg.mockRejectedValue(new Error('boom'));

    await expect(syncDbsSchemaAsync('tok', 'owner', 'repo')).rejects.toThrow(
      'Failed to get dbs.json! Reason: boom.',
    );
    expectNothingWritten();
  });

  it('should throw when dbs.json carries no repoPath, and write nothing', async () => {
    const githubV2 = makeGithubV2();
    githubV2.getDbsCfg.mockResolvedValue({
      content: { dbModes: 'split-table' },
      sha: 'sha0',
    });

    await expect(syncDbsSchemaAsync('tok', 'owner', 'repo')).rejects.toThrow(
      'Repo path not found in dbs.json!',
    );
    expectNothingWritten();
  });

  it('should throw when dbs.json carries no dbModes, and write nothing', async () => {
    const githubV2 = makeGithubV2();
    githubV2.getDbsCfg.mockResolvedValue({
      content: {
        repoPath: 'dbs',
      } as unknown as types.DbsCfgContentAndShaType['content'],
      sha: 'sha0',
    });

    await expect(syncDbsSchemaAsync('tok', 'owner', 'repo')).rejects.toThrow(
      'DB modes not found in dbs.json!',
    );
    expectNothingWritten();
  });

  it('should throw InvalidDbsSchemaError for a database without a name', async () => {
    const githubV2 = makeGithubV2();
    resolveSchema(githubV2, { ...dbSchema, name: '' });

    const error = await syncDbsSchemaAsync('tok', 'owner', 'repo').catch(
      (err) => err,
    );

    expect(error).toBeInstanceOf(InvalidDbsSchemaError);
    expect(error.errors).toEqual(['Missing database name, dbName:iam']);
    expectNothingWritten();
  });

  it('should throw InvalidDbsSchemaError for a table with no columns field', async () => {
    const githubV2 = makeGithubV2();
    resolveSchema(githubV2, {
      ...dbSchema,
      // No `columns` field at all — an empty array would not trigger the bug.
      tables: [{ name: 'users' }],
    } as unknown as types.DatabaseSchema);

    await expect(syncDbsSchemaAsync('tok', 'owner', 'repo')).rejects.toThrow(
      'Missing table columns, tableName: users, dbName:iam',
    );
    expectNothingWritten();
  });

  it('should throw InvalidDbsSchemaError for a database with no tables field', async () => {
    const githubV2 = makeGithubV2();
    resolveSchema(githubV2, {
      ...dbSchema,
      tables: undefined,
    } as unknown as types.DatabaseSchema);

    await expect(syncDbsSchemaAsync('tok', 'owner', 'repo')).rejects.toThrow(
      'Missing tables, dbName:iam',
    );
    expectNothingWritten();
  });
});

describe('reloadDbsSchemaAsync', () => {
  beforeEach(() => {
    localStorage.clear();
    // The success path schedules `window.location.reload()` in 3s.
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should build the client from the given connection details', async () => {
    const githubV2 = makeGithubV2();
    resolveSchema(githubV2, dbSchema);

    await reloadDbsSchemaAsync('tok', 'owner', 'repo', makeMessageApi());

    expect(GithubV2Mock).toHaveBeenCalledWith({
      personalAccessToken: 'tok',
      owner: 'owner',
      repoName: 'repo',
    });
  });

  it('should report an error when dbs.json cannot be read', async () => {
    const githubV2 = makeGithubV2();
    githubV2.getDbsCfg.mockRejectedValue(new Error('boom'));
    const messageApi = makeMessageApi();

    await reloadDbsSchemaAsync('tok', 'owner', 'repo', messageApi);

    expect(errMsgMock).toHaveBeenCalledWith(
      expect.stringContaining('Failed to get dbs.json! Reason: boom'),
      expect.anything(),
    );
    expect(githubV2.listDir).not.toHaveBeenCalled();
    expect(localStorage.getItem(constants.LS_KEY_GITHUB_REPO_PATH)).toBeNull();
  });

  it('should stop when dbs.json carries no repoPath', async () => {
    const githubV2 = makeGithubV2();
    githubV2.getDbsCfg.mockResolvedValue({
      content: { dbModes: 'split-table' },
      sha: 'sha0',
    });

    await reloadDbsSchemaAsync('tok', 'owner', 'repo', makeMessageApi());

    expect(errMsgMock).toHaveBeenCalledWith(
      'Repo path not found in dbs.json!',
      expect.anything(),
    );
    expect(githubV2.listDir).not.toHaveBeenCalled();
    expect(localStorage.getItem(constants.LS_KEY_GITHUB_REPO_MODES)).toBeNull();
  });

  it('should stop when dbs.json carries no dbModes', async () => {
    const githubV2 = makeGithubV2();
    githubV2.getDbsCfg.mockResolvedValue({
      // dbs.json is user-editable, so dbModes can be missing at runtime even
      // though DbsCfgType requires it — this test pins that defensive path.
      content: {
        repoPath: 'dbs',
      } as unknown as types.DbsCfgContentAndShaType['content'],
      sha: 'sha0',
    });

    await reloadDbsSchemaAsync('tok', 'owner', 'repo', makeMessageApi());

    expect(errMsgMock).toHaveBeenCalledWith(
      'DB modes not found in dbs.json!',
      expect.anything(),
    );
    expect(githubV2.listDir).not.toHaveBeenCalled();
    expect(localStorage.getItem(constants.LS_KEY_DBS_SCHEMA)).toBeNull();
  });

  it('should save the schema and announce the reload', async () => {
    const githubV2 = makeGithubV2();
    resolveSchema(githubV2, dbSchema);
    const messageApi = makeMessageApi();

    await reloadDbsSchemaAsync('tok', 'owner', 'repo', messageApi);

    expect(githubV2.listDir).toHaveBeenCalledWith('dbs');
    expect(githubV2.getFileContentAndSha).toHaveBeenCalledWith(
      'dbs/iam/dbcfg.json',
    );
    expect(localStorage.getItem(constants.LS_KEY_GITHUB_REPO_PATH)).toBe('dbs');
    expect(localStorage.getItem(constants.LS_KEY_GITHUB_REPO_MODES)).toBe(
      'split-table',
    );
    expect(
      JSON.parse(localStorage.getItem(constants.LS_KEY_DBS_SCHEMA) as string),
    ).toEqual({ iam: dbSchema });
    expect(messageApi.info).toHaveBeenCalledWith(
      'Finish loading DBs schema! Will reload window in 3s!',
    );
    expect(messageApi.error).not.toHaveBeenCalled();
  });

  it('should explain a missing dbcfg.json when GitHub answers 404', async () => {
    const githubV2 = makeGithubV2();
    resolveSchema(githubV2, dbSchema);
    githubV2.getFileContentAndSha.mockRejectedValue(
      Object.assign(new Error('Not Found'), { cause: { status: 404 } }),
    );

    await reloadDbsSchemaAsync('tok', 'owner', 'repo', makeMessageApi());

    expect(errMsgMock).toHaveBeenCalledWith(
      expect.stringContaining(
        'Database config file dbcfg.json not found for database "iam"',
      ),
      expect.anything(),
    );
    expect(localStorage.getItem(constants.LS_KEY_DBS_SCHEMA)).toBeNull();
  });

  it('should pass on the raw error when GitHub fails for another reason', async () => {
    const githubV2 = makeGithubV2();
    resolveSchema(githubV2, dbSchema);
    githubV2.getFileContentAndSha.mockRejectedValue(new Error('rate limited'));

    await reloadDbsSchemaAsync('tok', 'owner', 'repo', makeMessageApi());

    expect(errMsgMock).toHaveBeenCalledWith(
      expect.stringContaining('Failed to get DB schema! rate limited'),
      expect.anything(),
    );
  });

  describe('schema validation', () => {
    const invalidSchemas: { label: string; db: unknown }[] = [
      {
        label: 'a missing database name',
        db: { ...dbSchema, name: '' },
      },
      {
        label: 'a missing database description',
        db: { ...dbSchema, description: '' },
      },
      {
        label: 'a table without a name',
        db: { ...dbSchema, tables: [{ ...table, name: '' }] },
      },
      {
        label: 'a column without an id',
        db: {
          ...dbSchema,
          tables: [{ ...table, columns: [{ ...table.columns[0], id: '' }] }],
        },
      },
      {
        label: 'a column without a name',
        db: {
          ...dbSchema,
          tables: [{ ...table, columns: [{ ...table.columns[0], name: '' }] }],
        },
      },
      {
        label: 'a column without a type',
        db: {
          ...dbSchema,
          tables: [{ ...table, columns: [{ ...table.columns[0], type: '' }] }],
        },
      },
    ];

    invalidSchemas.forEach(({ label, db }) => {
      it(`should refuse to save a schema with ${label}`, async () => {
        const githubV2 = makeGithubV2();
        resolveSchema(githubV2, db as types.DatabaseSchema);
        const messageApi = makeMessageApi();

        await reloadDbsSchemaAsync('tok', 'owner', 'repo', messageApi);

        expect(messageApi.error).toHaveBeenCalledWith(
          'DB schema is invalid! Will not save to localStorage!',
        );
        expect(localStorage.getItem(constants.LS_KEY_DBS_SCHEMA)).toBeNull();
      });
    });

    it('should report a table without a columns field instead of throwing', async () => {
      // Used to be a TypeError: the guard pushed "Missing table columns" and
      // then called `table.columns.forEach` anyway, so the message never
      // survived to the caller.
      const githubV2 = makeGithubV2();
      resolveSchema(githubV2, {
        ...dbSchema,
        // No `columns` field at all — an empty array would not trigger the bug.
        tables: [{ name: 'users' }],
      } as unknown as types.DatabaseSchema);
      const messageApi = makeMessageApi();

      await expect(
        reloadDbsSchemaAsync('tok', 'owner', 'repo', messageApi),
      ).resolves.toBeUndefined();
      expect(messageApi.error).toHaveBeenCalledWith(
        'DB schema is invalid! Will not save to localStorage!',
      );
      expect(localStorage.getItem(constants.LS_KEY_DBS_SCHEMA)).toBeNull();
    });

    it('should report a database without a tables field instead of throwing', async () => {
      const githubV2 = makeGithubV2();
      resolveSchema(githubV2, {
        ...dbSchema,
        tables: undefined,
      } as unknown as types.DatabaseSchema);
      const messageApi = makeMessageApi();

      await expect(
        reloadDbsSchemaAsync('tok', 'owner', 'repo', messageApi),
      ).resolves.toBeUndefined();
      expect(messageApi.error).toHaveBeenCalledWith(
        'DB schema is invalid! Will not save to localStorage!',
      );
      expect(localStorage.getItem(constants.LS_KEY_DBS_SCHEMA)).toBeNull();
    });
  });
});
