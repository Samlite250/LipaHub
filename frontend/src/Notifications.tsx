import { useEffect, useMemo, useState } from 'react'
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
  useEffect(() => {
    if (!access) return
    let active = true
    const load = () => listNotifications(access).then(data => { if (active) { setRows(data); setError('') } }).catch(err => { if (active) setError(err.message || 'Notifications unavailable.') })
    load()
    const timer = window.setInterval(load, 30000)
    return () => { active = false; window.clearInterval(timer) }
  }, [access])
  const unread = rows.filter(row => !row.read).length
  async function read(row: AdminNotification) {
    if (!access || row.read) return
    try { await markNotificationRead(access, row.id); setRows(current => current.map(item => item.id === row.id ? { ...item, read: true } : item)) } catch { /* keep unread state */ }
  }
  if (!access || demoId) return null
  return <div className="notifications-wrap" style={{ position: 'relative' }}>
    <button className="header-theme" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} onClick={() => setOpen(v => !v)} style={{ position: 'relative' }}>
      <Bell size={19} />
      {unread > 0 && <span style={{ position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9, background: '#ef4444', color: '#fff', fontSize: 10, lineHeight: '18px', textAlign: 'center', padding: '0 4px' }}>{unread > 99 ? '99+' : unread}</span>}
    </button>
    {open && <div className="panel" style={{ position: 'absolute', right: 0, top: 'calc(100% + 8px)', width: 'min(360px, 90vw)', maxHeight: 420, overflow: 'auto', zIndex: 40, padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}><strong>Notifications</strong><button className="text-link" onClick={() => setOpen(false)}>Close</button></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {!rows.length && !error && <p className="muted">No notifications yet.</p>}
      {rows.map(row => <button key={row.id} onClick={() => void read(row)} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 8px', border: 0, borderBottom: '1px solid rgba(0,0,0,.08)', background: row.read ? 'transparent' : 'rgba(99,102,241,.08)', borderRadius: 8, cursor: 'pointer' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><strong style={{ fontSize: 13 }}>{row.title}</strong>{!row.read && <span style={{ fontSize: 10, color: '#6366f1' }}>New</span>}</div>
        <p style={{ margin: '4px 0 0', fontSize: 12, opacity: .85 }}>{row.body}</p>
        <small style={{ opacity: .6 }}>{new Date(row.createdAt).toLocaleString()}</small>
      </button>)}
    </div>}
  </div>
}
