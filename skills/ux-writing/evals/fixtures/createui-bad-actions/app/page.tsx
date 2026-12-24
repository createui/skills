export default function Page() {
  return (
    <main>
      <Button type="submit">Submit</Button>
      <Button appearance="outline">
        <RiCheckLine />
        OK
      </Button>
      <input type="submit" value="Go" />
      <TextLink href="/docs">Click here</TextLink>
      <Link href="/pricing">Learn more</Link>
      <p>To continue, click here or close the window.</p>
      <ModalTitle>Are you sure?</ModalTitle>
      <ModalFooter>
        <Button variant="danger">Yes</Button>
      </ModalFooter>
      <Button>{/* </Button> */}Submit</Button>
      <a href="/docs">{`Click here`}</a>
      <a href="/a">Link</a>
      <a href="/b">This</a>
    </main>
  )
}
