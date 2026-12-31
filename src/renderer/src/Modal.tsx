import { useLayoutEffect, useRef, type ReactNode } from 'react'

/** True once the button that had focus is gone or disabled. A dialog can count as having focus itself. */
export const nothingHasFocus = () => document.activeElement === document.body || document.activeElement instanceof HTMLDialogElement

/** A native dialog, which keeps focus inside and gives it back to the page when closed. */
export function Modal({ className, label, onClose, children }: {
  className: string
  label: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} className={className} aria-label={label} onCancel={(event) => { event.preventDefault(); onClose() }}>
      {children}
    </dialog>
  )
}
