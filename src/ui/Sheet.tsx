import { useEffect, useRef, type ReactNode } from 'react'

/** A panel that always stays inside the part of the screen the keyboard leaves free. */
export function Sheet({ title, onClose, tall, children }: { title: string; onClose: () => void; tall?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    document.documentElement.style.overflow = 'hidden'
    const vv = window.visualViewport
    const fit = () => {
      if (!vv) return
      d.style.setProperty('--free', `${vv.height}px`)
      d.style.setProperty('--keyboard', `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`)
    }
    fit()
    vv?.addEventListener('resize', fit)
    vv?.addEventListener('scroll', fit)
    return () => {
      document.documentElement.style.overflow = ''
      vv?.removeEventListener('resize', fit)
      vv?.removeEventListener('scroll', fit)
    }
  }, [])
  return (
    <dialog ref={ref} className={`sheet ${tall ? 'sheet-tall' : ''}`} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="mb-2 flex items-start justify-between gap-3">
        <h2 className="font-display text-xl font-bold leading-tight">{title}</h2>
        <button className="-mr-2 -mt-2 min-h-11 shrink-0 px-2 font-semibold text-soft" onClick={onClose}>Close</button>
      </div>
      {children}
    </dialog>
  )
}
