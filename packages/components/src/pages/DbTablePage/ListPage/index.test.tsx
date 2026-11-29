import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { GithubDbV2 } from '@db-man/github';
import { message } from 'antd';

import { STRING, STRING_ARRAY } from '../../../constants';
import PageContext, { PageContextType } from '../../../contexts/page';
import { AppContext, AppContextProps } from '../../../contexts/AppContext';
import DbColumn from '../../../types/DbColumn';
import { IMAGE_VIEW, RANDOM_VIEW, TABLE_VIEW } from '../tableActions';
import ListPage from './index';

/**
 * IMPORTANT: never configure a mock at module scope in this repo.
 * CRA sets `resetMocks: true`, which wipes every mock implementation before
 * each test. The implementation must be set inside the test (or `beforeEach`).
 */
const mockGetTableRows = jest.fn();

/**
 * `ListPage` creates a module level `debounce(updateUrl, 500)`. Waiting the real
 * 500ms in every test would be slow and would not test anything extra: what we
 * care about is that an interaction eventually reaches `updateUrl` (and changes
 * the URL), not the exact delay. Shortening the delay keeps the real `updateUrl`
 * and the real `window.location` in play, just faster.
 */
jest.mock('lodash.debounce', () => {
  const realDebounce = jest.requireActual('lodash.debounce');
  return (fn: (...args: any[]) => void) => realDebounce(fn, 20);
});

/** A little longer than the 20ms debounce above. */
const flushDebouncedUrl = () =>
  new Promise((resolve) => setTimeout(resolve, 60));

const columns: DbColumn[] = [
  { id: 'userId', name: 'User ID', type: STRING, primary: true },
  { id: 'name', name: 'Name', type: STRING, 'ui:listPage:isFilter': true },
];

const context: PageContextType = {
  appModes: [],
  dbs: {},
  dbName: 'iam',
  tableName: 'users',
  action: 'list',
  columns,
  primaryKey: 'userId',
  tables: [],
  githubDbV2: { getTableRows: mockGetTableRows } as unknown as GithubDbV2,
  // The switch lives in `TableHeader` now, one level above this component, so
  // the page only reads the value and the tests hand it over here.
  view: TABLE_VIEW,
  setView: jest.fn(),
};

const appContext = (tables: any[] = []): AppContextProps => ({
  dbs: {},
  setDbs: jest.fn(),
  getTablesByDbName: () => tables,
  getViewsByDbName: () => [],
  getViewByDbNameViewName: () => null,
});

const ui = ({
  cols = columns,
  tableName = 'users',
  contextTableName = tableName,
  tables = [],
  view = TABLE_VIEW,
}: {
  cols?: DbColumn[];
  tableName?: string;
  contextTableName?: string;
  tables?: any[];
  view?: string;
} = {}) => (
  <BrowserRouter>
    <AppContext.Provider value={appContext(tables)}>
      <PageContext.Provider
        value={{ ...context, columns: cols, tableName: contextTableName, view }}
      >
        <ListPage tableName={tableName} />
      </PageContext.Provider>
    </AppContext.Provider>
  </BrowserRouter>
);

const renderListPage = (options?: Parameters<typeof ui>[0]) =>
  render(ui(options));

const row = (
  userId: string,
  name: string,
  createdAt = '2021-07-04 09:16:01',
) => ({ userId, name, createdAt, updatedAt: createdAt });

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * 12 rows: more than one page with the default page size of 10, and names that
 * sort in an obvious order (A..L).
 */
const manyRows = Array.from({ length: 12 }, (_, i) => ({
  userId: `u${i}`,
  name: String.fromCharCode(65 + i),
  createdAt: `2021-01-01 00:00:${pad(i)}`,
  updatedAt: `2021-01-01 00:00:${pad(i)}`,
}));

/** The visible rows of the antd table, as arrays of cell texts. */
const tableRows = () =>
  Array.from(
    document.querySelectorAll('.ant-table-tbody tr.ant-table-row'),
  ).map((tr) =>
    Array.from(tr.querySelectorAll('td')).map((td) => td.textContent),
  );

/** The "Name" column of the visible rows, i.e. the order they are shown in. */
const visibleNames = () => tableRows().map((cells) => cells[1]);

