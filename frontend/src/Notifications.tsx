import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Bell } from 'lucide-react'
import { useApp } from './state'
import type { AdminNotification } from './domain/admin'
import type { PaymentAccess } from './domain/payments'
import { listNotifications, markNotificationRead } from './lib/admin'

export function NotificationsBell() {
  const { session, demo } = useApp()
  const token = session?.access_token
  const demoId = demo?.id
  const access = useMemo<PaymentAccess | null>(() => demoId ? { demoId } : token ? { accessToken: token } : null, [demoId, token])
  const [rows, setRows] = useState<AdminNotification[]>([])
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [panelStyle, setPanelStyle] = useState<{ top: number; maxHeight: number }>({ top: 72, maxHeight: 420 })
  const wrapRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!access) return
    let active = true
    const load = () => listNotifications(access).then(data => { if (active) { setRows(data); setError('') } }).catch(err => { if (active) setError(err.message || 'Notifications unavailable.') })
    load()
    const timer = window.setInterval(load, 30000)
    return () => { active = false; window.clearInterval(timer) }
  }, [access])
  useEffect(() => {
    if (!open) return
    const place = () => {
      const rect = buttonRef.current?.getBoundingClientRect()
      const margin = 10
      const vh = window.innerHeight
      const topBase = rect ? rect.bottom + 8 : 72
      const top = Math.max(margin, Math.round(topBase))
      const maxHeight = Math.max(180, vh - top - margin)
      setPanelStyle({ top, maxHeight })
    }
    place()
    const close = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (wrapRef.current?.contains(target) || panelRef.current?.contains(target)) return
      setOpen(false)
    }
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    document.addEventListener('mousedown', close)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); document.removeEventListener('mousedown', close) }
  }, [open])
  const unread = rows.filter(row => !row.read).length
  async function read(row: AdminNotification) {
    if (!access || row.read) return
    try { await markNotificationRead(access, row.id); setRows(current => current.map(item => item.id === row.id ? { ...item, read: true } : item)) } catch { /* keep unread state */ }
  }
  if (!access || demoId) return null
  return <div className="account-menu-container notifications-wrap" ref={wrapRef}>
    <button ref={buttonRef} className="header-theme notification-button" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(v => !v)}>
      <Bell size={19} />
      {unread > 0 && <span className="notification-badge">{unread > 99 ? '99+' : unread}</span>}
    </button>
    {open && createPortal(<div ref={panelRef} className="panel notifications-panel" role="dialog" aria-label="Notifications" style={{ top: panelStyle.top, maxHeight: panelStyle.maxHeight }}>
      <div className="notifications-panel-head"><strong>Notifications</strong><button className="text-link" onClick={() => setOpen(false)}>Close</button></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {!rows.length && !error && <p className="muted">No notifications yet.</p>}
      <div className="notifications-list">
        {rows.map(row => <button key={row.id} className={`notification-item ${row.read ? '' : 'unread'}`} onClick={() => void read(row)}>
          <div className="notification-item-top"><strong>{row.title}</strong>{!row.read && <span className="notification-new">New</span>}</div>
          <p>{row.body}</p>
          <small>{new Date(row.createdAt).toLocaleString()}</small>
        </button>)}
      </div>
    </div>}
  </div>
}
