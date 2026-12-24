export function Labels({ draft }) {
  const title = draft ? 'Draft' : 'Post'
  return (
    <div>
      <p>
        Next step: <Button>Save</Button>
      </p>
      <p>
        Total (USD): <Button>Publish</Button>
      </p>
    </div>
  )
}

export function Marked() {
  return (
    <p>
      <b>Name</b>: <Button>Edit</Button> <Button>Remove</Button>
    </p>
  )
}

export function Branches({ saving, done }) {
  return (
    <div>
      <Button>Continue</Button>
      {saving ? <Spinner /> : <Button>Save</Button>}
      {done ? "Saved" : <Button>Retry</Button>}
      {saving ? (
        <Spinner />
      ) : (
        <Button>Send</Button>
      )}
    </div>
  )
}

export function Panels() {
  return (
    <Tabs defaultValue="a">
      <TabsContent value="a">
        <Button>Save profile</Button>
      </TabsContent>
      <TabsContent value="b">
        <Button>Save password</Button>
      </TabsContent>
    </Tabs>
  )
}

export function PanelNextToPage() {
  return (
    <main>
      <Tabs defaultValue="a">
        <TabsContent value="a">
          <Button>Save draft</Button>
        </TabsContent>
      </Tabs>
      <Button>Publish</Button>
    </main>
  )
}

export function StatCard() {
  return <h3 className="text-2xl">1,204</h3>
}

export function Overview() {
  return <h2 className="text-lg">Overview</h2>
}