/** The primary key shown on each Random View card, in display order. */
const randomCardKeys = () =>
  Array.from(document.querySelectorAll('.dbm-random-list .ant-card')).map(
    (card) => card.querySelector('.ant-card-body > div')?.textContent,
  );

/** The default page size, i.e. the number of cards `manyRows` fills a screen with. */
const TEN_CARDS = 10;

const activePage = () =>
  document.querySelector('.ant-pagination-item-active')?.textContent;

/**
 * Open a column's filter popover and return its input.
 *
 * The funnel is the button in the column header; the input it opens is the only
 * text box on the page, but it does not exist until the popover opens.
 */
const openFilter = (column: string) => {
  fireEvent.click(screen.getByRole('button', { name: `Filter ${column}` }));
  return screen.getByPlaceholderText(`Filter ${column}`);
};

const pressKey = (key: string) => fireEvent.keyDown(window, { key });

/**
 * antd renders toasts into a container appended to `document.body`, outside of
 * the React tree testing-library cleans up. `destroy()` has to be called inside
 * `act`, otherwise React 18 defers the removal and the toast survives into the
 * next test.
 */
const clearToasts = () => act(() => message.destroy());

const clickColumnHeader = (name: string) => {
  // Picked by element: the header cell also holds the funnel button, and text
  // queries would need to know how much of the cell is text.
  const header = Array.from(
    document.querySelectorAll('.ant-table-thead th'),
  ).find((th) => th.textContent === name);
  expect(header).toBeDefined();
  fireEvent.click(header!);
};

