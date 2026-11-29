import { useEffect, useMemo, useState } from 'react'
import { useApp } from './state'
import { platformApi } from './lib/platform'
import { INVESTMENT_DAILY_RATE, INVESTMENT_TERM_DAYS } from './domain/investments'

export type InvestmentPosition = { id: string; country: string; currency: string; principal_minor: number; daily_income_minor: number; earned_minor: number; days_completed: number; term_days: number; status: string }
export type InvestmentSettings = { dailyRate: number; termDays: number }
export function useInvestmentSettings() {
  const { demo, session } = useApp()
  const token = session?.access_token
  const [settings, setSettings] = useState<InvestmentSettings>({ dailyRate: INVESTMENT_DAILY_RATE, termDays: INVESTMENT_TERM_DAYS })
  useEffect(() => {
    if (!token || demo) return
    let active = true
    platformApi<InvestmentSettings>(token, '/api/investments/settings').then(value => { if (active) setSettings(value) }).catch(() => { if (active) setSettings({ dailyRate: INVESTMENT_DAILY_RATE, termDays: INVESTMENT_TERM_DAYS }) })
    return () => { active = false }
  }, [demo, token])
  return useMemo(() => settings, [settings])
}
export function useInvestments() {
  const { demo, session } = useApp()
  const token = session?.access_token
  const [positions, setPositions] = useState<InvestmentPosition[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!token || demo) { setPositions([]); setLoading(false); return }
    let active = true; setLoading(true)
    platformApi<InvestmentPosition[]>(token, '/api/investments').then(rows => { if (active) { setPositions(rows); setError('') } }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Investment records are unavailable.') }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [demo, token])
  return useMemo(() => ({ positions, loading, error }), [positions, loading, error])
}
