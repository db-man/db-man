import React from 'react';
import { Navigate, Outlet, useParams } from 'react-router-dom';

function Table() {
  const params = useParams();
  if (!params.dbName) return <div>db name is required</div>;
  if (!params.tableName) return <div>table name is required</div>;
  // `/db/table` with no action: the default face of a table is its rows. The
  // old screen here was a heading plus two action links — a transfer page, and
  // one that disagreed with the sidebar, which offers five actions.
  //
  // `to='list'` is relative to this `:tableName` route, so the router builds
  // `/db/table/list` without this file knowing the parent's shape. `replace`
  // keeps the action-less URL out of history: otherwise Back re-enters the
  // redirect and appears to do nothing.
  if (!params.action) return <Navigate to='list' replace />;
  return <Outlet />;
}

export default Table;
