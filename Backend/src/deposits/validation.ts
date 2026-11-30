import { balanceCurrency, minorAmount } from '../admin/balances.js'
import { country, InputError, proofLimits, screenshot, text } from '../payments/validation.js'

export { countries, defaultMethods } from '../payments/validation.js'

export function depositRequestInput(input: Record<string, unknown>) {
  const region = country(input.country)
  const currency = balanceCurrency(region)
  const amountMinor = minorAmount(input.amount, currency)
  if (amountMinor < 1) throw new InputError('Enter a deposit amount greater than zero.')
  const fullName = text(input.fullName, 'full name', 120, 2)
  const phone = text(input.phone, 'phone', 16, 8)
  if (!/^\+[1-9]\d{6,14}$/.test(phone)) throw new InputError('Phone number must include its country code.')
  if (!Number.isInteger(input.instructionVersion) || Number(input.instructionVersion) < 1) throw new InputError('Invalid instruction version.')
  const methodId = text(input.methodId, 'deposit method', 80, 1)
  const transactionReference = text(input.transactionReference || '', 'transaction reference', 100)
  if (!Array.isArray(input.files) || input.files.length < 1 || input.files.length > proofLimits.maxFiles) throw new InputError('Attach 1–3 deposit screenshots.')
  const files: ReturnType<typeof screenshot>[] = input.files.map(screenshot)
  if (files.reduce((total, file) => total + file.bytes.length, 0) > proofLimits.maxTotalBytes) throw new InputError('Screenshots must total 3 MB or less.')
  return { country: region, currency, amountMinor, fullName, phone, instructionVersion: Number(input.instructionVersion), methodId, transactionReference, files }
}

export function depositReviewInput(input: Record<string, unknown>) {
  if (!['under_review', 'rejected', 'verified'].includes(String(input.status))) throw new InputError('Choose approve, reject or under review.')
  const note = text(input.note || '', 'review note', 1000, input.status === 'under_review' ? 0 : 3)
  if (!Number.isInteger(input.version) || Number(input.version) < 1) throw new InputError('Reload this deposit before reviewing it.')
  return { status: String(input.status), note, version: Number(input.version) }
}
