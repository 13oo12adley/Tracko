import { useEffect, useRef, type ReactNode } from 'react'

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    document.documentElement.style.overflow = 'hidden'
    return () => { document.documentElement.style.overflow = '' }
  }, [])
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <h2 className="font-display text-xl font-bold leading-tight">{title}</h2>
        <button className="-mr-2 -mt-1 min-h-11 shrink-0 px-2 font-semibold text-soft" onClick={onClose}>Close</button>
      </div>
      {children}
    </dialog>
  )
}
