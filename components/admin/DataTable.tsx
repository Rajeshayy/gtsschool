"use client";
import type { ReactNode } from "react";

export interface TableColumn<T> {
  key: string;
  label: string;
  align?: "left" | "right" | "center";
  render?: (row: T) => ReactNode;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  emptyText = "No records found.",
  search,
  onSearchChange,
  searchPlaceholder = "Search...",
  toolbarRight,
}: {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  emptyText?: string;
  search?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  toolbarRight?: ReactNode;
}) {
  return (
    <div className="panel">
      {(onSearchChange || toolbarRight) && (
        <div className="admin-toolbar">
          {onSearchChange ? (
            <input
              type="search"
              value={search || ""}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              style={{ maxWidth: 320, flex: "1 1 220px" }}
            />
          ) : (
            <div />
          )}
          {toolbarRight && <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>{toolbarRight}</div>}
        </div>
      )}

      <div className="admin-table-wrap">
        <table>
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.key} style={{ textAlign: col.align || "left" }}>
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={columns.length} className="muted" style={{ padding: "24px 10px", textAlign: "center" }}>
                  Loading records...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="muted" style={{ padding: "24px 10px", textAlign: "center" }}>
                  {emptyText}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={rowKey(row)}>
                  {columns.map((col) => (
                    <td key={col.key} style={{ textAlign: col.align || "left" }}>
                      {col.render
                        ? col.render(row)
                        : String((row as Record<string, unknown>)[col.key] ?? "—")}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
