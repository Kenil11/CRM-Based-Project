import { createContext, useCallback, useContext, useState, type PropsWithChildren, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, XCircle, X } from 'lucide-react'
import { IconButton } from '../components/atoms'

type Toast = { id: number; title: string; description?: string; tone?: 'success' | 'error'; action?: ReactNode; duration?: number }
const ToastContext = createContext<{ push: (toast: Omit<Toast, 'id'>) => number; dismiss: (id: number) => void } | null>(null)

export function ToastProvider({ children }: PropsWithChildren) {
  const [items, setItems] = useState<Toast[]>([])
  const dismiss = useCallback((id: number) => setItems((current) => current.filter((item) => item.id !== id)), [])
  const push = useCallback((toast: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.floor(Math.random() * 1000)
    setItems((current) => [...current, { ...toast, id }])
    window.setTimeout(() => dismiss(id), toast.duration ?? 5000)
    return id
  }, [dismiss])
  return <ToastContext.Provider value={{ push, dismiss }}>
    {children}
    <div className="fixed bottom-5 right-5 z-[100] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2" aria-live="polite" aria-atomic="false">
      <AnimatePresence initial={false}>
        {items.map((item) => <motion.div key={item.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 20 }} transition={{ duration: .18 }}
          className="flex items-start gap-3 rounded-xl border border-line bg-panel p-4 text-ink shadow-float" role={item.tone === 'error' ? 'alert' : 'status'}>
          {item.tone === 'error' ? <XCircle className="mt-0.5 size-5 shrink-0 text-danger" /> : <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-brand" />}
          <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{item.title}</p>{item.description && <p className="mt-0.5 text-sm text-muted">{item.description}</p>}{item.action && <div className="mt-2">{item.action}</div>}</div>
          <IconButton label="Dismiss notification" size="icon-sm" onClick={() => dismiss(item.id)}><X className="size-4" /></IconButton>
        </motion.div>)}
      </AnimatePresence>
    </div>
  </ToastContext.Provider>
}

export function useToast() {
  const value = useContext(ToastContext)
  if (!value) throw new Error('useToast must be used inside ToastProvider')
  return value
}
