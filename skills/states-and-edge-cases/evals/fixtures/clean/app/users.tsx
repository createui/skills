'use client'
export function Users() {
  const { data = [], isPending, isError, refetch } = useQuery({ queryKey: ['users'], queryFn: getUsers })
  if (isPending) return <SkeletonText />
  if (isError) return <InlineAlert variant="danger" onClick={refetch} />
  if (data.length === 0) return <EmptyState />
  return <ul>{data.map((u) => <li key={u.id}>{u.name}</li>)}</ul>
}
