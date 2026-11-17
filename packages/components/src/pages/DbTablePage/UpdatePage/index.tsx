import React, { useContext, useEffect, useState } from 'react';

import { utils as githubUtils, types } from '@db-man/github';
import { message, Spin, Skeleton } from 'antd';

import SharedFeedbackAlert from '../../../components/SharedFeedbackAlert';
import CommitSuccessMessage from '../../../components/CommitSuccessMessage';
import { useCommitGuard } from '../../../components/CommitConfirm/useCommitGuard';
import * as utils from '../../../utils';
import { buildErrorMessage } from '../../../utils/errorMessage';
import EditorBody from '../../../components/EditorBody';
import PageContext from '../../../contexts/page';
import { getNewRows } from './helpers';
import { RowType } from '../../../types/Data';

const UpdatePage = () => {
  const [messageApi, contextHolder] = message.useMessage();
  const { guard, modal, isConfirming } = useCommitGuard();
  const { primaryKey, appModes, dbName, tableName, githubDbV2 } =
    useContext(PageContext);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: React.ReactNode;
  } | null>(null);

  // all rows in table data file
  const [tableFileLoading, setTableFileLoading] = useState('');
  const [rows, setRows] = useState<RowType[]>([]);
  const [tableFileSha, setTableFileSha] =
    useState<types.UpdateFileType['sha']>(undefined);

  const [recordFileLoading, setRecordFileLoading] = useState('');
  const [record, setRecord] = useState<RowType>({});
  const [recordFileSha, setRecordFileSha] = useState<types.RowRev | null>(null);

  const [loading, setLoading] = useState('');

  useEffect(() => {
    getData();
  }, []);

  /**
   * `updateTableFileAsync`
   *   to update the whole table file, it's too big, and take more time to get the response from server
   * `updateRecordFileAsync`
   *   to only update record file, file is small, so get response quickly,
   *   but backend (github action) need to merge several record files into big table file after this update
   */
  const handleFormSubmit = (formValues: RowType) => {
    if (isSplitTable()) {
      updateRecordFileAsync(formValues);
    } else {
      updateTableFileAsync(formValues);
    }
  };

  const handleDelete = (formValues: RowType) => {
    if (isSplitTable()) {
      deleteRecordFileAsync(formValues);
    } else {
      messageApi.info('Only supported in split-table mode!');
    }
  };

  /**
   * If primary key is "itemId", and this field value is "foo", then return "foo"
   */
  const currentId = () => {
    return utils.getUrlParams()[primaryKey];
  };

  const isSplitTable = () => {
    return appModes.indexOf('split-table') !== -1;
  };

  const getRecord = () => {
    if (isSplitTable()) {
      return record;
    }
    return (
      rows.find((row) =>
        utils.isSamePrimaryKey(row[primaryKey], currentId()),
      ) || ({} as RowType)
    );
  };

  /*
   * Example URL: http://localhost:3000/iam/users/update?userId=1744820403529&__replace_fields__={"tags":["foo","bar"]}
   * The __replace_fields__ query parameter is used to override form values before rendering.
   */
  const getReplacedRecord = (formValues: RowType) => {
    const replaceFields = utils.getUrlParams().__replace_fields__;
    if (!replaceFields) {
      return formValues;
    }
    try {
      const replaceFieldsObj = JSON.parse(replaceFields);
      return { ...formValues, ...replaceFieldsObj };
    } catch (err) {
      console.error('getReplacedRecord, err:', err);
      return formValues;
    }
  };

  const tips = () => {
    const tips = [];
    if (tableFileLoading) tips.push(tableFileLoading);
    if (recordFileLoading) tips.push(recordFileLoading);
    return tips;
  };

  const updateTableFileAsync = async (formValues: RowType) => {
    const newRows = getNewRows(formValues, [...rows], primaryKey, currentId());

    // The whole table file goes to the default branch in one commit, so align
    // the rows by primary key and let the user see the one row that changes.
    const confirmed = await guard({
      title: 'Update table file',
      targetPath: githubDbV2!.getTableDataPath(dbName, tableName),
      baseline: rows,
      next: newRows,
      options: { arrayKey: primaryKey },
    });
    if (!confirmed) {
      return;
    }

    setLoading('Updating table file...');
    setFeedback(null);
    try {
      const { commit } = await githubDbV2!.updateTableFile(
        dbName,
        tableName,
        newRows,
        tableFileSha,
      );

      setFeedback({
        type: 'success',
        message: (
          <CommitSuccessMessage message="Record saved." url={commit.html_url} />
        ),
      });
    } catch (err) {
      console.error('updateTableFile, err:', err);
      setFeedback({
        type: 'error',
        message: buildErrorMessage(
          'Failed to update table file on server!',
          err,
        ),
      });
    }

    setLoading('');
  };

  const updateRecordFileAsync = async (formValues: RowType) => {
    if (!recordFileSha) {
      setFeedback({
        type: 'error',
        message: `Record file sha is null, cannot update record file ${dbName}/${tableName}/${currentId()}`,
      });
      return;
    }

    // Build the payload before asking, so the dialog shows exactly what will be
    // written — `updatedAt` included.
    const nextRecord = {
      ...formValues,
      updatedAt: githubUtils.formatDate(new Date()),
    };

    const confirmed = await guard({
      title: 'Update record file',
      targetPath: githubDbV2!.getRowPath(dbName, tableName, currentId()),
      baseline: record,
      next: nextRecord,
    });
    if (!confirmed) {
      return;
    }

    setLoading('Updating record file...');
    setFeedback(null);
    try {
      const { commit } = await githubDbV2!.updateRow(
        dbName,
        tableName,
        formValues[primaryKey],
        nextRecord,
        recordFileSha,
      );

      setFeedback({
        type: 'success',
        message: (
          <CommitSuccessMessage message="Record saved." url={commit.html_url} />
        ),
      });
    } catch (err) {
      console.error('updateRow, err:', err);
      setFeedback({
        type: 'error',
        message: buildErrorMessage(
          'Failed to update record file on server!',
          err,
        ),
      });
    }

    setLoading('');
  };

  const deleteRecordFileAsync = async (formValues: RowType) => {
    if (!recordFileSha) {
      setFeedback({
        type: 'error',
        message: `Record file sha is null, cannot delete record file ${dbName}/${tableName}/${currentId()}`,
      });
      return;
    }

    const recordPath = githubDbV2!.getRowPath(
      dbName,
      tableName,
      formValues[primaryKey],
    );

    // The old confirmation said only "Are you sure to delete?" — not which
    // record, not which file. This one does.
    const confirmed = await guard({
      title: 'Delete record file',
      targetPath: recordPath,
      warning: `This deletes ${recordPath} (${primaryKey}=${currentId()}).`,
    });
    if (!confirmed) {
      return;
    }

    setLoading('Deleting record file...');
    setFeedback(null);
    try {
      const { commit } = await githubDbV2!.deleteRow(
        dbName,
        tableName,
        formValues[primaryKey],
        recordFileSha,
      );

      setFeedback({
        type: 'success',
        message: (
          <CommitSuccessMessage
            message="Record deleted."
            url={commit.html_url}
          />
        ),
      });
    } catch (err) {
      console.error('deleteRow, err:', err);
      setFeedback({
        type: 'error',
        message: buildErrorMessage(
          'Failed to delete record file on server!',
          err,
        ),
      });
    }

    setLoading('');
  };

  // Get single record file or whole table file
  const getData = () => {
    const ps = [];
    if (isSplitTable()) {
      // When in split-table mode, whole table file is too big to download and cost a lot of time to download
      ps.push(getRecordFileAsync());
    } else {
      ps.push(getTableFileAsync());
    }
    Promise.all(ps);
  };

  const getTableFileAsync = async () => {
    setTableFileLoading(`Loading ${dbName}/${tableName} ...`);
    try {
      const { content: rows, sha: tableFileSha } =
        await githubDbV2!.getTableRows(dbName, tableName);
      setRows(rows);
      setTableFileSha(tableFileSha);
    } catch (err) {
      console.error('getTableRows, error:', err);
      setFeedback({
        type: 'error',
        message: buildErrorMessage(
          'Failed to get table file from server!',
          err,
        ),
      });
    }
    setTableFileLoading('');
  };

  const getRecordFileAsync = async () => {
    setRecordFileLoading(`Loading ${dbName}/${tableName}/${currentId()}`);
    try {
      const res = await githubDbV2!.getRow(dbName, tableName, currentId());
      if (res && res.row) {
        setRecordFileSha(res.rev);
        setRecord(res.row);
      } else {
        setFeedback({
          type: 'error',
          message: `Record not found in ${dbName}/${tableName}/${currentId()}`,
        });
      }
    } catch (err) {
      console.error('getRow, error:', err);
      setFeedback({
        type: 'error',
        message: buildErrorMessage('Failed to get file from server!', err),
      });
    }
    setRecordFileLoading('');
  };

  const renderAlert = () => {
    return (
      <SharedFeedbackAlert
        feedback={feedback}
        onClose={() => setFeedback(null)}
      />
    );
  };

  const renderForm = () => {
    if (tips().length) {
      return <Spin tip={tips().join(',')}>Loading...</Spin>;
    }
    const record = getReplacedRecord(getRecord());
    if (!record[primaryKey]) {
      return null;
    }
    return (
      <EditorBody
        defaultValues={record}
        rows={rows}
        loading={!!loading || isConfirming}
        onSubmit={handleFormSubmit}
        onDelete={handleDelete}
      />
    );
  };

  return (
    <div className="update-page-body-component">
      {contextHolder}
      {modal}
      <Skeleton loading={tips().length > 0}>
        {renderAlert()}
        {renderForm()}
      </Skeleton>
    </div>
  );
};

export default UpdatePage;
