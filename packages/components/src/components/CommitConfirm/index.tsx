import React, { useEffect, useState } from 'react';

import { Alert, Checkbox, Modal, Typography } from 'antd';

import { DiffEntry, PayloadDiff } from './helpers';

const { Text } = Typography;

/** Above this, a section is truncated — a table-wide diff must not blow up the DOM. */
export const MAX_ENTRIES_PER_SECTION = 50;

const MAX_VALUE_LENGTH = 120;

export type CommitConfirmProps = {
  open: boolean;
  title: string;
  /** The file about to be written, e.g. `db_files_dir/iam/dbcfg.json`. */
  targetPath: string;
  /** Omit for the delete flow, which passes `warning` instead. */
  diff?: PayloadDiff;
  warning?: React.ReactNode;
  onCancel: () => void;
  onConfirm: () => void;
};

const truncate = (text: string) =>
  text.length > MAX_VALUE_LENGTH
    ? `${text.slice(0, MAX_VALUE_LENGTH)}…`
    : text;

const formatValue = (value: unknown): string => {
  if (value === undefined) {
    return '—';
  }
  // Strings are shown bare: quoting them adds noise on the line the user is
  // actually reading ("foo → bar", not "\"foo\" → \"bar\"").
  if (typeof value === 'string') {
    return truncate(value === '' ? '""' : value);
  }
  let text: string;
  try {
    text = JSON.stringify(value);
  } catch (err) {
    // Circular or otherwise unserialisable: show something rather than throwing
    // while the user is trying to read a diff.
    return String(value);
  }
  if (text === undefined) {
    // This covers functions and symbols.
    return String(value);
  }
  return truncate(text);
};

const DiffSection = ({
  label,
  entries,
  showValue,
}: {
  label: string;
  entries: DiffEntry[];
  showValue: (entry: DiffEntry) => string;
}) => {
  if (entries.length === 0) {
    return null;
  }
  const shown = entries.slice(0, MAX_ENTRIES_PER_SECTION);
  const hidden = entries.length - shown.length;

  return (
    <section className="commit-confirm-section">
      <div>
        <Text strong>{`${label} (${entries.length})`}</Text>
      </div>
      <ul className="commit-confirm-list">
        {shown.map((entry, index) => (
          <li key={`${entry.path}-${index}`}>
            <Text code>{entry.path}</Text>{' '}
            <Text type="secondary">{showValue(entry)}</Text>
          </li>
        ))}
      </ul>
      {hidden > 0 && <Text type="secondary">{`…and ${hidden} more`}</Text>}
    </section>
  );
};

const CommitConfirm: React.FC<CommitConfirmProps> = (props) => {
  const { open, title, targetPath, diff, warning, onCancel, onConfirm } = props;
  const [acknowledged, setAcknowledged] = useState(false);

  // Every opening starts unacknowledged: the checkbox is a per-save decision,
  // not a preference.
  useEffect(() => {
    if (open) {
      setAcknowledged(false);
    }
  }, [open]);

  const removed = diff?.removed ?? [];
  const needsAcknowledgement = removed.length > 0;

  return (
    <Modal
      open={open}
      title={title}
      okText="Confirm & commit"
      cancelText="Cancel"
      onCancel={onCancel}
      onOk={onConfirm}
      okButtonProps={{ disabled: needsAcknowledgement && !acknowledged }}
      width={720}
    >
      <div className="commit-confirm-body">
        <div>
          <Text type="secondary">Writing to </Text>
          <Text code>{targetPath}</Text>
        </div>

        {warning && (
          <Alert type="warning" showIcon message={warning} style={{ marginTop: 12 }} />
        )}

        {needsAcknowledgement && (
          <Alert
            type="error"
            showIcon
            style={{ marginTop: 12 }}
            message={`This save will delete ${removed.length} ${
              removed.length === 1 ? 'property' : 'properties'
            }.`}
          />
        )}

        {diff && (
          <div className="commit-confirm-diff" style={{ marginTop: 12 }}>
            <DiffSection
              label="Removed"
              entries={diff.removed}
              showValue={(entry) => formatValue(entry.before)}
            />
            <DiffSection
              label="Changed"
              entries={diff.changed}
              showValue={(entry) =>
                `${formatValue(entry.before)} → ${formatValue(entry.after)}`
              }
            />
            <DiffSection
              label="Added"
              entries={diff.added}
              showValue={(entry) => formatValue(entry.after)}
            />
          </div>
        )}

        {needsAcknowledgement && (
          <Checkbox
            className="commit-confirm-ack"
            style={{ marginTop: 12 }}
            aria-label="I understand these properties will be deleted."
            checked={acknowledged}
            onChange={(event) => setAcknowledged(event.target.checked)}
          >
            I understand these properties will be deleted.
          </Checkbox>
        )}
      </div>
    </Modal>
  );
};

export default CommitConfirm;
