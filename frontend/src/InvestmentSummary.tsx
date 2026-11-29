import { Link } from 'react-router-dom'
import { ArrowRight, CircleDollarSign, Layers3 } from 'lucide-react'
import type { Country } from './domain/countries'
import { investmentCurrency, investmentPlanCount } from './domain/investments'
import { walletMoney } from './domain/balances'
import { useInvestmentSettings, useInvestments } from './useInvestments'

export function InvestmentSummary({ country }: { country: Country | null }) {
  const investments = useInvestments()
  const settings = useInvestmentSettings()
  const positions = investments.positions.filter(position => position.country === country)
  const active = positions.filter(position => position.status === 'active')
  const plans = investmentPlanCount(country)
  const currency = investmentCurrency(country)
  const principal = active.reduce((sum, position) => sum + position.principal_minor, 0)
  const value = (content: string) => investments.loading ? '…' : investments.error ? '—' : content
  return <section className="investment-overview" aria-labelledby="investment-overview-title">
    <div className="investment-overview-heading">
      <div><span className="eyebrow">INVESTMENTS</span><h2 id="investment-overview-title">Investment overview</h2><p>Open to members in every country. Each plan runs for {settings.termDays} days and earns {settings.dailyRate}% every 24 hours.</p></div>
      <Link className="button secondary small" to="/dashboard/investments">View all plans <ArrowRight size={14} /></Link>
    </div>
    <div className="investment-overview-grid">
      <Link className="investment-overview-card investment-card-active" to="/dashboard/investments">
        <span className="investment-card-top"><Layers3 size={18} />Active investments</span>
        <strong className="investment-card-value">{value(String(active.length))}<span className="investment-card-unit"> / {plans}</span></strong>
        <span className="investment-card-note">Daily income is calculated every 24 hours</span>
        <span className="investment-card-foot">View positions <ArrowRight size={13} /></span>
      </Link>
      <Link className="investment-overview-card investment-card-capital" to="/dashboard/investments">
        <span className="investment-card-top"><CircleDollarSign size={18} />Invested capital</span>
        <strong className="investment-card-value">{value(walletMoney(principal, currency))}</strong>
        <span className="investment-card-note">Principal in active plans only</span>
        <span className="investment-card-foot">View holdings <ArrowRight size={13} /></span>
      </Link>
    </div>
    {investments.error && <p className="investment-overview-error" role="alert">{investments.error}</p>}
  </section>
}
