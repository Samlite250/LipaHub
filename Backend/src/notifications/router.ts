import express from 'express'
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import { authenticate, requireAdmin, requireStorage, apiError } from '../auth.js'
import { AdminInputError, notificationInput, uuid } from '../admin/validation.js'

function fail(message: string, status: number): never { throw Object.assign(new Error(message), { status }) }

export function notificationRouter(auth: SupabaseClient | null, service?: SupabaseClient | null) {
  const router = express.Router()
  const db = service === undefined ? process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }) : null : service
  router.use(authenticate(auth), requireStorage(db))
  router.get('/', async (_req, res) => {
    const user = res.locals.user as User
    const { data, error } = await db!.from('system_notifications').select('id,title,body,audience,country,target_user_id,created_at').order('created_at', { ascending: false }).limit(100)
    if (error) { res.status(503).json({ error: 'Notifications are unavailable.' }); return }
    const ids = (data || []).map(row => row.id)
    const { data: reads } = ids.length ? await db!.from('system_notification_reads').select('notification_id').eq('user_id', user.id).in('notification_id', ids) : { data: [] as { notification_id: string }[] }
    const read = new Set((reads || []).map(row => row.notification_id))
    res.json((data || []).map(row => ({ id: row.id, title: row.title, body: row.body, audience: row.audience, country: row.country, targetUserId: row.target_user_id, createdAt: row.created_at, read: read.has(row.id) })))
  })
  router.post('/:id/read', async (req, res) => {
    const user = res.locals.user as User
    const id = uuid(req.params.id)
    const { error } = await db!.from('system_notification_reads').upsert({ notification_id: id, user_id: user.id, read_at: new Date().toISOString() }, { onConflict: 'notification_id,user_id' })
    if (error) { res.status(503).json({ error: 'Unable to update notification.' }); return }
    res.status(204).end()
  })
  router.use(apiError('Notifications are unavailable.'))
  return router
}

export function adminNotificationRouter(auth: SupabaseClient | null, service?: SupabaseClient | null) {
  const router = express.Router()
  const db = service === undefined ? process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }) : null : service
  router.use(authenticate(auth), requireAdmin, requireStorage(db), express.json({ limit: '24kb' }))
  router.get('/', async (_req, res) => {
    const { data, error } = await db!.from('system_notifications').select('id,title,body,audience,country,target_user_id,created_at,actor_id').order('created_at', { ascending: false }).limit(200)
    if (error) fail('Notifications are unavailable.', 503)
    res.json((data || []).map(row => ({ id: row.id, title: row.title, body: row.body, audience: row.audience, country: row.country, targetUserId: row.target_user_id, createdAt: row.created_at, actorId: row.actor_id })))
  })
  router.post('/', async (req, res) => {
    const input = notificationInput(req.body || {})
    if (input.target_user_id) {
      const { data, error } = await db!.auth.admin.getUserById(input.target_user_id)
      if (error || !data.user) throw new AdminInputError('Selected user was not found.')
    }
    const actor = res.locals.user as User
    const { data, error } = await db!.from('system_notifications').insert({ ...input, actor_id: actor.id }).select('id,title,body,audience,country,target_user_id,created_at').single()
    if (error) fail('Unable to send notification.', 503)
    await db!.from('system_admin_audit').insert({ actor_id: actor.id, action: 'notifications.send', target_id: data!.id, outcome: 'succeeded' })
    res.status(201).json({ id: data!.id, title: data!.title, body: data!.body, audience: data!.audience, country: data!.country, targetUserId: data!.target_user_id, createdAt: data!.created_at, read: false })
  })
  router.use(apiError('Unable to complete this notification operation.'))
  return router
}
