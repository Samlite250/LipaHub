import { walletCurrency, type WalletCurrency } from './balances'
import type { Country } from './countries'

export const INVESTMENT_DAILY_RATE = 8
export const INVESTMENT_TERM_DAYS = 30

export function investmentValues(country: Country | null | undefined): number[] {
  if (country === 'Rwanda') return Array.from({ length: 15 }, (_, index) => (index + 1) * 100000)
  if (country === 'Burundi') return Array.from({ length: 33 }, (_, index) => 60000 + index * 30000)
  if (country === 'Uganda' || country === 'Kenya') return Array.from({ length: 10 }, (_, index) => (index + 1) * 100000)
  return [100, 250, 500, 1000, 1500]
}
export function investmentPlanCount(country: Country | null | undefined): number { return investmentValues(country).length }
export function investmentCurrency(country: Country | null | undefined): WalletCurrency { return walletCurrency(country || 'International') }
