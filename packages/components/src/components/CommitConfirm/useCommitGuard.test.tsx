import React from 'react';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { useCommitGuard } from './useCommitGuard';

const Harness = ({
  onSettled,
  baseline,
  next,
  warning,
}: {
  onSettled: (confirmed: boolean) => void;
  baseline?: unknown;
  next?: unknown;
  warning?: string;
}) => {
  const { guard, modal, isConfirming } = useCommitGuard();

  return (
    <div>
      <button
        onClick={() => {
          guard({
            title: 'Save table schema',
            targetPath: 'db_files_dir/iam/dbcfg.json',
            baseline,
            next,
            warning,
          }).then(onSettled);
        }}
      >
        run
      </button>
      <span data-testid="confirming">{String(isConfirming)}</span>
      {modal}
    </div>
  );
};

describe('useCommitGuard', () => {
  it('resolves true after Confirm and resets isConfirming', async () => {
    const onSettled = jest.fn();
    render(
      <Harness
        onSettled={onSettled}
        baseline={{ name: 'foo' }}
        next={{ name: 'bar' }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'run' }));

    expect(await screen.findByText('Changed (1)')).toBeInTheDocument();
    expect(screen.getByTestId('confirming')).toHaveTextContent('true');

    fireEvent.click(screen.getByRole('button', { name: 'Confirm & commit' }));

    await waitFor(() => expect(onSettled).toHaveBeenCalledWith(true));
    expect(screen.getByTestId('confirming')).toHaveTextContent('false');
  });

  it('resolves false after Cancel', async () => {
    const onSettled = jest.fn();
    render(
      <Harness
        onSettled={onSettled}
        baseline={{ name: 'foo' }}
        next={{ name: 'bar' }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'run' }));
    expect(await screen.findByText('Changed (1)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(onSettled).toHaveBeenCalledWith(false));
    expect(screen.getByTestId('confirming')).toHaveTextContent('false');
  });

  it('settles a superseded call with false instead of leaving it hanging', async () => {
    const onSettled = jest.fn();
    render(
      <Harness
        onSettled={onSettled}
        baseline={{ name: 'foo' }}
        next={{ name: 'bar' }}
      />,
    );

    const run = screen.getByRole('button', { name: 'run' });
    fireEvent.click(run);
    expect(await screen.findByText('Changed (1)')).toBeInTheDocument();

    // Asking again supersedes the first call. Its `await` must come back, or
    // the caller's Save button stays in loading forever.
    fireEvent.click(run);
    await waitFor(() => expect(onSettled).toHaveBeenCalledWith(false));

    fireEvent.click(screen.getByRole('button', { name: 'Confirm & commit' }));
    await waitFor(() => expect(onSettled).toHaveBeenCalledWith(true));
  });

  it('resolves false without opening a dialog when nothing changed', async () => {
    const onSettled = jest.fn();
    render(
      <Harness
        onSettled={onSettled}
        // Only an automatically stamped field differs, which the default
        // `ignoreKeys` swallows — a click on Save would otherwise produce an
        // empty commit.
        baseline={{ name: 'foo', updatedAt: '2021-01-01 00:00:00' }}
        next={{ name: 'foo', updatedAt: '2021-01-02 00:00:00' }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'run' }));

    await waitFor(() => expect(onSettled).toHaveBeenCalledWith(false));
    expect(
      screen.queryByRole('button', { name: 'Confirm & commit' }),
    ).toBeNull();
    expect(screen.getByTestId('confirming')).toHaveTextContent('false');
  });
});
