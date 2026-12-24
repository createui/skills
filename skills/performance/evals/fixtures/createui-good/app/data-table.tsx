"use client"

import { DataTable } from "@/components/data-table"
import { formatDate } from "@/lib/format"

type Row = { name: string }

const columns = [
  { key: "name", cell: (row: Row) => row.name },
  { key: "id", header(): string { return "Id" } },
]

const renderTitle = () => <h2>Users</h2>

export function Users({ rows }: { rows: Row[] }) {
  return <DataTable rows={rows} columns={columns} format={formatDate} title={renderTitle} renderEmpty={() => <p>Empty list</p>} />
}
