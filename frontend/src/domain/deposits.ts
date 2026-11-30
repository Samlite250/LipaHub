import type { WalletCurrency } from './balances'
import { countries, type Country } from './countries'
import type { PaymentAccess, PaymentMethod, ProofAttachment } from './payments'

export type DepositInstructions = { country: Country; version: number; methods: PaymentMethod[]; updatedAt: string | null; depositRequestsEnabled: boolean }
export type DepositStatus = 'pending_review' | 'under_review' | 'rejected' | 'verified'
export type DepositRequest = {
  id: string; userId: string; country: Country; currency: WalletCurrency; amountMinor: number; status: DepositStatus
  fullName: string; phone: string; transactionReference: string; instructionVersion: number
  paymentMethod: PaymentMethod; files: ProofAttachment[]; submittedAt: string
  reviewNote: string; reviewVersion?: number; reviewedAt?: string | null; creditedMinor?: number
}
export type DepositAccess = PaymentAccess
export type SubmitDeposit = { country: Country; amount: string; fullName: string; phone: string; transactionReference: string; instructionVersion: number; methodId: string; files: File[] }

export function defaultDepositInstructions(country: Country): DepositInstructions {
  const names = country === 'Burundi' ? ['Lumicash', 'Code']
    : country === 'Rwanda' ? ['MTN', 'Airtel']
    : country === 'Uganda' ? ['MTN Uganda', 'Airtel']
    : country === 'Kenya' ? ['Mpesa', 'Airtel']
    : country === 'South Africa' ? ['Bank transfer', 'Wallet transfer']
    : country === 'International' ? ['Bank transfer', 'Crypto wallet']
    : ['Bank transfer', 'Wallet transfer']
  const slug = country.toLowerCase().replaceAll(' ', '-').replace(/[^a-z0-9-]/g, '')
  return { country, version: 0, updatedAt: null, depositRequestsEnabled: false, methods: names.map((name, index) => ({ id: `deposit-${slug}-${index + 1}`, name, recipient: '', accountName: '', asset: '', network: name === 'Crypto wallet' ? 'TRC' : '', instructions: '', enabled: false })) }
}

export function validateDepositInstructions(value: DepositInstructions): string | null {
  if (!countries.includes(value.country) || !Number.isInteger(value.version) || value.version < 0 || !Array.isArray(value.methods) || value.methods.length < 1 || value.methods.length > 5) return 'Invalid deposit configuration.'
  const ids = new Set<string>()
  for (const method of value.methods) {
    if (!method.id || method.id.length > 80 || ids.has(method.id) || !method.name.trim() || method.name.length > 80) return 'Deposit methods need unique IDs and names.'
    ids.add(method.id)
    if ([method.recipient, method.accountName, method.asset, method.network, method.instructions].some(item => typeof item !== 'string') || method.recipient.length > 200 || method.accountName.length > 120 || method.asset.length > 40 || method.network.length > 80 || method.instructions.length > 4000) return 'Deposit instructions exceed the allowed length.'
    if (method.enabled && method.instructions.trim().length < 10) return `Enter clear instructions before publishing ${method.name}.`
    if (method.enabled && !method.recipient.trim()) return `Enter the recipient details for ${method.name}.`
    if (method.enabled && method.name === 'Crypto wallet' && (!method.asset.trim() || !method.network.trim())) return 'Specify the crypto asset and network before publishing Crypto wallet.'
  }
  return null
}

export function depositStatusLabel(status: DepositStatus) {
  return ({ pending_review: 'Pending review', under_review: 'Under review', rejected: 'Rejected', verified: 'Credited' } as Record<DepositStatus, string>)[status]
}
