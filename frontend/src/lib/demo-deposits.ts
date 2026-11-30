import { parseWalletAmount, storedDemoBaseline, walletCurrency, type AccountBalance, type BalanceEntry } from '../domain/balances'
import type { Country } from '../domain/countries'
import { defaultDepositInstructions, validateDepositInstructions, type DepositInstructions, type DepositRequest, type DepositStatus, type SubmitDeposit } from '../domain/deposits'
import { validateProofImages } from '../domain/payments'
import { idbComplete, idbResult as result, openDemoDatabase } from './demo-database'

export async function demoDepositInstructions(country: Country): Promise<DepositInstructions> {
  const db = await openDemoDatabase()
  try { return await result<DepositInstructions | undefined>(db.transaction('depositInstructions').objectStore('depositInstructions').get(country)) || { ...defaultDepositInstructions(country), depositRequestsEnabled: true } } finally { db.close() }
}

export async function saveDemoDepositInstructions(value: DepositInstructions): Promise<DepositInstructions> {
  const error = validateDepositInstructions(value)
  if (error) throw new Error(error)
  const db = await openDemoDatabase()
  try {
    const tx = db.transaction('depositInstructions', 'readwrite'); const done = idbComplete(tx)
    const store = tx.objectStore('depositInstructions')
    const current = await result<DepositInstructions | undefined>(store.get(value.country))
    if ((current?.version || 0) !== value.version) { tx.abort(); await done.catch(() => {}); throw new Error('Instructions changed. Reload them before saving.') }
    const next = { ...value, version: value.version + 1, updatedAt: new Date().toISOString(), depositRequestsEnabled: true }
    store.put(next); await done; return next
  } finally { db.close() }
}

export async function demoDepositRequests(userId?: string): Promise<DepositRequest[]> {
  const db = await openDemoDatabase()
  try { const rows = await result<DepositRequest[]>(db.transaction('depositRequests').objectStore('depositRequests').getAll()); return rows.filter(row => !userId || row.userId === userId).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)) } finally { db.close() }
}

export async function submitDemoDeposit(userId: string, input: SubmitDeposit): Promise<DepositRequest> {
  await validateProofImages(input.files)
  const amountMinor = parseWalletAmount(input.amount, walletCurrency(input.country))
  if (amountMinor < 1) throw new Error('Enter a deposit amount greater than zero.')
  const db = await openDemoDatabase()
  try {
    const tx = db.transaction(['depositInstructions', 'depositRequests'], 'readwrite'); const done = idbComplete(tx)
    const instructions = await result<DepositInstructions | undefined>(tx.objectStore('depositInstructions').get(input.country))
    const method = instructions?.methods.find(item => item.id === input.methodId && item.enabled)
    if (!instructions || !method || instructions.version !== input.instructionVersion) { tx.abort(); await done.catch(() => {}); throw new Error('Deposit instructions changed. Reopen this page before submitting.') }
    const row: DepositRequest = {
      id: crypto.randomUUID(), userId, country: input.country, currency: walletCurrency(input.country), amountMinor,
      status: 'pending_review', fullName: input.fullName.trim(), phone: input.phone.trim(),
      transactionReference: input.transactionReference.trim(), instructionVersion: instructions.version, paymentMethod: method,
      files: input.files.map(file => ({ id: crypto.randomUUID(), name: file.name, type: file.type, size: file.size, blob: file })),
      submittedAt: new Date().toISOString(), reviewNote: '', reviewVersion: 1, creditedMinor: 0,
    }
    tx.objectStore('depositRequests').put(row); await done; return row
  } finally { db.close() }
}

export async function reviewDemoDeposit(id: string, status: DepositStatus, note: string, version: number, actorId: string): Promise<void> {
  if (status !== 'under_review' && note.trim().length < 3) throw new Error('Enter a review note before approving or rejecting a deposit.')
  const db = await openDemoDatabase()
  try {
    const tx = db.transaction(['depositRequests', 'wallets', 'entries'], 'readwrite'); const done = idbComplete(tx); const store = tx.objectStore('depositRequests')
    const row = await result<DepositRequest | undefined>(store.get(id))
    if (row && row.status === status && row.reviewNote === note.trim() && (row.reviewVersion || 1) === version + 1) { await done; return }
    if (!row || !['pending_review', 'under_review'].includes(row.status) || (row.reviewVersion || 1) !== version) { tx.abort(); await done.catch(() => {}); throw new Error('This deposit was already reviewed or changed. Reload it.') }
    let creditedMinor = 0
    if (status === 'verified') {
      const baseline = storedDemoBaseline(row.userId, row.country)
      const wallet = await result<AccountBalance | undefined>(tx.objectStore('wallets').get(`${row.userId}:${row.country}`)) || baseline
      creditedMinor = row.amountMinor
      if (!row.files.length || !Number.isSafeInteger(creditedMinor) || creditedMinor < 1 || wallet.availableMinor + creditedMinor > 1_000_000_000_000) { tx.abort(); await done.catch(() => {}); throw new Error('Invalid deposit proof or balance limit.') }
      const now = new Date().toISOString()
      const entry: BalanceEntry = { id: crypto.randomUUID(), userId: row.userId, country: row.country, currency: wallet.currency, availableBefore: wallet.availableMinor, availableAfter: wallet.availableMinor + creditedMinor, bonusBefore: wallet.bonusMinor, bonusAfter: wallet.bonusMinor, clearingDelta: -creditedMinor, reason: `Deposit credited: ${row.id}`, actorId, requestId: row.id, createdAt: now }
      tx.objectStore('entries').add(entry)
      tx.objectStore('wallets').put({ ...wallet, id: `${row.userId}:${row.country}`, availableMinor: wallet.availableMinor + creditedMinor, version: wallet.version + 1, updatedAt: now })
    }
    store.put({ ...row, status, reviewNote: note.trim(), reviewVersion: version + 1, reviewedAt: new Date().toISOString(), creditedMinor }); await done
    window.dispatchEvent(new CustomEvent('lipahub-balance-changed', { detail: { userId: row.userId, country: row.country } }))
  } finally { db.close() }
}