describe('ListPage', () => {
  beforeEach(() => {
    mockGetTableRows.mockReset();
    // `ListPage` reads `page` / `pageSize` / `view` / `sorter` from the URL at
    // mount, so every test has to start from a clean URL.
    window.history.replaceState({}, '', '/');
    clearToasts();
  });

  afterEach(async () => {
    // Let a pending `debouncedUpdateUrl` fire inside this test, so the URL it
    // pushes cannot silently change the starting state of the next one.
    await flushDebouncedUrl();
    window.history.replaceState({}, '', '/');
    clearToasts();
  });

  it('shows a loading tip, then renders the rows returned by githubDbV2', async () => {
    let resolveGetTableRows: (value: unknown) => void = () => {};
    mockGetTableRows.mockReturnValue(
      new Promise((resolve) => {
        resolveGetTableRows = resolve;
      }),
    );

    renderListPage();

    // While the request is in flight, the loading tip is shown
    expect(screen.getByText(/Loading iam\/users/i)).toBeInTheDocument();

    resolveGetTableRows({ content: [row('123', 'David')] });

    expect(await screen.findByText('David')).toBeInTheDocument();
    expect(screen.queryByText(/Loading iam\/users/i)).not.toBeInTheDocument();
    expect(mockGetTableRows).toHaveBeenCalledWith(
      'iam',
      'users',
      expect.anything(),
    );
  });

  it('renders an error alert when fetching the rows fails', async () => {
    mockGetTableRows.mockRejectedValue(new Error('boom'));

    renderListPage();

    expect(
      await screen.findByText(/Failed to get data: boom/i),
    ).toBeInTheDocument();
  });

  it('warns about rows sharing the same primary key', async () => {
    mockGetTableRows.mockResolvedValue({
      content: [row('123', 'David'), row('123', 'Ben')],
    });

    renderListPage();

    expect(await screen.findByText(/Duplicated row keys/i)).toBeInTheDocument();
  });

  it('warns about rows which have no primary key', async () => {
    mockGetTableRows.mockResolvedValue({
      content: [row('123', 'David'), { name: 'NoKey' }],
    });

    renderListPage();

    expect(await screen.findByText(/Invalid rows/i)).toBeInTheDocument();
  });

  it('filters the displayed rows by a column header filter', async () => {
    mockGetTableRows.mockResolvedValue({
      content: [row('123', 'David'), row('456', 'Ben')],
    });

    renderListPage();
    expect(await screen.findByText('Ben')).toBeInTheDocument();

    // The "Name" column header carries the funnel; the popover holds the input
    const input = openFilter('Name');
    fireEvent.change(input, { target: { value: 'Dav' } });

    await waitFor(() =>
      expect(screen.queryByText('Ben')).not.toBeInTheDocument(),
    );
    expect(screen.getByText('David')).toBeInTheDocument();

    // The filter is also written into the URL by the debounced `updateUrl`
    await flushDebouncedUrl();
    expect(window.location.search).toContain(
      `filter=${encodeURIComponent(JSON.stringify({ name: 'Dav' }))}`,
    );
  });

  it('shows the set filters as chips above the table and clears them', async () => {
    mockGetTableRows.mockResolvedValue({
      content: [row('123', 'David'), row('456', 'Ben')],
    });

    // No filter, no chip row: this is what keeps the table flush under the band
    const { container } = renderListPage();
    expect(await screen.findByText('Ben')).toBeInTheDocument();
    expect(container.querySelector('.dbm-filter-chips')).toBeNull();

    fireEvent.change(openFilter('Name'), { target: { value: 'Dav' } });

    expect(await screen.findByText('Name: Dav')).toBeInTheDocument();
    expect(screen.queryByText('Ben')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));

    expect(await screen.findByText('Ben')).toBeInTheDocument();
    expect(container.querySelector('.dbm-filter-chips')).toBeNull();
  });

  it('marks the funnel of a column that has a filter set', async () => {
    mockGetTableRows.mockResolvedValue({ content: [row('123', 'David')] });

    renderListPage();
    await screen.findByText('David');

    const funnel = () =>
      screen.getByRole('button', { name: 'Filter Name' });

    expect(funnel()).not.toHaveClass('dbm-funnel-active');

    fireEvent.change(openFilter('Name'), { target: { value: 'Dav' } });

    expect(funnel()).toHaveClass('dbm-funnel-active');
  });

  it('sorts by the sorter read from the URL', async () => {
    mockGetTableRows.mockResolvedValue({
      content: [row('1', 'David'), row('2', 'Ben')],
    });
    window.history.replaceState(
      {},
      '',
      `/?sorter=${encodeURIComponent(
        JSON.stringify({ columnKey: 'name', order: 'ascend' }),
      )}`,
    );

    renderListPage();
    await screen.findByText('David');

    expect(visibleNames()).toEqual(['Ben', 'David']);
  });

  it('sorts by createdAt descending when the URL has no sorter', async () => {
    mockGetTableRows.mockResolvedValue({
      content: [row('1', 'David', '2021-01-02'), row('2', 'Ben', '2021-01-01')],
    });

    renderListPage();
    await screen.findByText('David');

    expect(visibleNames()).toEqual(['David', 'Ben']);
  });

  it('hides the columns marked as HIDE on the list page', async () => {
    mockGetTableRows.mockResolvedValue({ content: [row('1', 'David')] });

    renderListPage({
      cols: [
        ...columns,
        {
          id: 'secret',
          name: 'Secret',
          type: STRING,
          'type:listPage': 'HIDE',
        } as DbColumn,
      ],
    });

    await screen.findByText('David');

    expect(screen.getByText('User ID')).toBeInTheDocument();
    expect(screen.queryByText('Secret')).not.toBeInTheDocument();
  });

  it('renders Update and Detail links for every row', async () => {
    mockGetTableRows.mockResolvedValue({
      content: [row('https://example.com?id=1&name=John', 'David')],
    });

    renderListPage();
    await screen.findByText('David');

    const encoded = encodeURIComponent('https://example.com?id=1&name=John');
    expect(screen.getByRole('link', { name: 'Update' })).toHaveAttribute(
      'href',
      `/iam/users/update?userId=${encoded}`,
    );
    expect(screen.getByRole('link', { name: 'Detail' })).toHaveAttribute(
      'href',
      `/iam/users/get?userId=${encoded}`,
    );
  });

  it('renders ref-table links for a column with a referenceTable', async () => {
    mockGetTableRows.mockResolvedValue({ content: [row('123', 'David')] });

    renderListPage({
      cols: [
        {
          id: 'userId',
          name: 'User ID',
          type: STRING,
          primary: true,
          referenceTable: 'users_ref',
        },
      ],
      tables: [
        {
          name: 'users_ref',
          columns: [
            { id: 'refId', name: 'Ref ID', type: STRING, primary: true },
          ],
        },
      ],
    });
    await screen.findByText('123');

    // The ref-table links live behind a Popover, opened by the square icon
    const icon = document.querySelector('.anticon-right-square');
    expect(icon).not.toBeNull();
    fireEvent.click(icon!);

    expect(await screen.findByRole('link', { name: '123' })).toHaveAttribute(
      'href',
      '/iam/users_ref/get?refId=123',
    );
  });

  it('renders the ref-table link only for STRING_ARRAY columns that have values', async () => {
    mockGetTableRows.mockResolvedValue({
      content: [
        {
          userId: 'r1',
          tags: [],
          createdAt: '2021-01-01',
          updatedAt: '2021-01-01',
        },
        {
          userId: 'r2',
          tags: ['t1'],
          createdAt: '2021-01-02',
          updatedAt: '2021-01-02',
        },
      ],
    });

    renderListPage({
      cols: [
        { id: 'userId', name: 'User ID', type: STRING, primary: true },
        {
          id: 'tags',
          name: 'Tags',
          type: STRING_ARRAY,
          referenceTable: 'tags_ref',
        },
      ],
      tables: [
        {
          name: 'tags_ref',
          columns: [
            { id: 'tagId', name: 'Tag ID', type: STRING, primary: true },
          ],
        },
      ],
    });
    await screen.findByText(/Total 2 items/i);

    // The empty array must not get a ref-table popover, the filled one must
    expect(document.querySelectorAll('.anticon-right-square')).toHaveLength(1);
  });

  it('re-fetches and hides the old rows when the tableName changes', async () => {
    mockGetTableRows.mockImplementation((_dbName: string, table: string) =>
      Promise.resolve({
        content: table === 'users' ? [row('1', 'David')] : [row('2', 'Ben')],
      }),
    );

    const { rerender } = renderListPage();
    expect(await screen.findByText('David')).toBeInTheDocument();

    rerender(ui({ tableName: 'groups' }));

    // The rows belong to the previous table, so they must not be shown
    expect(screen.queryByText('David')).not.toBeInTheDocument();

    expect(await screen.findByText('Ben')).toBeInTheDocument();
    expect(mockGetTableRows).toHaveBeenLastCalledWith(
      'iam',
      'groups',
      expect.anything(),
    );
  });

  it('hides the rows while the context points at a different table', async () => {
    mockGetTableRows.mockResolvedValue({ content: [row('1', 'David')] });

    const { rerender } = renderListPage();
    expect(await screen.findByText('David')).toBeInTheDocument();

    // Only the context moves on, without `props.tableName` changing, so no
    // re-fetch is triggered. This isolates the window between a route change and
    // the effect that loads the new table: the rows still on screen belong to the
    // previous table, so they must not be rendered.
    rerender(ui({ tableName: 'users', contextTableName: 'groups' }));

    expect(screen.queryByText('David')).not.toBeInTheDocument();
    expect(document.querySelector('.ant-table')).toBeNull();
  });

  it('renders the image view and paginates through the cards', async () => {
    const imageColumns: DbColumn[] = [
      { id: 'userId', name: 'User ID', type: STRING, primary: true },
      {
        id: 'photos',
        name: 'Photos',
        type: STRING_ARRAY,
        'ui:listPage:isImageViewKey': true,
      },
    ];
    mockGetTableRows.mockResolvedValue({
      content: manyRows.map(({ userId }) => ({
        userId,
        photos: [`https://img.example.com/${userId}.jpg`],
      })),
    });

    renderListPage({ cols: imageColumns, view: IMAGE_VIEW });

    // Page size is the default 10, so only the first 10 cards are rendered
    await waitFor(() =>
      expect(document.querySelectorAll('.dbm-dd-image-link')).toHaveLength(10),
    );
    expect(document.querySelector('.dbm-card-table')).not.toBeNull();
    expect(screen.queryByText('Total 1 items')).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByTitle('Next Page').querySelector('button') as HTMLElement,
    );

    expect(document.querySelectorAll('.dbm-dd-image-link')).toHaveLength(2);
    await flushDebouncedUrl();
    expect(window.location.search).toContain('page=2');
  });

  it('encodes the primary key in the image view update link', async () => {
    const key = 'a&b';
    const imageColumns: DbColumn[] = [
      { id: 'userId', name: 'User ID', type: STRING, primary: true },
      {
        id: 'photos',
        name: 'Photos',
        type: STRING_ARRAY,
        'ui:listPage:isImageViewKey': true,
      },
    ];
    mockGetTableRows.mockResolvedValue({
      content: [{ userId: key, photos: ['https://img.example.com/a.jpg'] }],
    });

    renderListPage({ cols: imageColumns, view: IMAGE_VIEW });

    // Without encoding, this href reads back as `userId=a` and the update page
    // opens no row at all.
    expect(await screen.findByRole('link', { name: 'Update' })).toHaveAttribute(
      'href',
      `/iam/users/update?userId=${encodeURIComponent(key)}`,
    );
  });

  it('warns when the image view has no key column', async () => {
    mockGetTableRows.mockResolvedValue({ content: [row('1', 'David')] });

    renderListPage({ view: IMAGE_VIEW });

    expect(
      await screen.findByText(/Which column data to render the image list/i),
    ).toBeInTheDocument();
  });

  it('renders no view at all when the context asks for an unknown view', async () => {
    let resolveRows: (value: unknown) => void = () => {};
    mockGetTableRows.mockReturnValue(
      new Promise((resolve) => {
        resolveRows = resolve;
      }),
    );

    renderListPage({ view: 'nonsense' });

    // Hold the response back, so the component is definitely still loading and
    // the view switch has not been reached yet
    expect(screen.getByText(/Loading iam\/users/i)).toBeInTheDocument();

    resolveRows({ content: [row('1', 'David')] });
    await waitFor(() =>
      expect(screen.queryByText(/Loading iam\/users/i)).not.toBeInTheDocument(),
    );

    expect(document.querySelector('.ant-table')).toBeNull();
    expect(document.querySelector('.dbm-card-table')).toBeNull();
    expect(document.querySelector('.dbm-random-list')).toBeNull();
  });

  it('renders the random view and changes the page size', async () => {
    mockGetTableRows.mockResolvedValue({
      content: manyRows.map(({ userId, name }) => row(userId, name)),
    });

    renderListPage({ view: RANDOM_VIEW });
    await waitFor(() =>
      expect(randomCardKeys()).toHaveLength(TEN_CARDS),
    );

    expect(document.querySelector('.dbm-random-list')).not.toBeNull();

    // The seed is written straight away — unlike `view=`, this write is not
    // debounced, so it can be asserted before flushing anything
    await waitFor(() =>
      expect(
        new URLSearchParams(window.location.search).get('seed'),
      ).toBeTruthy(),
    );

    fireEvent.mouseDown(screen.getByRole('combobox'));
    fireEvent.click(await screen.findByTitle('16'));

    await flushDebouncedUrl();
    expect(window.location.search).toContain('pageSize=16');
  });

  it('encodes the primary key in the random view update link', async () => {
    const key = 'a&b';
    mockGetTableRows.mockResolvedValue({ content: [row(key, 'David')] });

    renderListPage({ view: RANDOM_VIEW });

    // One row, so there is exactly one `Update` link to look at. Without
    // encoding it would be `/iam/users/update?userId=a&b`, i.e. `userId=a`.
    expect(await screen.findByRole('link', { name: 'Update' })).toHaveAttribute(
      'href',
      `/iam/users/update?userId=${encodeURIComponent(key)}`,
    );
  });

  it('renders the same cards for the same seed', async () => {
    mockGetTableRows.mockResolvedValue({
      content: manyRows.map(({ userId, name }) => row(userId, name)),
    });
    // Seeding the URL the way an existing shared link would; the view itself
    // comes from the context, because the switch lives above this component
    window.history.replaceState({}, '', '/?view=random_view&seed=fixed');

    const { unmount } = renderListPage({ view: RANDOM_VIEW });
    await waitFor(() =>
      expect(randomCardKeys()).toHaveLength(TEN_CARDS),
    );
    const first = randomCardKeys();

    unmount();

    renderListPage({ view: RANDOM_VIEW });
    await waitFor(() =>
      expect(randomCardKeys()).toHaveLength(TEN_CARDS),
    );
    const second = randomCardKeys();

    // Pinned permutation: 10 of the 12 rows, in an order that depends only on
    // the seed
    expect(first).toEqual([
      'u6',
      'u8',
      'u4',
      'u0',
      'u2',
      'u3',
      'u7',
      'u5',
      'u9',
      'u1',
    ]);
    expect(second).toEqual(first);
  });

  it('gives a different sample for a different seed', async () => {
    mockGetTableRows.mockResolvedValue({
      content: manyRows.map(({ userId, name }) => row(userId, name)),
    });
    window.history.replaceState({}, '', '/?view=random_view&seed=other');

    renderListPage({ view: RANDOM_VIEW });
    await waitFor(() =>
      expect(randomCardKeys()).toHaveLength(TEN_CARDS),
    );

    expect(randomCardKeys()).toEqual([
      'u7',
      'u4',
      'u11',
      'u5',
      'u3',
      'u2',
      'u8',
      'u10',
      'u9',
      'u1',
    ]);
  });

  it('never shows the same row twice', async () => {
    mockGetTableRows.mockResolvedValue({
      content: manyRows.map(({ userId, name }) => row(userId, name)),
    });
    window.history.replaceState({}, '', '/?view=random_view&seed=fixed');

    renderListPage({ view: RANDOM_VIEW });
    await waitFor(() =>
      expect(randomCardKeys()).toHaveLength(TEN_CARDS),
    );

    expect(new Set(randomCardKeys()).size).toBe(TEN_CARDS);
  });

  it('gives another sample on `r` without leaving the random view', async () => {
    mockGetTableRows.mockResolvedValue({
      content: manyRows.map(({ userId, name }) => row(userId, name)),
    });
    window.history.replaceState({}, '', '/?view=random_view&seed=fixed');

    renderListPage({ view: RANDOM_VIEW });
    await waitFor(() =>
      expect(randomCardKeys()).toHaveLength(TEN_CARDS),
    );
    const before = randomCardKeys();

    pressKey('r');

    // `r` writes a new seed and the URL straight away, so this is not debounced
    await waitFor(() =>
      expect(new URLSearchParams(window.location.search).get('seed')).toBeTruthy(),
    );
    const seedAfter = new URLSearchParams(window.location.search).get('seed');
    expect(seedAfter).not.toBe('fixed');
    expect(new URLSearchParams(window.location.search).get('view')).toBe(
      'random_view',
    );
    await waitFor(() => expect(randomCardKeys()).not.toEqual(before));
  });

  it('does not reshuffle on `r` typed into an input', async () => {
    mockGetTableRows.mockResolvedValue({
      content: manyRows.map(({ userId, name }) => row(userId, name)),
    });
    window.history.replaceState({}, '', '/?view=random_view&seed=fixed');

    renderListPage({ view: RANDOM_VIEW });
    await waitFor(() =>
      expect(randomCardKeys()).toHaveLength(TEN_CARDS),
    );
    const before = randomCardKeys();

    // An `r` meant for an input must not reach the sample. The random view has
    // no table header, so its filter funnels are not mounted; the page-size
    // select is the input that is there, and the guard is about any input.
    screen.getByRole('combobox').focus();
    pressKey('r');

    expect(new URLSearchParams(window.location.search).get('seed')).toBe(
      'fixed',
    );
    expect(randomCardKeys()).toEqual(before);
  });

  it('keeps the sample when a re-render changes none of its inputs', async () => {
    mockGetTableRows.mockResolvedValue({
      content: manyRows.map(({ userId, name }) => row(userId, name)),
    });
    window.history.replaceState({}, '', '/?view=random_view&seed=fixed&page=2');

    renderListPage({ view: RANDOM_VIEW });
    await waitFor(() =>
      expect(randomCardKeys()).toHaveLength(TEN_CARDS),
    );
    const before = randomCardKeys();

    // A real state change (page 2 → 1). Re-setting the same value would make
    // React bail out without re-rendering, and the test would pass vacuously
    pressKey('ArrowLeft');
    await waitFor(() =>
      expect(new URLSearchParams(window.location.search).get('page')).toBe('1'),
    );

    expect(randomCardKeys()).toEqual(before);
  });

  it('paginates with the table pager', async () => {
    mockGetTableRows.mockResolvedValue({ content: manyRows });

    renderListPage();
    await screen.findByText(/Total 12 items/i);
    expect(activePage()).toBe('1');

    fireEvent.click(
      screen.getByTitle('Next Page').querySelector('button') as HTMLElement,
    );

    await waitFor(() => expect(activePage()).toBe('2'));

    // The debounced `updateUrl` writes the new page into the URL
    await flushDebouncedUrl();
    expect(window.location.search).toContain('page=2');
    expect(window.location.search).toContain('pageSize=10');
  });

  it('re-sorts the rows when a column header is clicked', async () => {
    mockGetTableRows.mockResolvedValue({ content: manyRows });

    renderListPage();
    await screen.findByText(/Total 12 items/i);

    // The default sorter is `createdAt` descending, so the newest row is first
    expect(visibleNames()[0]).toBe('L');

    clickColumnHeader('Name');

    await waitFor(() => expect(visibleNames()[0]).toBe('A'));

    // Clicking the same header again flips the order
    clickColumnHeader('Name');

    await waitFor(() => expect(visibleNames()[0]).toBe('L'));

    // The sorter is also written into the URL by the debounced `updateUrl`
    await flushDebouncedUrl();
    expect(window.location.search).toContain(
      `sorter=${encodeURIComponent(
        JSON.stringify({ columnKey: 'name', order: 'descend' }),
      )}`,
    );
  });

  it('navigates with the arrow keys and stops at both ends', async () => {
    mockGetTableRows.mockResolvedValue({ content: manyRows });

    renderListPage();
    await screen.findByText(/Total 12 items/i);

    pressKey('ArrowRight');
    await waitFor(() => expect(activePage()).toBe('2'));

    // Already on the last page
    pressKey('ArrowRight');
    expect(
      await screen.findByText('This is the last page!'),
    ).toBeInTheDocument();
    expect(activePage()).toBe('2');

    pressKey('ArrowLeft');
    await waitFor(() => expect(activePage()).toBe('1'));

    // Already on the first page
    pressKey('ArrowLeft');
    expect(
      await screen.findByText('This is the first page!'),
    ).toBeInTheDocument();
    expect(activePage()).toBe('1');

    await flushDebouncedUrl();
    expect(window.location.search).toContain('page=1');
  });

  it('does not navigate with the arrow keys while a filter input is focused', async () => {
    mockGetTableRows.mockResolvedValue({ content: manyRows });

    renderListPage();
    await screen.findByText(/Total 12 items/i);

    // The input only exists once its funnel is opened
    const filterInput = openFilter('Name');
    filterInput.focus();

    pressKey('ArrowRight');

    expect(activePage()).toBe('1');
    expect(
      screen.queryByText('This is the last page!'),
    ).not.toBeInTheDocument();
  });

  it('ignores keys other than the arrow keys', async () => {
    mockGetTableRows.mockResolvedValue({ content: manyRows });

    renderListPage();
    await screen.findByText(/Total 12 items/i);

    pressKey('a');
    pressKey('Enter');

    expect(activePage()).toBe('1');
    expect(window.location.search).toBe('');
  });

  it('falls back to rendering the raw value for a column with an unknown type', async () => {
    mockGetTableRows.mockResolvedValue({ content: [row('123', 'David')] });

    renderListPage({
      cols: [
        {
          id: 'userId',
          name: 'User ID',
          type: 'SOME_NEW_TYPE',
          primary: true,
          referenceTable: 'users_ref',
        } as unknown as DbColumn,
      ],
      tables: [
        {
          name: 'users_ref',
          columns: [
            { id: 'refId', name: 'Ref ID', type: STRING, primary: true },
          ],
        },
      ],
    });

    // No renderer is registered for this type, so the raw value is shown, and
    // the ref-table icon is still added because the value is not empty
    expect(await screen.findByText('123')).toBeInTheDocument();
    expect(document.querySelectorAll('.anticon-right-square')).toHaveLength(1);
  });

  it('fetches the rows twice on mount', async () => {
    mockGetTableRows.mockResolvedValue({ content: [row('123', 'David')] });

    renderListPage();
    await screen.findByText('David');

    // KNOWN BEHAVIOUR, NOT A DESIRED ONE. The mount effect (index.tsx:106-120)
    // and the `props.tableName` effect (index.tsx:168-170) both run on mount, so
    // every mount issues the same request twice. Pinned here so that a fix (or a
    // regression on top of a fix) is noticed.
    expect(mockGetTableRows).toHaveBeenCalledTimes(2);
  });

  it('aborts the in-flight request when it unmounts', async () => {
    const abortSpy = jest.spyOn(AbortController.prototype, 'abort');
    mockGetTableRows.mockResolvedValue({ content: [row('1', 'David')] });

    const { unmount } = renderListPage();
    await screen.findByText('David');

    unmount();

    expect(abortSpy).toHaveBeenCalled();
    abortSpy.mockRestore();
  });
});
