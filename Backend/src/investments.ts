import express from 'express'
import { authenticate, requireStorage, apiError } from './auth.js'
import type { SupabaseClient, User } from '@supabase/supabase-js'

export function investmentRouter(auth: SupabaseClient | null, db: SupabaseClient | null) {
  const router = express.Router()
  router.use(authenticate(auth), requireStorage(db))
  router.get('/settings', async (_req, res) => {
    const { data, error } = await db!.from('investment_settings').select('daily_rate_basis_points,term_days').eq('id', true).single()
    if (error) { res.status(503).json({ error: 'Investment settings are temporarily unavailable.' }); return }
    const row = data as Record<string, unknown>
    res.json({ dailyRate: Number(row.daily_rate_basis_points) / 100, termDays: Number(row.term_days) })
  })
  router.get('/', async (_req, res) => {
    const user = res.locals.user as User
    const { data, error } = await db!.rpc('investment_position_summary', { p_actor: user.id })
    if (error) { res.status(503).json({ error: 'Investment records are temporarily unavailable.' }); return }
    res.json(data || [])
  })
  router.use(apiError('Investment records are unavailable.'))
  return router
}
