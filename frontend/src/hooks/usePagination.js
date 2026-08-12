import { useEffect, useMemo, useState } from 'react';

export const DEFAULT_PAGE_SIZE = 25;

// Client-side pagination over an already-fetched array. Fine for reference-data-sized
// tables; if a table grows large enough to need server-side paging, only the data
// source changes — the page/pageSize/slice contract here stays the same.
export function usePagination(rows, defaultPageSize = DEFAULT_PAGE_SIZE) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  const total = rows.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const paginatedRows = useMemo(() => {
    const start = (page - 1) * pageSize;
    return rows.slice(start, start + pageSize);
  }, [rows, page, pageSize]);

  function changePageSize(size) {
    setPageSize(size);
    setPage(1);
  }

  return { page, setPage, pageSize, setPageSize: changePageSize, pageCount, total, paginatedRows };
}
