import React from 'react';

import { fireEvent, render, screen } from '@testing-library/react';

import CommitConfirm from '.';
import { PayloadDiff } from './helpers';

const buildDiff = (): PayloadDiff => ({
  removed: [
    { path: 'columns[0]["type:listPage"]', before: 'Link' },
    { path: 'columns[0]["ui:listPage:isFilter"]', before: true },
  ],
  changed: [{ path: 'name', before: 'foo', after: 'bar' }],
  added: [{ path: 'description', after: 'a new field' }],
});

const renderConfirm = (props: Partial<React.ComponentProps<typeof CommitConfirm>> = {}) => {
  const onCancel = jest.fn();
  const onConfirm = jest.fn();
  render(
    <CommitConfirm
      open
      title="Save table schema"
      targetPath="db_files_dir/iam/dbcfg.json"
      onCancel={onCancel}
      onConfirm={onConfirm}
      {...props}
    />,
  );
  return { onCancel, onConfirm };
};

describe('CommitConfirm', () => {
  it('renders the three sections and the target path', () => {
    renderConfirm({ diff: buildDiff() });

    expect(screen.getByText('db_files_dir/iam/dbcfg.json')).toBeInTheDocument();
    expect(screen.getByText('Removed (2)')).toBeInTheDocument();
    expect(screen.getByText('Changed (1)')).toBeInTheDocument();
    expect(screen.getByText('Added (1)')).toBeInTheDocument();
    expect(
      screen.getByText('columns[0]["type:listPage"]'),
    ).toBeInTheDocument();
    expect(screen.getByText('foo → bar')).toBeInTheDocument();
    // Two deletions are on the list, so the button is not clickable yet — that
    // is the next test's subject.
    expect(
      screen.getByRole('button', { name: 'Confirm & commit' }),
    ).toBeInTheDocument();
  });

  it('keeps Confirm disabled until the deletions are acknowledged', () => {
    const { onConfirm } = renderConfirm({ diff: buildDiff() });

    expect(
      screen.getByText('This save will delete 2 properties.'),
    ).toBeInTheDocument();

    const confirmButton = screen.getByRole('button', {
      name: 'Confirm & commit',
    });
    expect(confirmButton).toBeDisabled();

    fireEvent.click(
      screen.getByRole('checkbox', {
        name: 'I understand these properties will be deleted.',
      }),
    );
    expect(confirmButton).toBeEnabled();

    fireEvent.click(confirmButton);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('renders only the warning when there is no diff (delete flow)', () => {
    renderConfirm({ warning: 'This deletes db_files_dir/iam/users/1.json' });

    expect(
      screen.getByText('This deletes db_files_dir/iam/users/1.json'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Removed/)).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Confirm & commit' }),
    ).toBeEnabled();
  });
});
