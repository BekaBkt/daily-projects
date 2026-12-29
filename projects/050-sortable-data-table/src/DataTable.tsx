import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { describeSort, sortRows, toggleSort, type SortRule, type SortValue } from "./sort";

export interface Column<T, K extends string> {
  key: K;
  header: string;
  /** The raw value used for sorting (and for display when `render` is absent). */
  value: (row: T) => SortValue;
  render?: (row: T) => ReactNode;
  align?: "start" | "end";
  sortable?: boolean;
}

interface DataTableProps<T, K extends string> {
  caption: string;
  columns: readonly Column<T, K>[];
  rows: readonly T[];
  getRowId: (row: T) => string;
  /** Key of the column whose cells become row headers (`<th scope="row">`). */
  rowHeader: K;
  defaultSort?: SortRule<K>[];
  onSortChange?: (rules: SortRule<K>[]) => void;
  /** Pass both to get a checkbox column. */
  selected?: ReadonlySet<string>;
  onSelectedChange?: (next: Set<string>) => void;
}

function display(value: SortValue): ReactNode {
  if (value === null || value === undefined) return <span className="empty">—</span>;
  if (value instanceof Date) return value.toLocaleDateString();
  return String(value);
}

export function DataTable<T, K extends string>({
  caption,
  columns,
  rows,
  getRowId,
  rowHeader,
  defaultSort = [],
  onSortChange,
  selected,
  onSelectedChange,
}: DataTableProps<T, K>) {
  const [rules, setRules] = useState<SortRule<K>[]>(defaultSort);
  const [announcement, setAnnouncement] = useState("");
  const anchorId = useRef<string | null>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);
  const captionId = useId();

  const columnByKey = useMemo(() => new Map(columns.map((column) => [column.key, column])), [columns]);
  const labelOf = (key: K) => columnByKey.get(key)?.header ?? key;
  const headerColumn = columnByKey.get(rowHeader);

  const sorted = useMemo(
    () => sortRows(rows, rules, (row, key) => columnByKey.get(key)?.value(row)),
    [rows, rules, columnByKey],
  );

  const selectable = selected !== undefined && onSelectedChange !== undefined;
  const selectedCount = selected ? sorted.filter((row) => selected.has(getRowId(row))).length : 0;
  const allSelected = selectable && sorted.length > 0 && selectedCount === sorted.length;
  const someSelected = selectedCount > 0 && !allSelected;

  // `indeterminate` has no HTML attribute, so it can only be set as a DOM property.
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected;
  }, [someSelected]);

  const applySort = (key: K, additive: boolean) => {
    const next = toggleSort(rules, key, additive);
    setRules(next);
    onSortChange?.(next);
    // Repeating the same text would be ignored by the live region, so add a
    // zero-width space whenever the message has not changed.
    const message = describeSort(next, labelOf);
    setAnnouncement((previous) => (previous === message ? `${message}\u200b` : message));
  };

  const onHeaderKeyDown = (event: KeyboardEvent<HTMLButtonElement>, key: K) => {
    // Enter fires `click` from keydown, where browsers disagree on whether
    // shiftKey is copied over. Handle Shift+Enter ourselves to be sure.
    if (event.key === "Enter" && event.shiftKey) {
      event.preventDefault();
      applySort(key, true);
    }
  };

  const toggleAll = () => {
    if (!selected || !onSelectedChange) return;
    const next = new Set(selected);
    for (const row of sorted) {
      if (allSelected) next.delete(getRowId(row));
      else next.add(getRowId(row));
    }
    anchorId.current = null;
    onSelectedChange(next);
  };

  const toggleRow = (event: MouseEvent<HTMLInputElement>, id: string) => {
    if (!selected || !onSelectedChange) return;
    const next = new Set(selected);
    const checked = !selected.has(id);
    const ids = sorted.map(getRowId);
    const anchorIndex = anchorId.current === null ? -1 : ids.indexOf(anchorId.current);

    if (event.shiftKey && anchorIndex !== -1) {
      // Shift+click applies the clicked row's new state to the whole range,
      // in the order the user currently sees.
      const index = ids.indexOf(id);
      const [from, to] = anchorIndex < index ? [anchorIndex, index] : [index, anchorIndex];
      for (const rangeId of ids.slice(from, to + 1)) {
        if (checked) next.add(rangeId);
        else next.delete(rangeId);
      }
    } else if (checked) {
      next.add(id);
    } else {
      next.delete(id);
    }

    anchorId.current = id;
    onSelectedChange(next);
  };

  return (
    <div className="table-shell">
      <div className="table-scroll" role="region" aria-labelledby={captionId} tabIndex={0}>
        <table className="data-table">
          <caption id={captionId}>{caption}</caption>
          <thead>
            <tr>
              {selectable && (
                <th scope="col" className="select-cell">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    aria-label="Select all rows"
                    checked={allSelected}
                    onChange={toggleAll}
                  />
                </th>
              )}
              {columns.map((column) => {
                const rank = rules.findIndex((rule) => rule.key === column.key);
                const rule = rank === -1 ? undefined : rules[rank];
                // ARIA asks for aria-sort on one header at a time, so only the
                // primary column carries it. Secondary rules are spelled out
                // inside the button text instead.
                const ariaSort = rank === 0 && rule ? rule.direction : undefined;

                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={ariaSort}
                    className={column.align === "end" ? "align-end" : undefined}
                  >
                    {column.sortable === false ? (
                      column.header
                    ) : (
                      <button
                        type="button"
                        className="sort-button"
                        data-direction={rule?.direction}
                        onClick={(event) => applySort(column.key, event.shiftKey)}
                        onKeyDown={(event) => onHeaderKeyDown(event, column.key)}
                      >
                        <span>{column.header}</span>
                        <span className="sort-icon" aria-hidden="true" />
                        {rule && rules.length > 1 && (
                          <span className="sort-rank" aria-hidden="true">
                            {rank + 1}
                          </span>
                        )}
                        {rule && rank > 0 && (
                          <span className="visually-hidden">
                            , sort priority {rank + 1}, {rule.direction}
                          </span>
                        )}
                      </button>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => {
              const id = getRowId(row);
              const isSelected = selected?.has(id) ?? false;
              const label = String(headerColumn?.value(row) ?? id);

              return (
                <tr key={id} data-selected={isSelected || undefined}>
                  {selectable && (
                    <td className="select-cell">
                      <input
                        type="checkbox"
                        aria-label={`Select ${label}`}
                        checked={isSelected}
                        readOnly
                        onClick={(event) => toggleRow(event, id)}
                      />
                    </td>
                  )}
                  {columns.map((column) => {
                    const content = column.render ? column.render(row) : display(column.value(row));
                    const className = column.align === "end" ? "align-end" : undefined;
                    return column.key === rowHeader ? (
                      <th key={column.key} scope="row" className={className}>
                        {content}
                      </th>
                    ) : (
                      <td key={column.key} className={className}>
                        {content}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
