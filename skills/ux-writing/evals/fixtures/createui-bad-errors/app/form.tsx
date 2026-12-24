'use client'
export default function Form({ setError }) {
  const save = () => {
    setError('Invalid input')
    toast.error('Something went wrong')
    toast({ variant: 'danger', title: 'An error occurred' })
  }
  return (
    <form onSubmit={save}>
      <FieldError>Invalid password</FieldError>
      <p role="alert">The request failed.</p>
      <InlineAlert variant="danger">
        <InlineAlertTitle>Payment declined</InlineAlertTitle>
        <InlineAlertDescription>Something went wrong with your card.</InlineAlertDescription>
      </InlineAlert>
      <EmptyState>
        <EmptyStateTitle>No data</EmptyStateTitle>
      </EmptyState>
      <FieldError>Failed to upload file</FieldError>
      <FieldError>Could not delete</FieldError>
      <FieldError>Delete failed</FieldError>
      <FieldError>{`Unable to save`}</FieldError>
      <FieldError>Upload failed. Try again.</FieldError>
      <FieldError>You can't upload files larger than 5 MB.</FieldError>
    </form>
  )
}
