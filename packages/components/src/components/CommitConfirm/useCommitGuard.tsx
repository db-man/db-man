import React, { useCallback, useRef, useState } from 'react';

import { message } from 'antd';

import CommitConfirm from './index';
import { DiffOptions, PayloadDiff, diffPayload, isDiffEmpty } from './helpers';

export type GuardParams = {
  title: string;
  targetPath: string;
  /** Omit both `baseline` and `next` for the delete flow, which uses `warning`. */
  baseline?: unknown;
  next?: unknown;
  options?: DiffOptions;
  warning?: React.ReactNode;
};

type Pending = {
  title: string;
  targetPath: string;
  diff?: PayloadDiff;
  warning?: React.ReactNode;
};

/**
 * Puts a human in front of every write: the caller passes what it read and what
 * it is about to write, and only gets `true` back once the user has seen the
 * difference and confirmed.
 *
 * ```tsx
 * const { guard, modal, isConfirming } = useCommitGuard();
 * ...
 * const ok = await guard({ title, targetPath, baseline, next });
 * if (!ok) return;
 * // ...the original write call, untouched
 * return <>{modal}{...}</>;
 * ```
 *
 * `modal` has to be rendered: it carries both the dialog and the `message`
 * context holder, and it is the only place the promise can be settled from.
 */
export const useCommitGuard = () => {
  const [messageApi, contextHolder] = message.useMessage();
  const [pending, setPending] = useState<Pending | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const resolverRef = useRef<((confirmed: boolean) => void) | null>(null);

  const settle = useCallback((confirmed: boolean) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setPending(null);
    setIsConfirming(false);
    if (resolve) {
      resolve(confirmed);
    }
  }, []);

  const guard = useCallback(
    (params: GuardParams): Promise<boolean> => {
      // A second call supersedes the first. Settling the first with `false` is
      // what keeps its caller's `await` from hanging forever — an unresolved
      // promise would leave `isConfirming` true and the Save button spinning.
      const superseded = resolverRef.current;
      resolverRef.current = null;
      if (superseded) {
        superseded(false);
      }

      const { title, targetPath, baseline, next, options, warning } = params;

      if (baseline !== undefined && next !== undefined) {
        const diff = diffPayload(baseline, next, options);
        if (isDiffEmpty(diff)) {
          setPending(null);
          setIsConfirming(false);
          messageApi.info('No changes, nothing committed.');
          return Promise.resolve(false);
        }
        setPending({ title, targetPath, diff, warning });
        setIsConfirming(true);
        return new Promise<boolean>((resolve) => {
          resolverRef.current = resolve;
        });
      }

      setPending({ title, targetPath, warning });
      setIsConfirming(true);
      return new Promise<boolean>((resolve) => {
        resolverRef.current = resolve;
      });
    },
    [messageApi],
  );

  const modal = (
    <>
      {contextHolder}
      {pending && (
        <CommitConfirm
          open
          title={pending.title}
          targetPath={pending.targetPath}
          diff={pending.diff}
          warning={pending.warning}
          onCancel={() => settle(false)}
          onConfirm={() => settle(true)}
        />
      )}
    </>
  );

  return { guard, modal, isConfirming };
};
