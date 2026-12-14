import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2, Clock3, CreditCard, History, ImagePlus, LockKeyhole, RefreshCw, ShieldCheck, Wallet, X } from 'lucide-react'
import { Panel } from '../components'
import { normalizeCountry } from '../domain/countries'
import { walletCurrency, walletMoney } from '../domain/balances'
import { depositStatusLabel, type DepositInstructions, type DepositRequest, type SubmitDeposit } from '../domain/deposits'
import { validateProofImages } from '../domain/payments'
import { loadDepositInstructions, loadDepositRequests, submitDeposit } from '../lib/deposits'
import { loadInstructions } from '../lib/payments'
import { renderInstructions } from '../lib/instructions'
import { useApp } from '../state'
import { useMemberBalance } from '../useMemberBalance'
import './Payments.css'
import './ReferenceTabs.css'

export function DepositPage() {
  const { demo, session } = useApp()
  const country = normalizeCountry(demo?.country || session?.user.user_metadata.country) || 'International'
  const account = useMemberBalance()
  const access = useMemo(() => demo?.id ? { demoId: demo.id } : session?.access_token ? { accessToken: session.access_token } : null, [demo?.id, session?.access_token])
  const [instructions, setInstructions] = useState<DepositInstructions | null>(null)
  const [requests, setRequests] = useState<DepositRequest[]>([])
  const [methodId, setMethodId] = useState('')
  const [amount, setAmount] = useState('')
  const [fullName, setFullName] = useState(demo?.name || String(session?.user.user_metadata.display_name || ''))
  const [phone, setPhone] = useState(String(session?.user.user_metadata.phone || ''))
  const [reference, setReference] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [urls, setUrls] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [revision, setRevision] = useState(0)
  const [view, setView] = useState<'form' | 'history'>('form')
  const isDemo = !!demo?.id
  useEffect(() => {
    if (!access) { setLoading(false); return }
    let active = true
    setLoading(true); setError('')
    const loadConfig = async () => {
      try { return await loadDepositInstructions(access, country) }
      catch {
        const config = await loadInstructions(access, country)
        return { ...config, depositRequestsEnabled: config.intakeEnabled }
      }
    }
    loadConfig().then(config => {
      if (!active) return
      setInstructions(config)
      setMethodId(previous => config.methods.some(method => method.id === previous && method.enabled) ? previous : config.methods.find(method => method.enabled)?.id || '')
    }).catch(err => { if (active) setError(err instanceof Error ? err.message : 'Deposit instructions are unavailable.') }).finally(() => { if (active) setLoading(false) })
    loadDepositRequests(access).then(rows => { if (active) setRequests(rows) }).catch(() => {})
    return () => { active = false }
  }, [access, country, revision])
  useEffect(() => {
    const next = files.map(file => URL.createObjectURL(file)); setUrls(next)
    return () => next.forEach(url => URL.revokeObjectURL(url))
  }, [files])
  async function selectFiles(next: File[]) {
    setError(''); setBusy(true)
    try { await validateProofImages(next); setFiles(next) }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to read screenshots.'); setFiles([]) }
    finally { setBusy(false) }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!access || !instructions || !methodId) return
    setBusy(true); setError(''); setNotice('')
    const input: SubmitDeposit = { country, amount, fullName, phone, transactionReference: reference, instructionVersion: instructions.version, methodId, files }
    try {
      const row = await submitDeposit(access, input)
      setNotice(`Deposit ${row.id} was submitted for review.`)
      setAmount(''); setReference(''); setFiles([])
      account.refresh(); setRevision(value => value + 1); setView('history')
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to submit this deposit.') }
    finally { setBusy(false) }
  }
  const method = instructions?.methods.find(item => item.id === methodId && item.enabled)
  const intakeEnabled = instructions?.depositRequestsEnabled === true || isDemo
  const published = instructions?.methods.filter(item => item.enabled) || []
  return <Panel title="Deposit" className="reference-page"><div className="reference-body">
    <div className="reference-intro"><span className="eyebrow">YOUR ACCOUNT</span><h2>Deposit</h2><p>Send money using a published method, then upload your receipt for manual review.</p></div>
    <div className="reference-funds"><span><Wallet size={18} />Main balance</span><strong>{account.wallet ? walletMoney(account.wallet.availableMinor, account.wallet.currency) : account.error ? 'Unavailable' : 'Loading…'}</strong><small>Credited deposits appear in your main balance after approval.</small>{account.error && <button className="text-link" onClick={account.refresh}>Retry balance</button>}</div>
    <div className="reference-tabs" aria-label="Deposit navigation"><button className={view === 'form' ? 'selected' : ''} onClick={() => setView('form')}>Make a deposit</button><button className={view === 'history' ? 'selected' : ''} onClick={() => setView('history')}>History{requests.length ? ` (${requests.length})` : ''}</button></div>
    {loading && <p className="reference-empty" role="status">Loading deposit information...</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="form-success" role="status">{notice}</p>}
    {!loading && !instructions && <div className="payment-unconfigured"><LockKeyhole size={24} /><h3>Deposit instructions unavailable</h3><p>The published payment instructions could not be loaded. Refresh or contact support.</p><button className="text-link" disabled={loading} onClick={() => setRevision(value => value + 1)}><RefreshCw size={14} />Refresh instructions</button></div>}
    {view === 'form' && instructions && <>
      <div className="reference-tabs" aria-label="Deposit methods">{published.length ? published.map(item => <button key={item.id} className={methodId === item.id ? 'selected' : ''} aria-pressed={methodId === item.id} disabled={busy} onClick={() => { setMethodId(item.id); setError('') }}><CreditCard size={15} />{item.name}</button>) : <button disabled>No published methods</button>}</div>
      {!intakeEnabled && <div className="reference-notice"><ShieldCheck size={19} /><p>Live deposit requests are disabled on the server. Published instructions are shown for reference only.</p></div>}
      {method ? <section className="reference-detail" aria-live="polite">
        <span className="icon-chip teal"><CreditCard size={20} /></span><h3>{method.name} deposit details</h3>
        {method.recipient && <dl className="reference-summary"><div><dt>Recipient</dt><dd>{method.recipient}</dd></div>{method.accountName && <div><dt>Recipient name</dt><dd>{method.accountName}</dd></div>}{method.asset && <div><dt>Asset</dt><dd>{method.asset}</dd></div>}{method.network && <div><dt>Network</dt><dd>{method.network}</dd></div>}</dl>}
        {method.instructions && <div className="payment-instructions-copy">{renderInstructions(method.instructions)}</div>}
      </section> : <div className="payment-unconfigured"><LockKeyhole size={24} /><h3>Payment instructions not published</h3><p>An administrator must publish a recipient and payment steps for this country before deposits can be submitted.</p><Link className="text-link" to="/dashboard/support">Contact support<ArrowRight size={14} /></Link></div>}
      {method && intakeEnabled && <form className="proof-form deposit-form" onSubmit={submit}>
        <label>Amount ({walletCurrency(country)})<input aria-label="Deposit amount" inputMode={walletCurrency(country) === 'RWF' || walletCurrency(country) === 'BIF' || walletCurrency(country) === 'UGX' ? 'numeric' : 'decimal'} value={amount} onChange={event => setAmount(event.target.value)} placeholder={walletCurrency(country) === 'RWF' ? '10000' : '10.00'} required /></label>
        <div className="proof-contact-fields"><input aria-label="Full name" placeholder="Full name" value={fullName} onChange={event => setFullName(event.target.value)} minLength={2} maxLength={120} autoComplete="name" required /><input aria-label="Phone number" placeholder="Phone with country code" value={phone} onChange={event => setPhone(event.target.value)} type="tel" pattern="[+][1-9][0-9]{6,14}" autoComplete="tel" required /></div>
        <label>Payment reference (optional)<input aria-label="Payment reference" value={reference} onChange={event => setReference(event.target.value)} maxLength={100} placeholder="Transaction reference from your provider" /></label>
        <label className="proof-upload"><ImagePlus size={18} /><span>{files.length ? `${files.length} screenshot${files.length === 1 ? '' : 's'}` : 'Upload payment receipt'}</span><small>PNG or JPEG, 1–3 files, 3 MB total</small><input type="file" accept="image/png,image/jpeg" multiple disabled={busy} onChange={event => void selectFiles(Array.from(event.target.files || []))} /></label>
        {files.length > 0 && <div className="proof-thumbnails">{files.map((file, index) => <div key={`${file.name}-${index}`}><img src={urls[index]} alt={`Selected receipt ${index + 1}`} /><span>{file.name}</span><button type="button" className="icon-button" disabled={busy} aria-label={`Remove receipt ${index + 1}`} onClick={() => setFiles(previous => previous.filter((_, item) => item !== index))}><X size={15} /></button></div>)}</div>}
        <label className="check-label"><input type="checkbox" required disabled={busy} /><span>I confirm the details and receipt match my payment.</span></label>
        <button className="button primary payment-wide" disabled={busy || !files.length}>{busy ? 'Submitting…' : 'Submit deposit proof'}</button>
      </form>}
      <button className="text-link" disabled={loading} onClick={() => setRevision(value => value + 1)}><RefreshCw size={14} />Refresh instructions</button>
    </>}
    {view === 'history' && <section className="reference-detail deposit-history"><div className="admin-section-heading"><div><h3>Deposit history</h3><p>Manual review updates appear here.</p></div><button className="button secondary small" disabled={loading} onClick={() => setRevision(value => value + 1)}><RefreshCw size={14} />Refresh</button></div>{requests.length ? <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Reference</th><th>Method</th><th>Amount</th><th>Status</th><th>Submitted</th></tr></thead><tbody>{requests.map(row => <tr key={row.id}><td><strong>{row.id.slice(0, 8)}</strong><small>{row.transactionReference || 'No reference'}</small></td><td>{row.paymentMethod.name}</td><td>{walletMoney(row.amountMinor, row.currency)}</td><td><span className={`admin-status-badge status-${row.status}`}>{depositStatusLabel(row.status)}</span><small>{row.reviewNote || (row.status === 'verified' ? 'Credited to main balance' : '')}</small></td><td>{new Date(row.submittedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</td></tr>)}</tbody></table></div> : <div className="reference-empty"><History size={30} /><h3>No deposits yet</h3><p>Submitted deposits and review updates will appear here.</p></div>}</section>}
    <div className="reference-inline-links"><Link className="text-link" to="/dashboard/transactions"><History size={15} />Balance history</Link><Link className="text-link" to="/dashboard/support">Need help?</Link></div>
    {notice && <p className="payment-review-note"><CheckCircle2 size={16} />{notice}</p>}
    {!notice && <div className="reference-notice"><Clock3 size={16} /><p>Deposits are reviewed manually. Do not submit a request until the recipient details match the instructions shown here.</p></div>}
  </div></Panel>
}
