export function Save({ pending }) {
  return (
    <Button disabled={pending}>
      {pending && <Spinner size="sm" />}
      Save
    </Button>
  )
}
