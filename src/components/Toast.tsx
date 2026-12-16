import { useEffect, useState } from 'react'
import { useStore } from '../store'

export function Toast() {
  const toast = useStore((s) => s.toast)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!toast) return
    setVisible(true)
    const t = setTimeout(() => setVisible(false), 3800)
    return () => clearTimeout(t)
  }, [toast])
  if (!toast || !visible) return null
  const tone = toast.tone === 'ok' ? 'border-selva/50' : toast.tone === 'bad' ? 'border-coral/50' : 'border-mar/40'
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4" role="status" aria-live="polite">
      <div key={toast.id} className={`glass animate-fade-up rounded-2xl border ${tone} px-4 py-2.5 text-sm text-slate-100`}>{toast.text}</div>
    </div>
  )
}
