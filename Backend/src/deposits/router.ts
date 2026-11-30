import { randomUUID } from 'node:crypto'
import express from 'express'
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import { authenticate, apiError, requireAdmin, requireStorage } from '../auth.js'
import { countries, country, InputError } from '../payments/validation.js'
import { depositDefaultMethods, depositInstructions, depositRequestInput, depositReviewInput } from './validation.js'

const bucket = 'deposit-proofs'
type Row = Record<string, unknown>
function fail(message: string, status = 500): never { throw Object.assign(new Error(message), { status }) }
function databaseError(error: { code?: string } | null) {
  if (!error) return
  if (error.code === '42501') fail('This deposit review is not permitted.', 403)
  if (error.code === 'P0002') fail('Deposit request not found.', 404)
  if (['22023', '23514'].includes(error.code || '')) fail('Invalid deposit details or review. Check the request and reload.', 400)
  if (['23505', '40001'].includes(error.code || '')) fail('This deposit changed or was already submitted. Reload before continuing.', 409)
  fail('Deposit storage is unavailable. Check the server configuration and migration.', 503)
}
export function mapDepositRequest(row: Row) {
  return {
    id: row.id, userId: row.user_id, country: row.country, currency: row.currency,
    amountMinor: Number(row.amount_minor || 0), status: row.status,
    fullName: row.full_name, phone: row.phone, transactionReference: row.transaction_reference,
    instructionVersion: row.instruction_version, paymentMethod: row.payment_method,
    submittedAt: row.created_at, reviewNote: row.review_note, reviewVersion: Number(row.review_version || 1),
    reviewedAt: row.reviewed_at, creditedMinor: Number(row.credited_minor || 0),
    files: ((row.deposit_proofs || []) as Row[]).map(file => ({ id: file.id, name: file.original_name, type: file.mime_type, size: file.size_bytes })),
  }
}
export function depositRouter(auth: SupabaseClient | null, service?: SupabaseClient | null, depositRequests?: boolean) {
  const router = express.Router()
  const enabled = depositRequests ?? (process.env.DEPOSIT_REQUESTS_ENABLED === 'true')
  const db = service === undefined ? process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }) : null : service
  router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next() })
  router.use(authenticate(auth), requireStorage(db))
  function visibleMethods(value: Row[], user: User) {
    return user.app_metadata.role === 'admin' ? value : value.filter(method => method.enabled === true)
  }
  router.get('/instructions', async (_req, res) => {
    const { data, error } = await db!.from('deposit_instructions').select('*').limit(countries.length)
    databaseError(error)
    const saved = new Map((data || []).map(row => [row.country, row]))
    res.json(countries.map(region => {
      const row = saved.get(region)
      return { country: region, version: row?.version || 0, methods: visibleMethods((row?.methods || depositDefaultMethods(region)) as Row[], res.locals.user as User), updatedAt: row?.updated_at || null, depositRequestsEnabled: enabled }
    }))
  })
  router.get('/instructions/:country', async (req, res) => {
    const region = country(req.params.country)
    const { data, error } = await db!.from('deposit_instructions').select('*').eq('country', region).maybeSingle()
    databaseError(error)
    res.json({ country: region, version: data?.version || 0, methods: visibleMethods((data?.methods || depositDefaultMethods(region)) as Row[], res.locals.user as User), updatedAt: data?.updated_at || null, depositRequestsEnabled: enabled })
  })
  router.put('/admin/instructions/:country', requireAdmin, express.json({ limit: '16kb' }), async (req, res) => {
    const region = country(req.params.country)
    const value = depositInstructions(req.body || {}, region)
    const { data, error } = await db!.rpc('save_deposit_instructions', { p_country: region, p_methods: value.methods, p_expected_version: value.version, p_actor: (res.locals.user as User).id })
    databaseError(error)
    const row = Array.isArray(data) ? data[0] : data
    res.json({ country: region, version: row.version, methods: row.methods, updatedAt: row.updated_at, depositRequestsEnabled: enabled })
  })
  router.get('/requests', async (_req, res) => {
    const { data, error } = await db!.from('deposit_requests').select('*, deposit_proofs(*)').eq('user_id', (res.locals.user as User).id).order('created_at', { ascending: false }).limit(200)
    databaseError(error); res.json((data || []).map(mapDepositRequest))
  })
  router.get('/admin/requests', requireAdmin, async (_req, res) => {
    const { data, error } = await db!.from('deposit_requests').select('*, deposit_proofs(*)').order('created_at', { ascending: false }).limit(200)
    databaseError(error); res.json((data || []).map(mapDepositRequest))
  })
  router.post('/requests', (_req, res, next) => { if (!enabled) { res.status(503).json({ error: 'Live deposit requests are disabled' }); return } next() }, express.json({ limit: '4300kb' }), async (req, res) => {
    const input = depositRequestInput(req.body || {})
    const user = res.locals.user as User
    const { data: config, error: configError } = await db!.from('deposit_instructions').select('*').eq('country', input.country).maybeSingle()
    databaseError(configError)
    const method = (config?.methods as Row[] | undefined)?.find(method => method.id === input.methodId && method.enabled === true)
    if (!config || !method || config.version !== input.instructionVersion) fail('Deposit instructions changed or are unavailable. Reopen the deposit page before submitting.', 409)
    const id = randomUUID(); const uploaded: string[] = []
    let submissionStarted = false; let rollbackConfirmed = false
    try {
      const metadata: Row[] = []
      for (const file of input.files) {
        const fileId = randomUUID(); const path = `${user.id}/${id}/${fileId}.${file.extension}`
        const { error } = await db!.storage.from(bucket).upload(path, file.bytes, { contentType: file.type, upsert: false, cacheControl: '0' })
        if (error) fail('Unable to store the deposit screenshot privately. No request was submitted.', 503)
        uploaded.push(path); metadata.push({ id: fileId, object_path: path, original_name: file.name, mime_type: file.type, size_bytes: file.bytes.length })
      }
      submissionStarted = true
      const { error } = await db!.rpc('submit_deposit_request', { p_actor: user.id, p_payload: { id, country: input.country, amountMinor: input.amountMinor, fullName: input.fullName, phone: input.phone, transactionReference: input.transactionReference, instructionVersion: input.instructionVersion, methodId: input.methodId, files: metadata } })
      rollbackConfirmed = !!error?.code && ['23505', '23514', '23502', '23503', '40001', '42501', '22023'].includes(error.code)
      databaseError(error)
    } catch (err) {
      if (submissionStarted && !rollbackConfirmed) {
        try {
          const receipt = await db!.from('deposit_requests').select('*, deposit_proofs(*)').eq('id', id).eq('user_id', user.id).maybeSingle()
          if (!receipt.error && receipt.data) { res.status(201).json(mapDepositRequest(receipt.data)); return }
        } catch { fail('Submission outcome is uncertain. Check your deposit history before retrying.', 503) }
        fail('Submission outcome is uncertain. Check your deposit history before retrying.', 503)
      }
      if (uploaded.length) {
        try {
          const cleanup = await db!.storage.from(bucket).remove(uploaded)
          if (cleanup.error) console.error('Deposit proof cleanup requires reconciliation.', { requestId: id })
        } catch { console.error('Deposit proof cleanup requires reconciliation.', { requestId: id }) }
      }
      throw err
    }
    const { data: row, error } = await db!.from('deposit_requests').select('*, deposit_proofs(*)').eq('id', id).eq('user_id', user.id).single()
    databaseError(error); res.status(201).json(mapDepositRequest(row!))
  })
  router.patch('/admin/requests/:id', requireAdmin, express.json({ limit: '8kb' }), async (req, res) => {
    const input = depositReviewInput(req.body || {})
    const id = String(req.params.id || '')
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new InputError('Invalid deposit ID.')
    const { error } = await db!.rpc('review_deposit_request', { p_id: id, p_status: input.status, p_note: input.note, p_actor: (res.locals.user as User).id, p_expected_version: input.version })
    databaseError(error); res.status(204).end()
  })
  router.get('/requests/:id/files/:fileId', async (req, res) => {
    const user = res.locals.user as User
    let query = db!.from('deposit_requests').select('id').eq('id', req.params.id)
    if (user.app_metadata.role !== 'admin') query = query.eq('user_id', user.id)
    const { data: request, error: requestError } = await query.maybeSingle(); databaseError(requestError)
    if (!request) fail('Deposit proof not found', 404)
    const { data: file, error } = await db!.from('deposit_proofs').select('object_path').eq('id', req.params.fileId).eq('request_id', req.params.id).maybeSingle()
    databaseError(error); if (!file) fail('Deposit proof not found', 404)
    const { data, error: storageError } = await db!.storage.from(bucket).createSignedUrl(file.object_path, 60)
    if (storageError || !data) fail('Unable to open the private deposit proof', 503)
    res.json({ url: data.signedUrl })
  })
  router.use(apiError('Unable to complete this deposit request.'))
  return router
}
