import React, {
  ChangeEvent,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import {
  Table,
  Input,
  Spin,
  Popover,
  Alert,
  message,
  Tag,
  Button,
} from 'antd';
import type { TableProps, ColumnType as AntdColumnType } from 'antd/es/table';
import { FilterOutlined, RightSquareFilled } from '@ant-design/icons';
// @ts-ignore TODO: fix types for lodash
import debounce from 'lodash.debounce';

import { RowType } from '../../../types/Data';
import PageContext, { PageContextType } from '../../../contexts/page';
import { getColumnRender } from '../../../ddRender/ddRender';
import * as constants from '../../../constants';
import RefTableLinks from '../../../components/RefTableLinks';
import ImageCardTable, { CardTablePagination } from './ImageCardTable';
import RandomList from '../../../components/RandomList';
import { newSeed } from '../../../components/random';
import { IMAGE_VIEW, RANDOM_VIEW, TABLE_VIEW } from '../tableActions';
import {
  findDuplicates,
  getFilteredData,
  getFilteredSortedData,
  getFilterColumns,
  getInitialFilter,
  updateUrl,
  getColumnSortOrder,
  getInitialSorterFromUrl,
  filterCols,
} from './helpers';

interface ListPageProps {
  tableName: string;
}

const defaultPage = 1;
const defaultPageSize = 10;
const debouncedUpdateUrl = debounce(updateUrl, 500);

const defaultTableSorter = {
  columnKey: 'createdAt', // e.g. "url"
  order: 'descend', //  "ascend" or "descend" or undefined
};

/**
 * URL params:
 * - page: number
 * - pageSize: number
 * - filter: string
 * - sorter: string
 * - view: string (table_view or image_view or random_view)
 * - seed: string (opaque, names the random view's sample)
 */
const ListPage = (props: ListPageProps) => {
  const { columns, tableName, primaryKey, dbName, githubDbV2, view } =
    useContext<PageContextType>(PageContext);

  /**
   * @example filter = { url: 'https://example.com', name: 'John' }
   */
  const [filter, setFilter] = useState<Record<string, string>>({}); // getInitialFilter(filterCols()), cannot get context in constructor
  // By default, sort by createdAt in descending order
  const [sorter, setSorter] = useState(defaultTableSorter);
  const [loading, setLoading] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [rows, setRows] = useState<RowType[] | null>(null);
  const [contentTableName, setContentTableName] = useState(''); // the current table name of data this.state.rows
  // TODO to improve this part, how to get initial value from URL?
  const [page, setPage] = useState(() => {
    return (
      Number(new URL(window.location.href).searchParams.get('page')) ||
      defaultPage
    );
  });
  const [pageSize, setPageSize] = useState(() => {
    return (
      Number(new URL(window.location.href).searchParams.get('pageSize')) ||
      defaultPageSize
    );
  });
  // Opaque: never parsed, any non-empty string is a valid seed. An absent value
  // means "not seeded yet", completed by the effect below.
  const [seed, setSeed] = useState(() => {
    return new URL(window.location.href).searchParams.get('seed') || '';
  });

  // Every column that carries a funnel: the schema's filterable ones plus
  // createdAt / updatedAt. One list drives the headers, the seeded filter object
  // and the filtering itself (see `getFilterColumns`).
  const filterColumns = useMemo(() => getFilterColumns(columns), [columns]);
  const filterableIds = useMemo(
    () => new Set(filterColumns.map(({ id }) => id)),
    [filterColumns],
  );

  const controllerRef = useRef(new AbortController());

  useEffect(() => {
    getData(tableName);
    // Seed only the schema's filterable columns: the two common ones get a key
    // the first time they are typed into, which keeps `?filter=` free of empty
    // pairs nobody set.
    setFilter(getInitialFilter(filterCols(columns)));
    const sorterFromUrl = getInitialSorterFromUrl();
    if (sorterFromUrl) {
      setSorter(sorterFromUrl);
    }

    return () => {
      // When your component unmounts

      // Cancel all HTTP requests in this page
      controllerRef.current.abort();
    };
  }, []);

  const filteredSortedData = getFilteredSortedData(
    columns,
    filter,
    sorter,
    rows,
  );

  // The sample pool: filtered but NOT sorted, so Random View does not follow the
  // table's sorter. Memoised only to save a filter pass — `getFilteredData`
  // returns a new array on every render as soon as a filter value is set, which
  // would otherwise make RandomList recompute too. The screen does not depend on
  // it: sampling is a pure function of (pool, pageSize, seed), so a missed memo
  // recomputes the same cards. Rests on `columns` keeping its identity across
  // this component's re-renders — true today (the provider lives in DbTablePage
  // and `getColumns` returns `currentTable.columns` by reference), nothing
  // enforces it, and losing it would cost work rather than change the output.
  const randomPool = useMemo(
    () => (rows ? getFilteredData(columns, filter, rows) : []),
    [columns, filter, rows],
  );

  const reshuffle = useCallback(() => {
    const next = newSeed();
    setSeed(next);
    // A shuffle is a re-render, not a navigation: `replaceState` keeps five
    // shuffles from leaving five pages between the user and wherever they came
    // from. `page` / `pageSize` / `filter` keep using the debounced `pushState`.
    updateUrl({ seed: next }, { replace: true });
  }, []);

  // A random-view URL may arrive without a seed: an older shared link, or the
  // first switch into this view. Complete it once, without a history entry —
  // `pushState` here would put a duplicate page in history on every open, and
  // Back would return to the same screen minus the seed.
  useEffect(() => {
    if (view !== RANDOM_VIEW || seed) return;
    const next = newSeed();
    setSeed(next);
    updateUrl({ seed: next }, { replace: true });
  }, [view, seed]);

  const handleKeyDown = (e: KeyboardEvent) => {
    // Check if the focus is on an input element
    if (document.activeElement?.tagName === 'INPUT') {
      e.stopPropagation();
      return;
    }

    if (e.key === 'ArrowRight') {
      setPage((prevPage) => {
        if (prevPage < filteredSortedData.length / pageSize) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
          debouncedUpdateUrl({ page: prevPage + 1 });
          return prevPage + 1;
        } else {
          message.info('This is the last page!');
          return prevPage;
        }
      });
    } else if (e.key === 'ArrowLeft') {
      setPage((prevPage) => {
        if (prevPage > 1) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
          debouncedUpdateUrl({ page: prevPage - 1 });
          return prevPage - 1;
        } else {
          message.info('This is the first page!');
          return prevPage;
        }
      });
    }
  };

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown, false);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, false);
    };
  }, [rows]);

  useEffect(() => {
    getData(props.tableName);
  }, [props.tableName]);

  const setFilterValue = (columnId: string, value: string) => {
    setFilter((prevFilter) => {
      const newFilter = {
        ...prevFilter,
        [columnId]: value,
      };
      debouncedUpdateUrl({ filter: newFilter });
      return newFilter;
    });
  };

  const handleFilterChange =
    (key: string) => (event: ChangeEvent<HTMLInputElement>) => {
      setFilterValue(key, event.target.value);
    };

  const clearAllFilters = () => {
    setFilter((prevFilter) => {
      const newFilter = { ...prevFilter };
      Object.keys(newFilter).forEach((columnId) => {
        newFilter[columnId] = '';
      });
      debouncedUpdateUrl({ filter: newFilter });
      return newFilter;
    });
  };

  const handleTableChange: TableProps<RowType>['onChange'] = (
    pagination,
    filters,
    newSorter /* , extra */,
  ) => {
    setPage(pagination.current || defaultPage);
    setPageSize(pagination.pageSize || defaultPageSize);
    setSorter({
      // @ts-ignore TODO: fix types for antd
      columnKey: newSorter.columnKey,
      // @ts-ignore TODO: fix types for antd
      order: newSorter.order, // order could be undefined
    });
    debouncedUpdateUrl({
      page: pagination.current,
      pageSize: pagination.pageSize,
      sorter: {
        // @ts-ignore TODO: fix types for antd
        columnKey: newSorter.columnKey,
        // @ts-ignore TODO: fix types for antd
        order: newSorter.order, // order could be undefined
      },
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCardTableChange = (pagination: CardTablePagination) => {
    setPage(pagination.current || defaultPage);
    setPageSize(pagination.pageSize || defaultPageSize);
    debouncedUpdateUrl({
      page: pagination.current,
      pageSize: pagination.pageSize,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRandomListChange = (pageSize: number) => {
    setPageSize(pageSize);
    debouncedUpdateUrl({
      pageSize,
    });
  };

  const getData = async (tableName: string) => {
    setLoading(`Loading ${dbName}/${tableName} ...`);
    try {
      const { content } = await githubDbV2!.getTableRows(
        dbName,
        tableName,
        controllerRef.current.signal,
      );
      setRows(content);
      setContentTableName(tableName);
    } catch (error) {
      console.error('Failed to get JSON file in List component, error:', error); // eslint-disable-line no-console
      setErrMsg(`Failed to get data: ${(error as Error).message}`);
    }
    setLoading('');
  };

  const alertDuplicatedRowKey = () => {
    if (!rows) return null;
    const duplicatedRowKeys = findDuplicates(
      rows.map((item) => item[primaryKey]),
    );
    if (duplicatedRowKeys.length === 0) return null;
    return (
      <div style={{ color: 'red' }}>
        Duplicated row keys(
        {duplicatedRowKeys.length}
        ): {duplicatedRowKeys.join(', ')}
      </div>
    );
  };

  const alertTableDataInvalid = () => {
    const invalidRows: RowType[] = [];
    if (!rows) return null;
    rows.forEach((row, idx) => {
      if (row[primaryKey] === undefined || row[primaryKey] === null) {
        invalidRows.push({
          rowIdx: idx,
          rowData: row,
        });
      }
    });
    if (invalidRows.length === 0) return null;
    return (
      <div style={{ color: 'red' }}>
        Invalid rows(
        {invalidRows.length}
        ):{' '}
        {invalidRows.map((row) => (
          <div>
            {`idx:${row.rowIdx}`} {JSON.stringify(row.rowData)}
          </div>
        ))}
      </div>
    );
  };

  const alertValidations = () => (
    <div className="dbm-alert-validations">
      {alertDuplicatedRowKey()}
      {alertTableDataInvalid()}
    </div>
  );

  /**
   * A column header owns its own filter: the funnel opens a one-input popover,
   * and the input writes the same `?filter=` the always-visible row used to
   * write. Columns that are not filterable get the plain name.
   *
   * The funnel is a real `<button>`, and the click is stopped there: the whole
   * `<th>` is the sorter's click target, so without this, opening a filter would
   * also re-sort the table.
   */
  const renderColumnTitle = (columnId: string, label: string) => {
    if (!filterableIds.has(columnId)) {
      return label;
    }
    const value = filter[columnId];
    return (
      <span className="dbm-th">
        <span>{label}</span>
        <Popover
          trigger="click"
          placement="bottomLeft"
          content={
            <div
              role="presentation"
              onClick={(event) => event.stopPropagation()}
            >
              <Input
                size="small"
                allowClear
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus
                placeholder={`Filter ${label}`}
                // `|| ''`: a column that was never typed into has no key in
                // `filter`, and `value={undefined}` would make the input
                // uncontrolled and then controlled on the first keystroke
                value={value || ''}
                onChange={handleFilterChange(columnId)}
              />
            </div>
          }
        >
          <button
            type="button"
            className={value ? 'dbm-funnel dbm-funnel-active' : 'dbm-funnel'}
            aria-label={`Filter ${label}`}
            onClick={(event) => event.stopPropagation()}
          >
            <FilterOutlined />
          </button>
        </Popover>
      </span>
    );
  };

  const getTableColumns = () => {
    const cols = columns
      .filter((column) => column[constants.TYPE_LIST_PAGE] !== 'HIDE')
      .map((column) => {
        // Table component of antd
        const antdCol: AntdColumnType<RowType> = {
          key: column.id,
          title: renderColumnTitle(column.id, column.name),
          dataIndex: column.id,
          // Order of sorted values: 'ascend', 'descend', false
          sortOrder: getColumnSortOrder(column.id, sorter),
          sorter: true,
          ...column.tableProps,
        };

        const renderFn = getColumnRender(constants.TYPE_LIST_PAGE, column);
        if (renderFn) {
          antdCol.render = renderFn;
        }

        if (column.referenceTable) {
          const lastRender = antdCol.render || ((val: any) => val);
          const hasVal = (val: string | string[]) => {
            if (column.type === constants.STRING_ARRAY) {
              if (!val || val.length === 0) return false;
              return true;
            }
            return !!val;
          };
          // If this column has ref table, then render links to ref table item
          antdCol.render = (...args: any /* value, record, index */) => (
            <div>
              {/* @ts-ignore TODO Ignore error: TS2556: A spread argument must either have a tuple type or be passed to a rest parameter. */}
              {lastRender(...args)}{' '}
              {hasVal(args[0]) && (
                <Popover
                  title="Ref Table Links"
                  trigger="click"
                  content={<RefTableLinks value={args[0]} column={column} />}
                >
                  <RightSquareFilled />
                </Popover>
              )}
            </div>
          );
        }

        return antdCol;
      });

    // common columns
    cols.push({
      key: 'createdAt',
      title: renderColumnTitle('createdAt', 'createdAt'),
      dataIndex: 'createdAt',
      sortOrder: getColumnSortOrder('createdAt', sorter),
      sorter: true,
    });
    cols.push({
      key: 'updatedAt',
      title: renderColumnTitle('updatedAt', 'updatedAt'),
      dataIndex: 'updatedAt',
      sortOrder: getColumnSortOrder('updatedAt', sorter),
      sorter: true,
    });
    cols.push({
      key: 'actions',
      dataIndex: primaryKey,
      title: 'Actions',
      render: (id: string) => {
        // id is the primary key of the row, for sample case the primary key value is 'https://example.com?id=1&name=John'
        // so need to encodeURI to make it as a valid URL
        const search = `?${primaryKey}=${encodeURIComponent(id)}`;
        return (
          <div>
            <Link
              to={{
                pathname: `/${dbName}/${tableName}/update`,
                search,
              }}
            >
              Update
            </Link>{' '}
            |{' '}
            <Link
              to={{
                pathname: `/${dbName}/${tableName}/get`,
                search,
              }}
            >
              Detail
            </Link>
          </div>
        );
      },
    });
    return cols;
  };

  const renderTable = () => {
    // When router changed, before loading next table rows,
    // contentTableName is old table, but this.props.tableName is new table.
    if (contentTableName !== tableName) return null;
    return (
      <div>
        {alertValidations()}
        <Table
          size="small"
          showSorterTooltip={false}
          rowKey={primaryKey}
          columns={getTableColumns()}
          dataSource={filteredSortedData}
          pagination={{
            current: page,
            pageSize,
            // total: filteredSortedData.length,
            showQuickJumper: true,
            showTotal: (total) => `Total ${total} items`,
          }}
          onChange={handleTableChange}
        />
      </div>
    );
  };

  const renderTableViewOrImageView = () => {
    if (loading) return <Spin tip={loading}>Loading...</Spin>;
    if (errMsg) return <Alert message={errMsg} type="error" />;
    if (!rows) return null;

    switch (view) {
      case TABLE_VIEW:
        return renderTable();
      case IMAGE_VIEW:
        return (
          <ImageCardTable
            imgKey={
              columns.find((col) => col['ui:listPage:isImageViewKey'])?.id
            }
            dataSource={filteredSortedData}
            pagination={{
              current: page,
              pageSize,
            }}
            onChange={handleCardTableChange}
          />
        );
      case RANDOM_VIEW:
        return (
          <RandomList
            rows={randomPool}
            pageSize={pageSize}
            seed={seed}
            onShuffle={reshuffle}
            onChange={handleRandomListChange}
          />
        );

      default:
        return null;
    }
  };

  /**
   * The filters that are actually set, as chips above the table.
   *
   * This is the answer to "the input is no longer always visible": with no
   * filter set the row does not render at all, which is what keeps the distance
   * from the top nav to the first row at one 44px band.
   */
  const renderFilterChips = () => {
    const activeFilters = filterColumns.filter((column) => filter[column.id]);
    if (activeFilters.length === 0) return null;
    return (
      <div className="dbm-filter-chips">
        {activeFilters.map(({ id: columnId, name }) => (
          <Tag
            key={columnId}
            closable
            onClose={() => setFilterValue(columnId, '')}
          >
            {`${name}: ${filter[columnId]}`}
          </Tag>
        ))}
        <Button type="link" size="small" onClick={clearAllFilters}>
          Clear all
        </Button>
      </div>
    );
  };

  return (
    <div className="dbm-list-page list-component">
      {renderFilterChips()}
      {renderTableViewOrImageView()}
    </div>
  );
};

export default ListPage;

ListPage.propTypes = {
  // Even tableName is now passing from context,
  // but we need to pass props.tableName to get new data from backend API
  tableName: PropTypes.string.isRequired,
};
