import { useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { CircleAlert, X } from 'lucide-react'
import { Tars } from './interstellar'
import { resolveMedia, useStudy } from './persistence'

const buttonVariants = cva('button', {
  variants: { variant: { primary: 'button-primary', outline: 'button-outline', quiet: 'button-quiet', danger: 'button-danger' }, size: { normal: '', small: 'button-sm', icon: 'button-icon' } },
  defaultVariants: { variant: 'primary', size: 'normal' },
})

export function Button({ asChild, className, variant, size, ...props }: ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'button'
  return <Comp className={twMerge(clsx(buttonVariants({ variant, size }), className))} {...props} />
}

export function Modal({ title, description, open, onChange, children }: {
  title: string; description: string; open: boolean; onChange: (open: boolean) => void; children: ReactNode
}) {
  return <Dialog.Root open={open} onOpenChange={onChange}>
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className="dialog-content">
        <Dialog.Close asChild><Button className="dialog-close" size="icon" variant="quiet" aria-label="Close"><X size={18} /></Button></Dialog.Close>
        <Dialog.Title><Tars /> {title}</Dialog.Title>
        <Dialog.Description>{description}</Dialog.Description>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}

export function ConfirmDelete({ title, description, action = 'Delete', onConfirm, close }: {
  title: string; description: string; action?: string; onConfirm: () => Promise<void>; close: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return <Modal open onChange={open => { if (!open && !busy) close() }} title={title} description={description}>
    {error && <Notice>{error}</Notice>}
    <div className="dialog-actions">
      <Button variant="outline" disabled={busy} onClick={close}>Cancel</Button>
      <Button variant="danger" disabled={busy} onClick={async () => {
        setBusy(true)
        setError('')
        try { await onConfirm(); close() }
        catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not delete this. Try again.'); setBusy(false) }
      }}>{busy ? 'Deleting…' : action}</Button>
    </div>
  </Modal>
}

export function Notice({ children }: { children: ReactNode }) {
  return <div className="notice" role="status"><CircleAlert size={17} /> <span>{children}</span></div>
}

export function PageHeading({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return <header className="page-heading">
    <div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
    {actions && <div className="page-actions">{actions}</div>}
  </header>
}

export function useMedia(testId: string, name?: string): { src?: string; error?: string } {
  const owner = useStudy(state => state.owner)
  const [media, setMedia] = useState<{ key: string; src?: string; error?: string }>()
  const key = `${owner}/${testId}/${name ?? ''}`
  useEffect(() => {
    if (!name) return
    let done = false
    let objectUrl: string | undefined
    resolveMedia(owner, testId, name).then(src => {
      if (src.startsWith('blob:')) objectUrl = src
      if (done && objectUrl) URL.revokeObjectURL(objectUrl)
      if (!done) setMedia({ key, src })
    }).catch(error => { if (!done) setMedia({ key, error: error.message }) })
    return () => {
      done = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [key, name, owner, testId])
  return media?.key === key ? media : {}
}

export function QuestionImage({ testId, name, alt }: { testId: string; name: string; alt: string }) {
  const { src, error } = useMedia(testId, name)
  const [broken, setBroken] = useState('')
  if (error || (src && broken === src)) return <Notice>Unable to load image: {alt}</Notice>
  return src ? <img className="question-image" src={src} alt={alt} onError={() => setBroken(src)} /> : <p className="muted">Loading image…</p>
}
