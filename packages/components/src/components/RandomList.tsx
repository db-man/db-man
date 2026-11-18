/* eslint-disable react/destructuring-assignment, no-console, max-len */

import { useContext, useEffect, useMemo } from 'react';

// import { contexts as PageContext, ddRender } from '@db-man/components';
import { List, Card, Select } from 'antd';
import { Link } from 'react-router-dom';

import { COL_UI_LISTPAGE_RANDOMVIEW } from '../constants';
import PageContext from '../contexts/page';
import * as ddRender from '../ddRender/ddRender';
import { RowType } from '../types/Data';
import { buildUpdateUrl } from '../utils';
import { getRandomItems } from './random';

const listGrid = {
  gutter: 16,
  xs: 1,
  sm: 2,
  md: 4,
  lg: 4, // ≥992px column of grid
  xl: 4, // ≥1200px column of grid
  xxl: 4, // ≥1600px column of grid
};

export default function RandomList({
  rows,
  pageSize,
  seed,
  onShuffle,
  onChange,
}: {
  rows: RowType[];
  pageSize: number;
  seed: string;
  onShuffle: () => void;
  onChange: (pageSize: number) => void;
}) {
  const { dbName, tableName, primaryKey, columns } = useContext(PageContext);

  // The sample is a pure function of (pool, page size, seed) — that, not this
  // memo, is what keeps the screen stable across re-renders. The memo only saves
  // the k swaps when `rows` is a new array (which `getFilteredData` produces
  // whenever a filter is set).
  const items = useMemo(
    () => (rows ? getRandomItems(rows, pageSize, seed) : []),
    [rows, pageSize, seed]
  );

  // Press `r` for another sample
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Same guard as ListPage's arrow-key listener: an `r` typed into a filter
      // box belongs to the filter, not to the sample.
      if (document.activeElement?.tagName === 'INPUT') return;
      if (event.key === 'r') onShuffle();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onShuffle]);

  const renderItem = (item: RowType) => {
    const column = columns.find((col) => col.id === primaryKey);
    if (!column) return <div>No primary column found</div>;
    const args = column[COL_UI_LISTPAGE_RANDOMVIEW] || '';
    const fn = ddRender.getRender(args) || ((val: any) => val);
    return (
      <List.Item>
        <Card>
          <div>{item[primaryKey]}</div>
          <div>{fn(item[primaryKey], item, 0)}</div>
          <Link
            to={buildUpdateUrl(dbName, tableName, primaryKey, item[primaryKey])}
          >
            Update
          </Link>
        </Card>
      </List.Item>
    );
  };

  if (!rows) return null;

  return (
    <div className="dbm-random-list">
      <List grid={listGrid} dataSource={items} renderItem={renderItem} />
      <Select
        options={[8, 16, 32, 64].map((size) => ({
          value: size,
          label: `${size}`,
        }))}
        value={pageSize}
        onChange={onChange}
      />
    </div>
  );
}
