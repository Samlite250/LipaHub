import { useEffect, useMemo, useRef, useState } from 'react'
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
  const [panelStyle, setPanelStyle] = useState<{ top: number; right: number }>({ top: 72, right: 12 })
  const wrapRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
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
      if (!rect) return
      const margin = 12
      const panelWidth = Math.min(360, window.innerWidth - margin * 2)
      const preferredRight = window.innerWidth - rect.right
      const right = Math.min(window.innerWidth - panelWidth - margin, Math.max(margin, preferredRight))
      const top = Math.min(rect.bottom + 8, window.innerHeight - 160)
      setPanelStyle({ top: Math.max(margin, top), right: Math.max(margin, right) })
    }
    place()
    const close = (event: MouseEvent) => { const target = event.target; if (target instanceof Node && !wrapRef.current?.contains(target)) setOpen(false) }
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
    {open && <div className="panel notifications-panel" role="dialog" aria-label="Notifications" style={{ top: panelStyle.top, right: panelStyle.right }}>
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
