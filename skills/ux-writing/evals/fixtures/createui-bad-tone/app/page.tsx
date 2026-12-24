export default function Page() {
  return (
    <main>
      <h1>WELCOME ABOARD TEAM</h1>
      <p>Your account is ready!</p>
      <Button>SAVE</Button>
      <Input placeholder="Search now!" />
      <Button onClick={() => toast({ title: 'Profile successfully updated' })}>Update profile</Button>
      <p>Oops, the page moved.</p>
    </main>
  )
}
