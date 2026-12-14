import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Heart, Check, ChevronDown, ChevronRight, CircleDollarSign, LayoutGrid, Lightbulb, LogOut, Moon, Sun, TrendingUp, Wallet, X, Landmark, Users, Eye, EyeOff } from 'lucide-react'
import { IconChip, Languages, Logo, Modal } from '../components'
import { useApp } from '../state'
import { CountryFlag } from '../CountryFlag'
import { AccountMenu } from '../AccountMenu'
import { WalletWelcome } from '../WalletWelcome'
import { DashboardExtras } from '../DashboardExtras'
import { allNavigation, navigationForCountry, navigationChildrenForCountry, type NavigationChild } from '../navigation'
import { hasRobotDashboard, normalizeCountry } from '../domain/countries'
import { RobotDashboard } from './Robots'
import { useMemberBalance } from '../useMemberBalance'
import { walletCurrency, walletMoney } from '../domain/balances'
import { DashboardAnnouncements, MemberContentProvider, useMemberContent } from '../MemberContent'
import { NotificationsBell } from '../Notifications'
import { InvestmentSummary } from '../InvestmentSummary'
import { useInvestmentSettings, useInvestments } from '../useInvestments'
import { investmentCurrency, investmentPlanCount } from '../domain/investments'

export function DashboardLayout() { return <MemberContentProvider><DashboardWorkspace /></MemberContentProvider> }
function SidebarSubmenu({ path, label, icon, children, nested = false, onNavigate }: { path: string; label: string; icon?: ReactNode; children: NavigationChild[]; nested?: boolean; onNavigate: () => void }) {
  const { pathname } = useLocation()
  const matchesPath = (value: string) => pathname === `/dashboard/${value}` || pathname.startsWith(`/dashboard/${value}/`)
  const active = matchesPath(path) || children.some(child => matchesPath(child.path))
  const [open, setOpen] = useState(active)
  const panelId = useId()
  useEffect(() => { if (active) setOpen(true) }, [pathname, active])
  return <div className={`nav-submenu ${nested ? 'nav-level' : ''} ${active ? 'current' : ''}`} data-open={open}>
    <button type="button" className="nav-submenu-toggle" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>{icon}<span>{label}</span>{!nested && <ChevronDown size={14} />}</button>
    <div id={panelId} className="nav-submenu-collapse" inert={!open} aria-hidden={!open}><div className="nav-submenu-links">{children.map(child => child.children ? <SidebarSubmenu key={child.path} path={child.path} label={child.label} children={child.children} nested onNavigate={onNavigate} /> : <NavLink end key={child.path} to={`/dashboard/${child.path}`} onClick={onNavigate}>{child.label}</NavLink>)}</div></div>
  </div>
}
function DashboardWorkspace() {
  const { settings: siteSettings } = useMemberContent()
  const { t, demo, session, dark, setDark, signOut, language, setLanguage } = useApp()
  const [menu, setMenu] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [settings, setSettings] = useState(false)
  const [error, setError] = useState('')
  const location = useLocation()
  const navigate = useNavigate()
  const menuRef = useRef<HTMLButtonElement>(null)
  const sidebarRef = useRef<HTMLElement>(null)
  const name = demo?.name || session?.user.user_metadata.display_name || 'Member'
  const country = normalizeCountry(demo?.country || session?.user.user_metadata.country)
  useEffect(() => {
    if (!menu) return
    const sidebar = sidebarRef.current
    sidebar?.querySelector<HTMLElement>('a')?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMenu(false); menuRef.current?.focus() }
      if (event.key === 'Tab') {
        const items = Array.from(sidebar?.querySelectorAll<HTMLElement>('a,button') || []).filter(item => !item.closest('[inert]') && item.getClientRects().length > 0)
        if (!items?.length) return
        const first = items[0]; const last = items[items.length - 1]
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = previous }
  }, [menu])
  const memberNavigation = navigationForCountry(country)
  const memberNavigationChildren = navigationChildrenForCountry(country)
  const current = [...memberNavigation.flatMap(group => group.items), ...allNavigation].find(item => `/dashboard${item.path ? `/${item.path}` : ''}` === location.pathname)
  const title = current ? 'key' in current && current.key ? t(current.key) : 'label' in current ? current.label : t('home') : t('home')
  async function logout() { try { await signOut(); navigate('/login') } catch { setError('Sign out failed. Please try again.') } }
  const closeMenu = () => { setMenu(false); menuRef.current?.focus() }
  return <div className={`dashboard-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
    <a className="skip-link" href="#main-content">Skip to content</a>
    {menu && <button className="sidebar-overlay" onClick={closeMenu} aria-label="Close navigation" />}
    <aside ref={sidebarRef} id="member-navigation" className={`sidebar ${menu ? 'is-open' : ''}`} aria-label="Member navigation">
      <div className="sidebar-logo"><Logo /><button className="mobile-close icon-button" aria-label="Close menu" onClick={closeMenu}><X size={18} /></button></div>
      <div className="sidebar-scroll"><div className="side-profile"><Link to="/dashboard/profile" className="side-profile-link" onClick={closeMenu}><span className="avatar">{name.charAt(0).toUpperCase()}</span><div><strong>{name}</strong><small><span>✦</span> {t('member')}</small></div></Link><span className="profile-country" title={country || 'Country not selected'} aria-label={`Country: ${country || 'not selected'}`}><CountryFlag country={country} /></span></div>
      <nav>{memberNavigation.map(group => <div className="nav-group" key={group.group}><p className="nav-caption">{t(group.group)}</p>{group.items.filter(item => item.path !== 'robots' || hasRobotDashboard(demo?.country || session?.user.user_metadata.country)).map(item => memberNavigationChildren[item.path] ? <SidebarSubmenu key={item.path} path={item.path} label={'key' in item && item.key ? t(item.key) : item.label || ''} icon={<IconChip icon={item.icon} color={item.color} />} children={memberNavigationChildren[item.path]} onNavigate={closeMenu} /> : <NavLink end to={`/dashboard${item.path ? `/${item.path}` : ''}`} key={item.path} onClick={closeMenu}><IconChip icon={item.icon} color={item.color} /><span>{'key' in item && item.key ? t(item.key) : item.label || ''}</span>{['trading', 'chat'].includes(item.path) && <span className="nav-dot" />}</NavLink>)}</div>)}</nav>
      <button className="logout-button" onClick={logout}><IconChip icon={LogOut} color="red" />{t('logout')}</button>{error && <p className="form-error" role="alert">{error}</p>}<p className="sidebar-bottom">LipaHub</p></div>
    </aside>
    <div className="dashboard-body"><header className="dashboard-header"><button className="menu-button" aria-label="Toggle navigation" aria-controls="member-navigation" aria-expanded={menu || !collapsed} ref={menuRef} onClick={() => { if (window.innerWidth < 992) setMenu(!menu); else setCollapsed(!collapsed) }}><LayoutGrid size={20} /></button><div className="mobile-logo"><Link to="/dashboard" className="dashboard-brand" aria-label="LipaHub dashboard home"><img className="dashboard-brand-icon" src="/brand-mark.svg" alt="" /><span>LIPAHUB</span></Link></div><div className="header-tools"><span className="header-country" title={country || 'Country not selected'} aria-label={`Country: ${country || 'not selected'}`}><CountryFlag country={country} /></span><NotificationsBell /><button className="header-theme" aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => setDark(!dark)}>{dark ? <Sun size={19} /> : <Moon size={19} />}</button><AccountMenu openSettings={() => setSettings(true)} logout={logout} /></div></header>
    <main className="dashboard-main" id="main-content"><div className="page-heading"><div><h1>{location.pathname === '/dashboard' ? t('home') : title}</h1><div className="breadcrumbs"><Link to="/dashboard">{t('dashboard')}</Link><ChevronRight size={12} /><span>{location.pathname === '/dashboard' ? t('home') : title}</span></div></div><select aria-label="Language" value={language} onChange={e => setLanguage(e.target.value as typeof language)}><option value="en">English</option><option value="rw">Kinyarwanda</option><option value="lg">Luganda</option><option value="sw">Kiswahili</option></select></div>
    {location.pathname === '/dashboard' && <DashboardAnnouncements />}<Outlet /></main><footer className="member-footer"><p>Copyright &copy; <strong>{siteSettings.siteName === 'LipaHub' ? 'LIPAHUB' : siteSettings.siteName}</strong>. Designed with <Heart size={14} className="footer-heart" role="img" aria-label="love" /> by <strong className="footer-designer">BESTTECH</strong> All rights reserved</p></footer></div>
    {settings && <Modal title={t('appearance')} close={() => setSettings(false)}><p className="muted">Make LipaHub feel like home.</p><div className="theme-options"><button className={!dark ? 'selected' : ''} onClick={() => setDark(false)}><Sun size={24} />{t('light')}{!dark && <Check size={16} />}</button><button className={dark ? 'selected' : ''} onClick={() => setDark(true)}><Moon size={24} />{t('dark')}{dark && <Check size={16} />}</button></div><h3>{t('language')}</h3><Languages /><button className="button primary" onClick={() => setSettings(false)}>Done</button></Modal>}
  </div>
}

const demoStats = [
  { key: 'balance' as const, value: 6800, color: 'green', icon: Wallet },
  { key: 'withdrawn' as const, value: 65188, color: 'red', icon: Landmark },
  { key: 'affiliate' as const, value: 34000, color: 'blue', icon: Users },
]
export function DashboardHome() {
  const { demo, session } = useApp()
  return hasRobotDashboard(demo?.country || session?.user.user_metadata.country) ? <RobotDashboard /> : <StandardDashboard />
}

function StandardDashboard() {
  const account = useMemberBalance()
  const investments = useInvestments()
  const investmentSettings = useInvestmentSettings()
  const { t, demo, session } = useApp()
  const country = normalizeCountry(demo?.country || session?.user.user_metadata.country)
  const [hidden, setHidden] = useState(false)
  const name = demo?.name || session?.user.user_metadata.display_name || 'Member'

  const currency = account.wallet?.currency || walletCurrency(country || 'International')
  const amount = (value: number) => hidden ? '••••••' : walletMoney((demo ? value : 0) * (['RWF', 'BIF', 'UGX'].includes(currency) ? 1 : 100), currency)
  const balanceAmount = (bonus = false) => hidden ? '••••••' : account.wallet ? walletMoney(bonus ? account.wallet.bonusMinor : account.wallet.availableMinor, account.wallet.currency) : account.error ? 'Unavailable' : 'Loading...'
  const dailyIncome = investments.positions.filter(position => position.country === country && position.status === 'active').reduce((sum, position) => sum + position.daily_income_minor, 0)
  const dailyIncomeLabel = hidden ? '••••••' : investments.loading ? '...' : investments.error ? 'Unavailable' : walletMoney(dailyIncome, investmentCurrency(country))
  return <>
    <section className="wallet-hero"><div className="wallet-top"><span className="hello-badge"><Lightbulb size={15} />{t('hello')}, {name}</span><button className="wallet-visibility" onClick={() => setHidden(!hidden)} aria-label={hidden ? 'Show balances' : 'Hide balances'}>{t('wallet')}{hidden ? <EyeOff size={16} /> : <Eye size={16} />}</button></div><WalletWelcome /><div className="wallet-tiles"><div className="wallet-tile total-tile"><div><span>{t('total')}</span><strong>{amount(78488)}</strong></div><span className="tile-trend"><TrendingUp size={23} /></span></div><Link className="wallet-tile plans-tile" to="/dashboard/investments"><span>Investment plans</span><strong>{investmentPlanCount(country)} plans</strong><small>Earn {investmentSettings.dailyRate}% daily - {investmentSettings.termDays} days</small><span className="plans-tile-action">Explore plans <ArrowRight size={13} /></span></Link></div></section>
    {account.error && <p className="form-error" role="alert">{account.error} <button className="text-link" onClick={account.refresh}>Retry balance</button></p>}
    <div className="stat-grid">{demoStats.map(stat => <section key={stat.key} className={`stat-card ${stat.color}`}><div><h2>{t(stat.key)}</h2><strong data-testid={stat.key === 'balance' ? 'member-balance' : undefined}>{stat.key === 'balance' ? balanceAmount() : amount(stat.value)}</strong><small>{t('allTime')}</small></div><span className="stat-icon"><stat.icon size={24} strokeWidth={1.5} /></span></section>)}<section className="stat-card yellow"><div><h2>Daily investment income</h2><strong data-testid="member-daily-income">{dailyIncomeLabel}</strong><small>From active plans</small></div><span className="stat-icon"><CircleDollarSign size={24} strokeWidth={1.5} /></span></section></div>
    <InvestmentSummary country={country} />
    <DashboardExtras amount={amount} hidden={hidden} />
  </>
}
