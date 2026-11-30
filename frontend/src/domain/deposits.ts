import type { WalletCurrency } from './balances'
import type { Country } from './countries'
import type { PaymentAccess, PaymentInstructions, PaymentMethod, ProofAttachment } from './payments'

export type DepositInstructions = PaymentInstructions & { depositRequestsEnabled: boolean }
export type DepositStatus = 'pending_review' | 'under_review' | 'rejected' | 'verified'
export type DepositRequest = {
  id: string; userId: string; country: Country; currency: WalletCurrency; amountMinor: number; status: DepositStatus
  fullName: string; phone: string; transactionReference: string; instructionVersion: number
  paymentMethod: PaymentMethod; files: ProofAttachment[]; submittedAt: string
  reviewNote: string; reviewVersion?: number; reviewedAt?: string | null; creditedMinor?: number
}
export type DepositAccess = PaymentAccess
export type SubmitDeposit = { country: Country; amount: string; fullName: string; phone: string; transactionReference: string; instructionVersion: number; methodId: string; files: File[] }

export function depositStatusLabel(status: DepositStatus) {
  return ({ pending_review: 'Pending review', under_review: 'Under review', rejected: 'Rejected', verified: 'Credited' } as Record<DepositStatus, string>)[status]
}
