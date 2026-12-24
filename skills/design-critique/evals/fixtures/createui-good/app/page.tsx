import { Button } from '@/components/ui/button'
import { Modal, ModalContent } from '@/components/ui/modal'

export default function Page({ open }) {
  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-heading-h2 md:text-heading-h1">Projects</h1>
      <h2 className="text-heading-h4">Recent</h2>
      <p className="text-paragraph-md">Pick up where you left off.</p>
      <div className="flex gap-2">
        {open ? (
          <Button>Save project</Button>
        ) : (
          <Button>New project</Button>
        )}
        <Button appearance="outline">Import</Button>
        <Button variant="neutral">Cancel</Button>
      </div>
      <Modal open={open}>
        <ModalContent className="flex flex-col gap-4">
          <Button>Create</Button>
        </ModalContent>
      </Modal>
    </main>
  )
}
