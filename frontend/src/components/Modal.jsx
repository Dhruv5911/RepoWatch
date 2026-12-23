import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

let scrollLockCount = 0
let savedBodyOverflow = ''

export function lockBodyScroll() {
  if (scrollLockCount === 0) {
    savedBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  scrollLockCount += 1
}

export function unlockBodyScroll() {
  if (scrollLockCount <= 0) return
  scrollLockCount -= 1
  if (scrollLockCount === 0) {
    document.body.style.overflow = savedBodyOverflow
  }
}

function useOverlayBehavior(open, onClose) {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    lockBodyScroll()
    const onKey = (e) => {
      if (e.key === 'Escape') onCloseRef.current?.()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      unlockBodyScroll()
      window.removeEventListener('keydown', onKey)
    }
  }, [open])
}

export default function Modal({ open, onClose, title, children, footer, width = 'max-w-md' }) {
  useOverlayBehavior(open, onClose)

  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm anim-fade" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className={`relative w-full ${width} max-h-[85vh] rounded-2xl border border-white/[0.12] bg-[#0E0E11] shadow-[0_24px_64px_rgba(0,0,0,0.75)] flex flex-col overflow-hidden anim-rise`}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-line shrink-0">
          <h2 className="text-[14px] font-medium truncate">{title}</h2>
          <button className="btn btn-ghost btn-sm px-2" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="px-5 py-4 text-[13px] text-fg-2 overflow-y-auto">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-5 py-3 border-t border-line shrink-0">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Delete', onConfirm, onCancel, busy, danger = true }) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      footer={
        <>
          <button className="btn btn-secondary btn-sm" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button className={`btn btn-sm ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>
            {busy ? 'Working…' : confirmLabel}
          </button>
        </>
      }
    >
      {message}
    </Modal>
  )
}

export function Drawer({ open, onClose, title, subtitle, children, width = 'max-w-2xl' }) {
  useOverlayBehavior(open, onClose)

  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm anim-fade" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className={`relative w-full ${width} max-h-[85vh] rounded-2xl border border-white/[0.12] bg-[#0E0E11] shadow-[0_24px_64px_rgba(0,0,0,0.75)] flex flex-col overflow-hidden anim-rise`}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-line shrink-0">
          <div className="min-w-0">
            <h2 className="text-[14px] font-medium truncate">{title}</h2>
            {subtitle && <p className="text-[12px] text-fg-3 truncate mt-0.5">{subtitle}</p>}
          </div>
          <button className="btn btn-ghost btn-sm px-2 shrink-0" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
