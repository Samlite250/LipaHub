import { platformApi } from './platform'
import { countries, type Country } from '../domain/countries'
import { validateProofImages } from '../domain/payments'
import { validateDepositInstructions, type DepositAccess, type DepositInstructions, type DepositRequest, type DepositStatus, type SubmitDeposit } from '../domain/deposits'
import { demoDepositInstructions, demoDepositRequests, reviewDemoDeposit, saveDemoDepositInstructions, submitDemoDeposit } from './demo-deposits'

async function api<T>(access: DepositAccess, path: string, init: RequestInit = {}): Promise<T> {
  if (!('accessToken' in access)) throw new Error('A real signed-in account is required.')
  return platformApi<T>(access.accessToken, `/api/deposits${path}`, init)
}
export function loadDepositInstructions(access: DepositAccess, country: Country) {
  return 'demoId' in access ? demoDepositInstructions(country) : api<DepositInstructions>(access, `/instructions/${encodeURIComponent(country)}`)
}
export function loadAllDepositInstructions(access: DepositAccess) {
  return 'demoId' in access ? Promise.all(countries.map(country => demoDepositInstructions(country))) : api<DepositInstructions[]>(access, '/instructions')
}
export function saveDepositInstructions(access: DepositAccess, value: DepositInstructions) {
  const error = validateDepositInstructions(value)
  if (error) return Promise.reject(new Error(error))
  return 'demoId' in access ? saveDemoDepositInstructions(value) : api<DepositInstructions>(access, `/admin/instructions/${encodeURIComponent(value.country)}`, { method: 'PUT', body: JSON.stringify(value) })
}
export function loadDepositRequests(access: DepositAccess, admin = false): Promise<DepositRequest[]> {
  return 'demoId' in access ? demoDepositRequests(admin ? undefined : access.demoId) : api(access, admin ? '/admin/requests' : '/requests')
}
function base64(file: File): Promise<string> { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(new Error('Unable to read screenshot.')); reader.readAsDataURL(file) }) }
export async function submitDeposit(access: DepositAccess, input: SubmitDeposit): Promise<DepositRequest> {
  if (input.fullName.trim().length < 2 || input.fullName.trim().length > 120 || [...input.fullName].some(char => char.charCodeAt(0) < 32)) throw new Error('Enter your full name (2–120 characters).')
  if (!/^\+[1-9]\d{6,14}$/.test(input.phone.trim())) throw new Error('Enter a phone number including its country code, such as +250788000000.')
  if (input.transactionReference.length > 100) throw new Error('The payment reference is too long.')
  if (typeof input.amount !== 'string' || !input.amount.trim()) throw new Error('Enter a deposit amount.')
  await validateProofImages(input.files)
  if ('demoId' in access) return submitDemoDeposit(access.demoId, input)
  const files = await Promise.all(input.files.map(async file => ({ name: file.name, type: file.type, contentBase64: await base64(file) })))
  return api(access, '/requests', { method: 'POST', body: JSON.stringify({ ...input, files }) })
}
export function reviewDeposit(access: DepositAccess, id: string, status: DepositStatus, note: string, version = 1) {
  return 'demoId' in access ? reviewDemoDeposit(id, status, note, version, access.demoId) : api<void>(access, `/admin/requests/${id}`, { method: 'PATCH', body: JSON.stringify({ status, note, version }) })
}
export async function depositImageUrl(access: DepositAccess, request: DepositRequest, fileId: string): Promise<string> {
  if ('demoId' in access) {
    const file = request.files.find(file => file.id === fileId)
    if (!file?.blob) throw new Error('This image is unavailable.')
    return URL.createObjectURL(file.blob)
  }
  return (await api<{ url: string }>(access, `/requests/${request.id}/files/${fileId}`)).url
}
