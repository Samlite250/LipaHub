import { balanceCurrency, minorAmount } from '../admin/balances.js'
import { country, InputError, proofLimits, screenshot, text } from '../payments/validation.js'

export { countries } from '../payments/validation.js'
export function depositDefaultMethods(region: string) {
  const names = region === 'Burundi' ? ['Lumicash', 'Code']
    : region === 'Rwanda' ? ['MTN', 'Airtel']
    : region === 'Uganda' ? ['MTN Uganda', 'Airtel']
    : region === 'Kenya' ? ['Mpesa', 'Airtel']
    : region === 'South Africa' ? ['Bank transfer', 'Wallet transfer']
    : region === 'International' ? ['Bank transfer', 'Crypto wallet']
    : ['Bank transfer', 'Wallet transfer']
  const slug = region.toLowerCase().replaceAll(' ', '-').replace(/[^a-z0-9-]/g, '')
  return names.map((name, index) => ({ id: `deposit-${slug}-${index + 1}`, name, recipient: '', accountName: '', asset: '', network: name === 'Crypto wallet' ? 'TRC' : '', instructions: '', enabled: false }))
}

export function depositInstructions(input: Record<string, unknown>, region: string) {
  const expected = depositDefaultMethods(region)
  if (!Number.isInteger(input.version) || Number(input.version) < 0 || !Array.isArray(input.methods) || input.methods.length !== expected.length) throw new InputError('Invalid instruction version or methods.')
  const methods = expected.map(template => {
    const method = (input.methods as Record<string, unknown>[]).find(method => method && method.id === template.id)
    if (!method || method.name !== template.name || typeof method.enabled !== 'boolean') throw new InputError('Invalid deposit method.')
    const next = { ...template, recipient: text(method.recipient, 'recipient', 200), accountName: text(method.accountName, 'recipient name', 120), asset: text(method.asset, 'asset', 40), network: text(method.network, 'network', 80), instructions: text(method.instructions, 'deposit instructions', 4000), enabled: method.enabled }
    if (next.enabled && (next.instructions.length < 10 || !next.recipient)) throw new InputError('Published deposit methods require recipient and payment instructions.')
    if (next.enabled && next.name === 'Crypto wallet' && (!next.asset || !next.network)) throw new InputError('Published crypto deposit methods require the asset and network.')
    return next
  })
  return { version: Number(input.version), methods }
}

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
