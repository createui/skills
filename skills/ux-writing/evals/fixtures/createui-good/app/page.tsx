export default function Page({ count, remove }) {
  return (
    <main>
      <h1>Projects</h1>
      <p>Invite your team to work on {count} projects.</p>
      <TextLink href="/terms">View the pricing terms</TextLink>
      <TextLink href="/a" aria-label="Read more about seats">Read more</TextLink>
      <Field>
        <FieldLabel>Email</FieldLabel>
        <Input placeholder="name@example.com" />
        <FieldError>Enter an email address like name@example.com</FieldError>
      </Field>
      <EmptyState>
        <EmptyStateTitle>No invoices yet</EmptyStateTitle>
        <EmptyStateDescription>Your first invoice appears after a payment.</EmptyStateDescription>
      </EmptyState>
      <InlineAlert variant="danger">
        <InlineAlertTitle>Upload failed</InlineAlertTitle>
        <InlineAlertDescription>Check your connection and try again.</InlineAlertDescription>
      </InlineAlert>
      <span className="uppercase">Save</span>
      <code>ERROR FAILED!</code>
      <ModalTitle>Delete this project?</ModalTitle>
      <Button variant="danger" onClick={() => !count && remove()}>
        <RiDeleteBinLine aria-hidden="true" />
        Delete project
      </Button>
      <Button onClick={() => toast({ title: 'Changes saved' })}>Save changes</Button>
      {/* design-allow: writing/all-caps brand-asset: the event name is written in capitals */}
      <p>CREATE SUMMIT</p>
    </main>
  )
}
