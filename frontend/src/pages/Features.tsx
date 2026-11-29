import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Bot, BookOpen, CheckCircle2, Clock3, FileText, FlaskConical, Gamepad2, Megaphone, MessageCircle, Play, RotateCcw, Send, ShieldCheck, Star, TrendingUp, Tv } from 'lucide-react'
import { Logo, Panel } from '../components'
import { allNavigation, navigationChildren, rwandaNavigationChildren } from '../navigation'
import { useApp } from '../state'
import { supabase } from '../lib/supabase'
import { normalizeCountry } from '../domain/countries'

export function FeaturePage({ kind }: { kind: 'trading' | 'chat' }) {
  return kind === 'trading' ? <Trading /> : <Chat />
}
// Deliberately fixed educational scenarios. No market feed, orders, deposits or balance credits.
const scenario = [100, 101.2, 99.8, 98.4, 100.1, 102.6, 101.4, 103, 100.9, 98.8, 99.4, 100.6]
function Trading() {
  const [step, setStep] = useState(0)
  const [strategy, setStrategy] = useState('hold')
  const [history, setHistory] = useState<number[]>([1000])
  const balance = history[history.length - 1]
  const finished = step === scenario.length - 1
  function advance() {
    if (finished) return
    const exposure = strategy === 'hold' ? 1 : .3
    const next = balance * (1 + exposure * (scenario[step + 1] / scenario[step] - 1))
    setHistory([...history, next]); setStep(step + 1)
  }
  function reset() { setStep(0); setHistory([1000]) }
  return <><div className="feature-intro"><span className="feature-large-icon indigo"><Bot size={32} /></span><div><span className="eyebrow">EXPLORE & LEARN</span><h2>Crypto Investment</h2><p>Explore simulated crypto strategies and learn how investment positions grow.</p></div><span className="pill indigo-pill">Simulation only</span></div><div className="notice"><FlaskConical size={20} /><p>This educational sandbox uses a fixed illustrative price scenario and virtual units. It cannot place trades or move real funds. Results do not predict future performance.</p></div><div className="notice"><TrendingUp size={20} /><p>Investments open automatically when an administrator approves a robot payment. The current plan runs for 30 days at 8% daily by default; administrators can change the rate and term.</p><Link className="text-link" to="/dashboard/investments">View investment plans</Link></div><div className="simulation-grid"><Panel title="Your simulation"><div className="simulation-body"><label>Illustrative strategy<select value={strategy} disabled={step > 0} onChange={e => setStrategy(e.target.value)}><option value="hold">Full market exposure</option><option value="cautious">30% market exposure</option></select></label><div className="sim-balance"><small>Virtual portfolio · not withdrawable</small><strong>{balance.toFixed(2)} <span>units</span></strong><span className={balance >= 1000 ? 'positive' : 'negative'}>{balance >= 1000 ? '+' : ''}{((balance / 1000 - 1) * 100).toFixed(2)}% in this scenario</span></div><svg className="simulation-chart" viewBox="0 0 600 180" role="img" aria-label={`Illustrative portfolio over ${step + 1} steps, currently ${balance.toFixed(2)} virtual units`}><line x1="15" x2="585" y1="100" y2="100" stroke="var(--line)" strokeDasharray="5 5" /><polyline points={history.map((value, i) => `${15 + i * 51},${100 - (value - 1000) * 1.8}`).join(' ')} fill="none" stroke="#14b8a6" strokeWidth="3" />{history.map((value, i) => <circle key={i} cx={15 + i * 51} cy={100 - (value - 1000) * 1.8} r="4" fill="#14b8a6" />)}</svg><div className="simulation-controls"><button className="button primary" onClick={advance} disabled={finished}><Play size={15} />{finished ? 'Scenario complete' : 'Simulate next step'}</button><button className="button secondary" onClick={reset}><RotateCcw size={15} />Reset</button><span>Step {step} / {scenario.length - 1}</span></div></div></Panel><Panel title="How to read this"><div className="document-body"><h3>Start with 1,000 virtual units</h3><p>Each step advances the same illustrative market scenario. Full exposure follows the price movement; the cautious strategy keeps 70% unexposed.</p><h3>Observe both directions</h3><p>Prices can rise or fall. Reducing exposure can reduce losses and gains. Reset to compare strategies against the same sequence.</p><h3>Real-world limits</h3><p>This simple model excludes fees, slippage, liquidity and execution delays. Live bot integrations and risk controls are being prepared.</p><span className="pill amber-pill"><ShieldCheck size={13} /> Live trading disabled</span></div></Panel></div></>
}
function Chat() {
  const [messages, setMessages] = useState<string[]>([])
  const [text, setText] = useState('')
  const { demo, session } = useApp()
  const name = demo?.name || session?.user.user_metadata.display_name || 'You'
  function send(e: FormEvent) { e.preventDefault(); if (text.trim()) { setMessages([...messages, text.trim()]); setText('') } }
  return <><div className="feature-intro"><span className="feature-large-icon pink"><MessageCircle size={32} /></span><div><span className="eyebrow">CONNECT & DISCOVER</span><h2>Chat & Earn</h2><p>Good conversations can open up a whole new world.</p></div><span className="pill">Community</span></div><div className="notice"><ShieldCheck size={20} /><p>This community lounge is being prepared. Messages are not delivered to other people and disappear when you leave. Rewards are disabled while eligibility, moderation and anti-abuse checks are finalized.</p></div><div className="simulation-grid"><Panel title="Community lounge" action={<span className="pill neutral-pill">Community room</span>}><div className="chat-messages" aria-live="polite" aria-label="Chat messages"><div className="chat-system"><MessageCircle size={28} /><h3>A space for a new perspective.</h3><p>Try the message composer below. Live participant matching is coming soon.</p></div>{messages.map((message, i) => <div className="chat-message" key={i}><span className="avatar small-avatar">{name.charAt(0)}</span><div><strong>{name} <small>Community</small></strong><p>{message}</p></div></div>)}</div><form className="chat-composer" onSubmit={send}><label className="sr-only" htmlFor="chat-message">Your message</label><input id="chat-message" value={text} onChange={e => setText(e.target.value)} maxLength={500} placeholder="Write a message…" autoComplete="off" required /><button className="button primary" disabled={!text.trim()} aria-label="Send message"><Send size={18} /></button></form></Panel><Panel title="A thoughtful community"><div className="document-body"><h3>Be curious. Be kind.</h3><p>Respect people’s backgrounds and boundaries. Never share passwords, payment details or other sensitive information.</p><h3>Rewards need real checks</h3><p>Sending messages does not create earnings yet. Future rewards will require verified eligibility and anti-abuse controls.</p><h3>What’s next</h3><p>Live rooms, reporting, moderation and reward rules are coming in future updates.</p></div></Panel></div></>
}
export function ProfilePage() {
  const { demo, updateDemo, session } = useApp()
  const [name, setName] = useState(demo?.name || session?.user.user_metadata.display_name || '')
  const country = normalizeCountry(demo?.country || session?.user.user_metadata.country) || 'Rwanda'
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(e: FormEvent) {
    e.preventDefault(); setStatus(''); setError(''); setBusy(true)
    try {
      if (!name.trim()) throw new Error('Please enter a display name.')
      if (demo) updateDemo({ name: name.trim() })
      else if (supabase) { const { error } = await supabase.auth.updateUser({ data: { display_name: name.trim() } }); if (error) throw error }
      setStatus(demo ? 'Profile saved for this browser session.' : 'Profile saved.')
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save.') }
    finally { setBusy(false) }
  }
  return <Panel title="Your profile" className="profile-panel"><form className="profile-form" onSubmit={save}><span className="avatar profile-avatar">{(name || 'M').charAt(0)}</span><p className="muted">A little about you, in your own words.</p><label>Display name<input value={name} onChange={e => setName(e.target.value)} minLength={2} maxLength={40} required autoComplete="nickname" /></label><label>Country<input value={country} readOnly aria-readonly="true" /></label><small>Country is set during registration and cannot be changed here.</small>{!demo && <label>Email<input value={session?.user.email || ''} readOnly /></label>}{error && <p className="form-error" role="alert">{error}</p>}{status && <p className="form-success" role="status">{status}</p>}<button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>{!demo && <Link className="text-link" to="/forgot-password">Request password reset <ArrowRight size={14} /></Link>}</form></Panel>
}

export function SubmenuTabsPage() {
  const { feature = '', child = '' } = useParams()
  const { t } = useApp()
  const children = { ...navigationChildren, ...rwandaNavigationChildren }[feature]
  if (!children) return <PlannedPage />
  const parent = allNavigation.find(item => item.path === feature)
  const parentLabel = parent ? 'key' in parent && parent.key ? t(parent.key) : 'label' in parent ? parent.label || feature : feature : feature
  const selected = children.find(item => item.path === `${feature}/${child}`)
  const label = selected?.label || parentLabel
  return <Panel title={parentLabel} className="reference-page"><div className="reference-tabs" aria-label={`${parentLabel} navigation`}>{children.map(item => <Link key={item.path} className={item.path === `${feature}/${child}` ? 'selected' : ''} to={`/dashboard/${item.path}`}>{item.label}</Link>)}</div><ActivityHub feature={feature} title={label} compact /></Panel>
}

type HubDetails = { eyebrow: string; description: string; icon: typeof Tv; items: { title: string; description: string; duration: string }[] }
const hubDetails: Record<string, HubDetails> = {
  videos: { eyebrow: 'WATCH & LEARN', description: 'Choose a short learning session and keep track of what you have completed.', icon: Tv, items: [{ title: 'Getting started with LipaHub', description: 'A guided tour of your dashboard, account tools and member resources.', duration: '4 min' }, { title: 'Protect your account', description: 'Simple ways to keep your account, password and payment information safe.', duration: '3 min' }, { title: 'Using your member resources', description: 'Find courses, articles and ebooks that have been published for you.', duration: '5 min' }] },
  movies: { eyebrow: 'WATCH LIST', description: 'Save your place in a growing collection of member video content.', icon: Play, items: [{ title: 'Featured member story', description: 'A short story from the LipaHub community.', duration: '12 min' }, { title: 'Digital skills spotlight', description: 'Explore practical skills that can support your goals.', duration: '9 min' }, { title: 'Community picks', description: 'A curated space for upcoming member viewing.', duration: 'New' }] },
  reels: { eyebrow: 'QUICK WATCH', description: 'Browse short, focused tips for your LipaHub journey.', icon: Tv, items: [{ title: 'Dashboard tip', description: 'Find your balance, invitations and account options.', duration: '1 min' }, { title: 'Safety reminder', description: 'Keep verification codes and account access private.', duration: '1 min' }, { title: 'Learning shortcut', description: 'Use the Explore menu to find published resources.', duration: '1 min' }] },
  youtube: { eyebrow: 'VIDEO GUIDES', description: 'A home for video guides and creator content shared with members.', icon: Tv, items: [{ title: 'Channel guide', description: 'Learn how video content is reviewed before it appears here.', duration: '3 min' }, { title: 'Creator checklist', description: 'Plan clear, useful videos for a member audience.', duration: '4 min' }, { title: 'Watch later', description: 'Keep an eye on this space for new published videos.', duration: 'Updated regularly' }] },
  surveys: { eyebrow: 'MEMBER FEEDBACK', description: 'Share useful feedback through the surveys published for your account.', icon: FileText, items: [{ title: 'Getting ready for a survey', description: 'Check the topic, time needed and any eligibility notes before you start.', duration: '2 min' }, { title: 'Good response guide', description: 'Give clear, honest answers based on your own experience.', duration: '3 min' }, { title: 'Survey history', description: 'Completed surveys will appear here after they are published.', duration: 'Your activity' }] },
  games: { eyebrow: 'PLAY SPACE', description: 'Explore games and challenges when they are made available to your account.', icon: Gamepad2, items: [{ title: 'How challenges work', description: 'Read the activity rules before joining a new challenge.', duration: '2 min' }, { title: 'Play responsibly', description: 'Set limits and only use time and money you can afford.', duration: '2 min' }, { title: 'Your activity', description: 'Your completed challenges will be shown here.', duration: 'Your progress' }] },
  ads: { eyebrow: 'PROMOTION CENTER', description: 'Learn how promotional tasks are reviewed and published for members.', icon: Megaphone, items: [{ title: 'Task guidelines', description: 'Understand task instructions before you participate.', duration: '3 min' }, { title: 'Quality checklist', description: 'Use clear, accurate information in every submission.', duration: '2 min' }, { title: 'Published opportunities', description: 'New opportunities will appear in this workspace.', duration: 'Updates' }] },
  social: { eyebrow: 'SOCIAL TASKS', description: 'Prepare for social media activities with clear instructions and safe practices.', icon: Megaphone, items: [{ title: 'Social safety basics', description: 'Protect your privacy and avoid sharing account credentials.', duration: '3 min' }, { title: 'Task instructions', description: 'Read every requirement before taking part.', duration: '2 min' }, { title: 'Your submissions', description: 'Eligible submissions will be listed here.', duration: 'Your activity' }] },
  'claim-bonus': { eyebrow: 'REWARDS CENTER', description: 'Review your activity and see how reward eligibility is checked.', icon: Star, items: [{ title: 'How eligibility works', description: 'Rewards depend on verified activity and the rules shown for each offer.', duration: '3 min' }, { title: 'Account readiness', description: 'Keep your profile and account status up to date.', duration: '2 min' }, { title: 'Reward status', description: 'Approved rewards will appear here.', duration: 'Your account' }] },
  ranks: { eyebrow: 'YOUR PROGRESS', description: 'Understand how member progress and rank activity are displayed.', icon: Star, items: [{ title: 'Rank overview', description: 'Ranks reflect the activity criteria published by LipaHub.', duration: '2 min' }, { title: 'Build steadily', description: 'Focus on completing eligible activities carefully.', duration: '2 min' }, { title: 'Your current rank', description: 'Your verified rank will appear in this space.', duration: 'Your account' }] },
}
function detailsFor(feature: string, title: string): HubDetails {
  return hubDetails[feature] || { eyebrow: 'MEMBER WORKSPACE', description: `Explore guides, updates and activity information for ${title}.`, icon: BookOpen, items: [{ title: `Getting started with ${title}`, description: 'Read the essentials before using this part of your dashboard.', duration: '3 min' }, { title: 'Member guidelines', description: 'Keep your account secure and follow the instructions shown for each activity.', duration: '2 min' }, { title: 'Your activity', description: 'Relevant activity and updates will appear here.', duration: 'Your account' }] }
}
function ActivityHub({ feature, title, compact = false }: { feature: string; title: string; compact?: boolean }) {
  const details = detailsFor(feature, title)
  const [selected, setSelected] = useState<number | null>(null)
  const [completed, setCompleted] = useState<number[]>([])
  const Icon = details.icon
  const current = selected === null ? null : details.items[selected]
  const selectedIndex = selected ?? -1
  return <div className={`activity-hub ${compact ? 'compact' : ''}`}><div className="activity-hub-heading"><span className="feature-large-icon teal"><Icon size={30} /></span><div><span className="eyebrow">{details.eyebrow}</span><h1>{title}</h1><p>{details.description}</p></div><span className="pill">{completed.length}/{details.items.length} explored</span></div><div className="activity-hub-grid">{details.items.map((item, index) => <article className={`activity-card ${selected === index ? 'selected' : ''}`} key={item.title}><span className="activity-number">0{index + 1}</span><div><span className="pill neutral-pill">{item.duration}</span><h2>{item.title}</h2><p>{item.description}</p></div><button className="text-link" onClick={() => setSelected(index)}>{feature === 'videos' || feature === 'movies' || feature === 'reels' || feature === 'youtube' ? 'Open video' : 'Open guide'}<ArrowRight size={14} /></button></article>)}</div>{current && <section className="activity-reader" aria-live="polite"><div><span className="eyebrow">NOW OPEN</span><h2>{current.title}</h2><p>{current.description}</p><div className="activity-reader-note"><ShieldCheck size={17} />Your progress is saved in this browser for this visit. No account balance or reward is changed here.</div></div><div className="activity-reader-actions"><button className="button primary" onClick={() => setCompleted(value => value.includes(selectedIndex) ? value : [...value, selectedIndex])}><CheckCircle2 size={16} />{completed.includes(selectedIndex) ? 'Completed' : 'Mark as completed'}</button><button className="button secondary" onClick={() => setSelected(null)}>Close</button></div></section>}</div>
}
export function PlannedPage({ admin = false }: { admin?: boolean }) {
  const { feature = '' } = useParams()
  const { t } = useApp()
  const item = allNavigation.find(item => item.path === feature)
  const title: string = admin ? 'Admin workspace' : item ? 'key' in item && item.key ? t(item.key) : 'label' in item ? item.label || feature : feature : 'Page not found'
  if (!admin && item) return <ActivityHub feature={feature} title={title} />
  const content = <div className="planned-content"><span className="planned-icon"><Clock3 size={32} strokeWidth={1.4} /></span><span className="eyebrow">{admin ? 'ADMIN' : '404'}</span><h1>{title}</h1><p>{admin ? 'The admin workspace is being prepared. Administrative actions will require server-verified roles, audit logs and secure APIs. No admin access or controls are exposed here.' : 'This page does not exist.'}</p><span className="pill amber-pill">{admin ? 'In development' : 'Unknown route'}</span><Link className="button secondary" to={admin ? '/' : '/dashboard'}><ArrowLeft size={16} />{admin ? 'Back to LipaHub' : 'Back to dashboard'}</Link></div>
  return admin ? <main className="document-page"><Logo />{content}</main> : <section className="panel">{content}</section>
}
