import { useContext, useState } from 'react';

import { Tabs, Button, Alert, message } from 'antd';
import { types } from '@db-man/github';

import CommonPageContext from '../../contexts/commonPage';
import { useAppContext } from '../../contexts/AppContext';
import JsonEditor, { FormValueType } from '../../components/JsonEditor';
import { obj2str } from '../../components/EditorBody/helpers';
import StringFormFieldValue from '../../components/StringFormFieldValue';
import CommitSuccessMessage from '../../components/CommitSuccessMessage';
import {
  syncDbsSchemaAsync,
  validateDbsSchema,
} from '../../pages/Settings/helpers';

import * as constants from '../../constants';

const defaultFormValues: FormValueType = {
  name: '',
  description: '',
  tables: [],
};

const CreateDbPage = () => {
  const { githubDbV2 } = useContext(CommonPageContext);
  const { setDbs } = useAppContext();
  const [messageApi, contextHolder] = message.useMessage();

  const [formValues, setFormValues] = useState(defaultFormValues);
  const [jsonStr, setJsonStr] = useState(obj2str(defaultFormValues));
  const [saveLoading, setSaveLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const changeBothFormAndJsonEditor = (newFormValues: FormValueType) => {
    setFormValues(newFormValues);
    setJsonStr(obj2str(newFormValues));
  };

  const handleInputChange = (key: string) => (val: string /* ,event */) => {
    changeBothFormAndJsonEditor({
      ...formValues,
      [key]: val,
    });
  };

  const handleFormSubmit = async () => {
    const dbConfig = {
      ...formValues,
    } as types.DatabaseSchema;

    // Refuse to commit something the sync would reject seconds later: the schema
    // validation is all-or-nothing, so one bad dbcfg.json leaves every db out of
    // localStorage and the new one would never reach the nav.
    const errors = validateDbsSchema({ [dbConfig.name]: dbConfig });
    if (errors.length) {
      setErrorMessage(errors.join(' '));
      return;
    }

    const token =
      localStorage.getItem(constants.LS_KEY_GITHUB_PERSONAL_ACCESS_TOKEN) || '';
    const owner = localStorage.getItem(constants.LS_KEY_GITHUB_OWNER) || '';
    const repo = localStorage.getItem(constants.LS_KEY_GITHUB_REPO_NAME) || '';

    setSaveLoading(true);
    try {
      const _result = await githubDbV2?.createDatabaseSchema(dbConfig);

      if (!_result) return;

      messageApi.success(
        <CommitSuccessMessage
          message="Database schema created."
          url={_result.commit.html_url}
        />,
        10,
      );

      // A separate try on purpose: the commit has already happened, so a failure
      // to re-read the schema must never be reported as "create failed".
      try {
        const dbsSchema = await syncDbsSchemaAsync(token, owner, repo);
        setDbs(dbsSchema);
        if (!dbsSchema[dbConfig.name]) {
          messageApi.warning(
            'Committed, but the GitHub directory listing does not show this database yet. Retry from Settings → Reload schema in a minute.',
            10,
          );
        }
      } catch (err) {
        messageApi.warning(
          `Committed to GitHub, but the local schema was not refreshed: ${
            err instanceof Error ? err.message : 'Unknown error'
          }`,
        );
      }

      // Cleared either way: without the page reload a second click would PUT the
      // same path again and surface as "Failed to create database schema".
      changeBothFormAndJsonEditor(defaultFormValues);
    } catch (err) {
      console.error('createDatabaseSchema, err:', err);
      setErrorMessage('Failed to create database schema on server!');
    } finally {
      setSaveLoading(false);
    }
  };

  const tabsItems = [
    {
      label: 'Form',
      key: 'form',
      children: (
        <div className="dbm-form">
          <div className="dbm-form-field dbm-string-form-field">
            <b>Name</b>:{' '}
            <StringFormFieldValue
              value={formValues.name}
              onChange={handleInputChange('name')}
            />
          </div>
          <div className="dbm-form-field dbm-string-form-field">
            <b>Description</b>:{' '}
            <StringFormFieldValue
              value={formValues.description}
              onChange={handleInputChange('description')}
            />
          </div>
        </div>
      ),
    },
    {
      label: 'JSON',
      key: 'json',
      children: (
        <JsonEditor
          value={jsonStr}
          onTextAreaChange={setJsonStr}
          onJsonObjectChange={setFormValues}
          onSave={() => {
            handleFormSubmit();
          }}
        />
      ),
    },
  ];

  return (
    <div className="create-db-page">
      {contextHolder}
      <h1>Create Database</h1>
      {errorMessage && <Alert message={errorMessage} type="error" />}
      <Tabs defaultActiveKey="form" items={tabsItems} />
      <div className="dbm-action-buttons">
        <Button
          type="primary"
          disabled={saveLoading}
          loading={saveLoading}
          onClick={handleFormSubmit}
        >
          Create
        </Button>
      </div>
    </div>
  );
};

export default CreateDbPage;
