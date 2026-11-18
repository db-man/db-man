import { noStoreFetch } from './octokit';

describe('noStoreFetch', () => {
  const originalFetch = global.fetch;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn().mockResolvedValue({ ok: true });
    // Assigned rather than spied: the jest node environment does not guarantee
    // that `global.fetch` exists, and `jest.spyOn` throws on a missing property.
    (global as unknown as { fetch: unknown }).fetch = fetchMock;
  });

  afterEach(() => {
    (global as unknown as { fetch: unknown }).fetch = originalFetch;
  });

  it('sends the request with cache: no-store and keeps the rest of init', async () => {
    await noStoreFetch('https://api.github.com/repos/o/r/contents', {
      method: 'GET',
      headers: { authorization: 'token tok' },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.github.com/repos/o/r/contents',
      {
        method: 'GET',
        headers: { authorization: 'token tok' },
        cache: 'no-store',
      },
    );
  });

  it('never lets a caller opt back into the HTTP cache', async () => {
    await noStoreFetch('https://api.github.com/x', {
      cache: 'force-cache',
    } as RequestInit);

    expect(fetchMock).toHaveBeenCalledWith('https://api.github.com/x', {
      cache: 'no-store',
    });
  });
});
