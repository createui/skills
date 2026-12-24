import { Button } from '@/components/ui/button'

export default function Page({ plans }) {
  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-heading-h2">Billing</h1>
      <Button>Upgrade</Button>
      <Button variant="primary" appearance="solid">Invite team</Button>
      {plans.map((plan) => (
        <Button key={plan.id}>Choose</Button>
      ))}
      {/* design-allow: design-critique/primary-competition third-party: the checkout widget needs its own action */}
      <Button>Pay</Button>
    </main>
  )
}
