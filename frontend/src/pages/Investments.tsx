import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Bitcoin, Blocks, CalendarDays, CircleDollarSign, Coins, Gem, Gift, Network, Radar, RefreshCw, TrendingUp } from 'lucide-react'
import { useApp } from '../state'
import { normalizeCountry } from '../domain/countries'
import { walletMoney } from '../domain/balances'
import { investmentCurrency, investmentValues } from '../domain/investments'
import { useMemberBalance } from '../useMemberBalance'
import { useInvestmentSettings } from '../useInvestments'

const cryptoPlans = [
  { name: 'Bitcoin', symbol: 'BTC', icon: Bitcoin },
  { name: 'Ethereum', symbol: 'ETH', icon: Gem },
  { name: 'Tether', symbol: 'USDT', icon: Coins },
  { name: 'Solana', symbol: 'SOL', icon: Blocks },
  { name: 'Cardano', symbol: 'ADA', icon: Radar },
  { name: 'Ripple', symbol: 'XRP', icon: Network },
]

export function InvestmentsPage() {
  const { demo, session } = useApp()
  const account = useMemberBalance()
  const { dailyRate, termDays } = useInvestmentSettings()
  const country = normalizeCountry(demo?.country || session?.user.user_metadata.country)
  const plans = useMemo(() => investmentValues(country), [country])
  const code = investmentCurrency(country)
  const money = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: code, maximumFractionDigits: 0 }).format(value)
  return <section className="investment-page">
    <div className="investment-hero"><span className="investment-hero-icon"><TrendingUp size={26} /></span><div><span className="eyebrow">INVESTMENT WORKSPACE</span><h2>{termDays}-day investment plans</h2><p>Plans earn {dailyRate}% of the principal per completed 24-hour period for {termDays} days. Approved payment activates the investment cycle. Members in every country can invest.</p></div><span className="investment-hero-badge">Every country</span></div>
    <div className="investment-summary">
      <article className="investment-metric metric-rate"><span className="investment-metric-icon"><TrendingUp size={18} /></span><div className="investment-metric-body"><dl><dt>Daily rate</dt><dd>{dailyRate}%</dd></dl><small>Calculated every 24 hours</small></div></article>
      <article className="investment-metric metric-term"><span className="investment-metric-icon"><CalendarDays size={18} /></span><div className="investment-metric-body"><dl><dt>Plan term</dt><dd>{termDays} days</dd></dl><small>Reinvest after maturity</small></div></article>
      <article className="investment-metric metric-bonus"><span className="investment-metric-icon"><Gift size={18} /></span><div className="investment-metric-body"><dl><dt>Welcome bonus</dt><dd>{account.wallet ? walletMoney(account.wallet.bonusMinor, account.wallet.currency) : '—'}</dd></dl><small>Available for eligible plans</small></div></article>
    </div>
    <div className="investment-heading"><div><h3>Choose a plan</h3><p>{country || 'International'} · payment instructions are shown after you choose a plan.</p></div><Link className="button secondary small" to="/dashboard/transactions"><RefreshCw size={14} />View activity</Link></div>
    <div className="investment-grid">{plans.map((value, index) => {
      const crypto = cryptoPlans[index % cryptoPlans.length]
      return <article className={`investment-plan-card plan-accent-${index % 3}`} key={value}>
        <div className="investment-plan-head"><div className="investment-plan-meta"><span className="plan-number">Plan {String(index + 1).padStart(2, '0')}</span><span className="pill">{termDays} days</span></div><span className="investment-plan-icon"><crypto.icon size={20} /></span><span className="investment-plan-crypto">{crypto.name} · {crypto.symbol}</span><h3>{money(value)}</h3></div>
        <div className="investment-plan-body"><div className="investment-plan-figures"><div><span>Daily income</span><strong>{money(value * dailyRate / 100)}</strong></div><div><span>Total projected income</span><strong>{money(value * dailyRate / 100 * termDays)}</strong></div></div><Link className="button primary" to="/dashboard/deposit">Choose plan <ArrowRight size={15} /></Link></div>
      </article>
    })}</div>
    <div className="investment-reinvest"><CircleDollarSign size={22} /><div><h3>Reinvest income or welcome bonus</h3><p>After an investment matures, its recorded income can be applied to a new plan. Approved welcome-bonus funds can also be used for an eligible investment plan.</p></div></div>
  </section>
}
