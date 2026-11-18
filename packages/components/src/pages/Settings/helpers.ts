import { GithubV2, types } from '@db-man/github';
import { message } from 'antd';
import { MessageInstance } from 'antd/es/message/interface';

import * as constants from '../../constants';
import { errMsg } from '../../utils';

const loadDbsSchemaAsync = async (githubV2: GithubV2, repoPath: string) => {
  // Get all db names in root dir, db name is sub dir name
  // e.g. files=[{name: 'iam'}]
  const files: types.FileOrDir[] = await githubV2.listDir(repoPath);

  const dbsSchema: types.DatabaseMap = {
    /**
     * key must be:
     * - Top Nav title name
     * - Folder name in https://github.com/{user_name}/{repo_name}/tree/main/{path}
     */
    // iam: {name: 'iam', description: 'iam desc', tables: [{ name: "users", columns: [] }]},
  };

  // Loop get all table schema
  await Promise.all(
    files
      .map(({ name }: { name: string }) => name)
      .map((dbName: string) => {
        return githubV2
          .getFileContentAndSha(
            `${repoPath}/${dbName}/${constants.DB_CFG_FILENAME}`,
          )
          .then((res: any) => {
            const databaseSchema: types.DatabaseSchema = res.content;
            dbsSchema[dbName] = databaseSchema;
          })
          .catch((err: unknown) => {
            if (
              err &&
              typeof err === 'object' &&
              'cause' in err &&
              typeof err.cause === 'object' &&
              err.cause &&
              'status' in err.cause &&
              err.cause.status === 404
            ) {
              throw new Error(
                `Database config file ${constants.DB_CFG_FILENAME} not found for database "${dbName}"`,
              );
            }
            throw err;
          });
      }),
  );

  return dbsSchema;
};

/**
 * A dbcfg.json was read fine but does not satisfy the schema contract.
 *
 * Kept as its own class so callers can tell this apart from a read failure:
 * the two get different messages, and the invalid case is the one where nothing
 * must be written to localStorage.
 */
export class InvalidDbsSchemaError extends Error {
  constructor(public readonly errors: string[]) {
    super(errors.join('\n'));
    this.name = 'InvalidDbsSchemaError';
  }
}

/**
 * Pure: returns every problem it finds, reports nothing, writes nothing.
 *
 * A missing `tables` / `columns` field is reported as a problem of its own; it
 * must never fall through into the inner `forEach`, which is what used to throw
 * a `TypeError` and hide the friendly message behind a crash.
 */
export const validateDbsSchema = (dbsSchema: types.DatabaseMap): string[] => {
  const errors: string[] = [];

  Object.keys(dbsSchema).forEach((dbName) => {
    const dbSchema = dbsSchema[dbName];
    if (!dbSchema) {
      errors.push(`Missing database config, dbName:${dbName}`);
      return;
    }
    if (!dbSchema.name) {
      errors.push(`Missing database name, dbName:${dbName}`);
    }
    if (!dbSchema.description) {
      errors.push(`Missing database description, dbName:${dbName}`);
    }

    const tables = dbSchema.tables;
    if (!tables) {
      errors.push(`Missing tables, dbName:${dbName}`);
      return;
    }

    tables.forEach((table, index) => {
      if (!table.name) {
        errors.push(`Missing table name, dbName:${dbName}, index:${index}`);
      }
      if (!table.columns) {
        errors.push(
          `Missing table columns, tableName: ${table.name}, dbName:${dbName}`,
        );
        return;
      }
      table.columns.forEach((column, colIndex) => {
        if (!column.id) {
          errors.push(
            `Missing column id, tableName: ${table.name}, dbName:${dbName}, colIndex:${colIndex}`,
          );
        }
        if (!column.name) {
          errors.push(
            `Missing column name, tableName: ${table.name}, dbName:${dbName}, colIndex:${colIndex}`,
          );
        }
        if (!column.type) {
          errors.push(
            `Missing column type, tableName: ${table.name}, dbName:${dbName}, colIndex:${colIndex}`,
          );
        }
      });
    });
  });

  return errors;
};

export const saveConnectionToLocalStorage = (
  token: string,
  owner: string,
  repo: string,
) => {
  // Set db connection info
  localStorage.setItem(constants.LS_KEY_GITHUB_OWNER, owner);
  localStorage.setItem(constants.LS_KEY_GITHUB_REPO_NAME, repo);
  localStorage.setItem(constants.LS_KEY_GITHUB_PERSONAL_ACCESS_TOKEN, token);
};

/**
 * Read `dbs.json` and every `dbcfg.json` from GitHub and, only if the whole
 * result validates, write the three localStorage keys. Returns the map.
 *
 * Throws on every failure and writes nothing in that case — validation runs
 * before the writes, so a half-updated snapshot cannot exist. Emits no message:
 * the callers report differently (Settings reloads the page, a create shows an
 * inline warning).
 */
export const syncDbsSchemaAsync = async (
  token: string,
  owner: string,
  repoName: string,
): Promise<types.DatabaseMap> => {
  const githubV2 = new GithubV2({
    personalAccessToken: token,
    owner,
    repoName,
  });

  let dbsCfg;
  try {
    // get repo path from dbs.json in repo root dir
    // in this file will tell where to find all db files
    // TODO: test this with non split-table mode
    dbsCfg = await githubV2.getDbsCfg();
  } catch (err) {
    throw new Error(
      `Failed to get dbs.json! Reason: ${
        err instanceof Error ? err.message : 'Unknown error'
      }.`,
    );
  }

  const repoPath = dbsCfg.content.repoPath;
  if (!repoPath) {
    throw new Error('Repo path not found in dbs.json!');
  }

  const dbModes = dbsCfg.content.dbModes;
  if (!dbModes) {
    throw new Error('DB modes not found in dbs.json!');
  }

  let dbsSchema;
  try {
    dbsSchema = await loadDbsSchemaAsync(githubV2, repoPath);
  } catch (err) {
    throw new Error(
      `Failed to get DB schema! ${
        err instanceof Error ? err.message : 'Unknown error'
      }.`,
    );
  }

  const errors = validateDbsSchema(dbsSchema);
  if (errors.length) {
    throw new InvalidDbsSchemaError(errors);
  }

  localStorage.setItem(constants.LS_KEY_GITHUB_REPO_PATH, repoPath);
  localStorage.setItem(constants.LS_KEY_GITHUB_REPO_MODES, dbModes);
  localStorage.setItem(constants.LS_KEY_DBS_SCHEMA, JSON.stringify(dbsSchema));

  return dbsSchema;
};

/**
 * Settings-only: sync, then reload the window.
 *
 * The reload is deliberate here and only here — switching connection changes
 * token/owner/repo, and every client in the tree was built from the old ones,
 * so a full reset is the honest action.
 */
export const reloadDbsSchemaAsync = async (
  token: string,
  owner: string,
  repoName: string,
  messageApi: MessageInstance,
) => {
  messageApi.info('Start loading DBs schema...');

  try {
    await syncDbsSchemaAsync(token, owner, repoName);
  } catch (err) {
    if (err instanceof InvalidDbsSchemaError) {
      message.warning(err.errors.join('\n'), 20);
      messageApi.error('DB schema is invalid! Will not save to localStorage!');
      return;
    }
    errMsg(err instanceof Error ? err.message : 'Unknown error', err as Error);
    return;
  }

  messageApi.info('Finish loading DBs schema! Will reload window in 3s!');
  setTimeout(() => {
    window.location.reload();
  }, 3000);
};
