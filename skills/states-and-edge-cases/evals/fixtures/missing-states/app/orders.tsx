'use client'
export function Orders() {
  const { data } = useQuery({ queryKey: ['orders'], queryFn: getOrders })
  // isPending ? error && : commented out branches do not count
  return <table><tbody>{data?.map((o) => (<tr key={o.id}><td>{o.id}</td></tr>))}</tbody></table>
}
