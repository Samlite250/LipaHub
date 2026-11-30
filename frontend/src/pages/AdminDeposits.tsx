import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ArrowRight, Image, RefreshCw, Search, ShieldCheck, Wallet } from 'lucide-react'
import { Modal } from '../components'
import { CountryFlag } from '../CountryFlag'
import { countries, type Country } from '../domain/countries'
import { walletMoney } from '../domain/balances'
import { depositStatusLabel, type DepositAccess, type DepositInstructions, type DepositRequest, type DepositStatus } from '../domain/deposits'
import type { PaymentMethod } from '../domain/payments'
import { depositImageUrl, loadAllDepositInstructions, loadDepositRequests, reviewDeposit, saveDepositInstructions } from '../lib/deposits'
import './Payments.css'
import './Admin.css'

type Props = { access: DepositAccess; revision: number; onChanged: () => void }
const statusFilters: { value: 'all' | DepositStatus; label: string }[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'pending_review', label: 'Pending review' },
  { value: 'under_review', label: 'Under review' },
  { value: 'verified', label: 'Credited' },
  { value: 'rejected', label: 'Rejected' },
]

export function AdminDeposits({ access, revision, onChanged }: Props) {
  const [rows, setRows] = useState<DepositRequest[]>([])
  const [markets, setMarkets] = useState<DepositInstructions[]>([])
  const [country, setCountry] = useState<Country>('Rwanda')
  const [view, setView] = useState<'queue' | 'instructions'>('queue')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<'all' | DepositStatus>('all')
  const [image, setImage] = useState<{ row: DepositRequest; id: string } | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [tick, setTick] = useState(0)
  const config = useMemo(() => markets.find(item => item.country === country) || null, [markets, country])
  useEffect(() => {
    let active = true
    setLoading(true); setError('')
    Promise.all([loadDepositRequests(access, true), loadAllDepositInstructions(access)])
      .then(([requests, instructions]) => { if (active) { setRows(requests); setMarkets(instructions) } })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : 'Unable to load deposits.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [access, revision, tick])
  function editMethod(id: string, patch: Partial<PaymentMethod>) {
    setNotice('')
    setMarkets(previous => previous.map(item => item.country === country ? { ...item, methods: item.methods.map(method => method.id === id ? { ...method, ...patch } : method) } : item))
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (!config) return
    setSaving(true); setError(''); setNotice('')
    try {
      const saved = await saveDepositInstructions(access, config)
      setMarkets(previous => previous.map(item => item.country === saved.country ? saved : item))
      setNotice('Deposit instructions saved.')
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save deposit instructions.') }
    finally { setSaving(false) }
  }
  const counts = {
    pending_review: rows.filter(row => row.status === 'pending_review').length,
    under_review: rows.filter(row => row.status === 'under_review').length,
    verified: rows.filter(row => row.status === 'verified').length,
    rejected: rows.filter(row => row.status === 'rejected').length,
  }
  const attention = counts.pending_review + counts.under_review
  const filtered = rows.filter(row => (status === 'all' || row.status === status) && `${row.fullName} ${row.phone} ${row.id} ${row.transactionReference} ${row.paymentMethod.name}`.toLowerCase().includes(search.toLowerCase().trim()))
  return <div className="admin-deposits">
    <div className="admin-subtabs" role="tablist" aria-label="Deposit administration"><button role="tab" aria-selected={view === 'queue'} onClick={() => setView('queue')}>Deposit requests{attention ? <b>{attention}</b> : null}</button><button role="tab" aria-selected={view === 'instructions'} onClick={() => setView('instructions')}>Deposit instructions</button></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="form-success" role="status">{notice}</p>}
    {loading && <p className="admin-loading admin-padded" role="status">Loading deposit data…</p>}
    {view === 'instructions' && config && <section className="panel admin-payment-editor"><div className="admin-editor-heading"><div><h2>Country deposit settings</h2><p>Publish the recipient details and steps members must follow.</p></div><Wallet size={23} /></div><label className="admin-country-field">Deposit country<select value={country} disabled={saving} onChange={event => { setCountry(event.target.value as Country); setNotice('') }}>{countries.map(item => <option key={item}>{item}</option>)}</select></label><form onSubmit={save}>
      {config.methods.map(method => <section className="admin-method-editor" key={method.id}><div><h3>{method.name}</h3><label className="check-label"><input type="checkbox" checked={method.enabled} onChange={event => editMethod(method.id, { enabled: event.target.checked })} /><span>Publish {method.name}</span></label></div><div className="admin-method-fields">
        <label>Recipient phone / code / wallet address<input value={method.recipient} onChange={event => editMethod(method.id, { recipient: event.target.value })} maxLength={200} required={method.enabled} /></label>
        <label>Recipient name (if applicable)<input value={method.accountName} onChange={event => editMethod(method.id, { accountName: event.target.value })} maxLength={120} /></label>
        {method.name === 'Crypto wallet' && <><label>Crypto asset<input value={method.asset} onChange={event => editMethod(method.id, { asset: event.target.value })} maxLength={40} required={method.enabled} /></label><label>Deposit network<input value={method.network} onChange={event => editMethod(method.id, { network: event.target.value })} maxLength={80} required={method.enabled} /></label></>}
        <label>Deposit instructions<textarea value={method.instructions} onChange={event => editMethod(method.id, { instructions: event.target.value })} maxLength={4000} required={method.enabled} placeholder="Enter the exact steps, recipient details and reference format." /></label>
      </div></section>)}
      <div className="admin-save-bar"><p>Version {config.version}<span>{config.depositRequestsEnabled ? 'Deposit requests enabled.' : 'Deposit requests disabled on the server.'}</span></p><button className="button primary" disabled={saving || loading}>{saving ? 'Saving…' : 'Save deposit instructions'}</button></div>
    </form></section>}
    {view === 'queue' && !loading && <>
      <section className="admin-proof-queue-summary" aria-label="Deposit queue summary"><article className="pending"><span>Pending review</span><strong>{counts.pending_review}</strong><small>Waiting for first review</small></article><article className="reviewing"><span>Under review</span><strong>{counts.under_review}</strong><small>Verification in progress</small></article><article className="approved"><span>Credited</span><strong>{counts.verified}</strong><small>Main balance updated</small></article><article className="rejected"><span>Rejected</span><strong>{counts.rejected}</strong><small>Not approved</small></article></section>
      <section className="panel admin-proof-queue"><div className="admin-proof-queue-header"><div><h2>Deposit review queue</h2><p>Match member receipts to the published recipient details.</p></div><span className="admin-proof-total">{filtered.length} {filtered.length === 1 ? 'request' : 'requests'}</span></div><div className="admin-queue-toolbar"><label className="admin-search"><Search size={17} /><span className="sr-only">Search deposits</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search name, phone, reference or method…" /></label><label><span className="sr-only">Filter by status</span><select aria-label="Filter deposits by status" value={status} onChange={event => setStatus(event.target.value as 'all' | DepositStatus)}>{statusFilters.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label><button className="button secondary small" onClick={() => setTick(value => value + 1)}><RefreshCw size={14} />Refresh</button></div><p className="admin-proof-policy"><ShieldCheck size={15} />Deposits are credited manually. Verify the payment against your own records before approval.</p></section>
      <div className="admin-proof-list">{!filtered.length ? <div className="admin-empty"><Wallet size={30} /><h3>No matching deposits</h3><p>New deposit proofs will appear here when members submit them.</p></div> : filtered.map(row => <DepositReview key={`${row.id}-${row.status}-${row.reviewNote}`} row={row} access={access} openImage={id => setImage({ row, id })} updated={() => { setTick(value => value + 1); onChanged() }} />)}</div>
    </>}
    {image && <DepositImage access={access} row={image.row} fileId={image.id} close={() => setImage(null)} />}
  </div>
}

function DepositReview({ row, access, openImage, updated }: { row: DepositRequest; access: DepositAccess; openImage: (id: string) => void; updated: () => void }) {
  const [note, setNote] = useState(row.reviewNote)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [checked, setChecked] = useState(false)
  const reviewable = ['pending_review', 'under_review'].includes(row.status)
  async function decide(status: DepositStatus) {
    if (status !== 'under_review' && note.trim().length < 3) { setError('Enter a review note before approving or rejecting a deposit.'); return }
    if (status === 'verified' && !checked) return
    setBusy(true); setError('')
    try {
      await reviewDeposit(access, row.id, status, note, row.reviewVersion || 1)
      setConfirming(false); setChecked(false)
      window.dispatchEvent(new CustomEvent('lipahub-balance-changed', { detail: { userId: row.userId, country: row.country } }))
      const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('lipahub-balances') : null
      channel?.postMessage({ userId: row.userId, country: row.country }); channel?.close()
      updated()
    } catch (err) { setError(err instanceof Error ? err.message : 'Review failed. Refresh before retrying.') }
    finally { setBusy(false) }
  }
  return <article className="panel admin-proof-card">
    <div className="admin-proof-heading"><div className="admin-proof-title"><span className="admin-proof-country"><CountryFlag country={row.country} />{row.country}</span><h3>{walletMoney(row.amountMinor, row.currency)} deposit</h3><span className="admin-proof-submitted">Submitted {new Date(row.submittedAt).toLocaleString('en-GB', { timeZone: 'Africa/Johannesburg' })}</span></div><span className={`admin-proof-status status-${row.status}`}>{depositStatusLabel(row.status)}</span></div>
    <dl className="admin-proof-details">
      <div className="admin-proof-field"><dt>Member</dt><dd>{row.fullName}</dd></div>
      <div className="admin-proof-field"><dt>Phone number</dt><dd>{row.phone}</dd></div>
      <div className="admin-proof-field"><dt>Deposit method</dt><dd>{row.paymentMethod.name} · instruction v{row.instructionVersion}</dd></div>
      <div className="admin-proof-field"><dt>Recipient at submission</dt><dd>{row.paymentMethod.recipient || 'Not provided'}</dd></div>
      <div className="admin-proof-field"><dt>Transaction reference</dt><dd>{row.transactionReference || 'Not provided'}</dd></div>
      <div className="admin-proof-field"><dt>Credited amount</dt><dd>{row.status === 'verified' ? walletMoney(row.creditedMinor || row.amountMinor, row.currency) : 'Not credited'}</dd></div>
    </dl>
    <div className="admin-proof-evidence"><div><h4>Deposit evidence</h4><span>{row.files.length} {row.files.length === 1 ? 'file' : 'files'}</span></div><div className="admin-proof-files">{row.files.map((file, index) => <button className="button secondary" key={file.id} onClick={() => openImage(file.id)}><Image size={14} />View receipt {index + 1}<ArrowRight size={13} /></button>)}</div></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {row.status === 'verified' && <p className="payment-review-note">Approved. {walletMoney(row.creditedMinor || row.amountMinor, row.currency)} was credited to the main balance once.</p>}
    <div className="admin-proof-review"><div className="admin-proof-review-heading"><div><h4>Review decision</h4><p>Add a note before approving or rejecting this deposit.</p></div>{!reviewable && <span className="admin-proof-locked"><ShieldCheck size={14} />Finalized</span>}</div><label>Review note<textarea value={note} onChange={event => setNote(event.target.value)} maxLength={1000} disabled={busy || !reviewable} placeholder="Record what you verified or why this deposit was rejected." /></label>
      {reviewable && !confirming && <div><button className="button primary" disabled={busy} onClick={() => { setConfirming(true); setChecked(false); setError('') }}>Approve deposit</button><button className="button secondary" disabled={busy} onClick={() => void decide('under_review')}>Mark under review</button><button className="button secondary admin-danger-text" disabled={busy} onClick={() => void decide('rejected')}>Reject deposit</button></div>}
    </div>
    {confirming && reviewable && <section className="approval-confirmation"><h4>Confirm deposit approval</h4><p>This credits <strong>{walletMoney(row.amountMinor, row.currency)}</strong> to {row.fullName}'s main balance once. Confirm the receipt matches your records.</p><label className="check-label"><input type="checkbox" checked={checked} disabled={busy} onChange={event => setChecked(event.target.checked)} /><span>I checked the receipt and matched it to the payment records.</span></label><div><button className="button primary" disabled={busy || !checked} onClick={() => void decide('verified')}>{busy ? 'Crediting…' : 'Confirm approval'}</button><button className="button secondary" disabled={busy} onClick={() => setConfirming(false)}>Cancel</button></div></section>}
  </article>
}

function DepositImage({ access, row, fileId, close }: { access: DepositAccess; row: DepositRequest; fileId: string; close: () => void }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true; let resource = ''
    depositImageUrl(access, row, fileId).then(value => { resource = value; if (active) setUrl(value); else if (value.startsWith('blob:')) URL.revokeObjectURL(value) }).catch(err => { if (active) setError(err.message) })
    return () => { active = false; if (resource.startsWith('blob:')) URL.revokeObjectURL(resource) }
  }, [access, row, fileId])
  return <Modal title="Deposit receipt" close={close}>{error ? <p className="form-error" role="alert">{error}</p> : url ? <img className="proof-image-preview" src={url} alt="Submitted deposit receipt" /> : <p role="status">Loading receipt…</p>}</Modal>
}
