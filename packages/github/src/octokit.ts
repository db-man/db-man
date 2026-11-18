import { Octokit } from '@octokit/rest';

/**
 * Why using "@octokit/rest" instead of "octokit"?
 *
 * By enabling @octokit/rest, we dont need to wait 3 retry after 409 conflict error.
 *
 * ```js
 * import { Octokit } from "octokit";
 * let octokit = new Octokit({ auth: '' });
 *```
 */

/**
 * Send every request with `cache: 'no-store'`.
 *
 * GitHub answers Contents API reads with `cache-control: private, max-age=60`
 * (files *and* directory listings). Every read here happens because the user
 * just asked for it — often seconds after a write — so a 60 s window that can
 * answer with the pre-write tree is never acceptable. `no-store` neither reads
 * from nor populates the HTTP cache.
 *
 * Exported only so it can be tested; the client below is the only consumer.
 */
export const noStoreFetch: typeof fetch = (input, init) =>
  fetch(input, { ...init, cache: 'no-store' });

const octokit = (auth: string) =>
  new Octokit({ auth, request: { fetch: noStoreFetch } });

export default octokit;
