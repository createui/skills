export default function Page({ save, rest }) {
  return (
    <main>
      <img src="/a.png" alt="" />
      <Button iconOnly aria-label="Add item" leading={<RiAddLine />} />
      <Button onClick={save}>{t("save")}</Button>
      <button type="button"><RiCloseLine aria-hidden /><span className="sr-only">Close</span></button>
      <Field>
        <FieldLabel>Email</FieldLabel>
        <Input type="email" />
      </Field>
      <label htmlFor="name">Name</label>
      <input id="name" className="outline-none focus-visible:outline-2" />
      <input type="hidden" />
      <Button {...rest} />
      <PaginationPrevious asChild>
        <a href="?page=2" />
      </PaginationPrevious>
      <Checkbox checked tabIndex={-1} />
    </main>
  )
}
