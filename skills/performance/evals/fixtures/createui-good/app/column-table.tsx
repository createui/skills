"use client"

import { DataTable } from "@/components/data-table"
import { getColumns } from "@/lib/columns"

export const columns = <DataTable columns={getColumns("en")} />
