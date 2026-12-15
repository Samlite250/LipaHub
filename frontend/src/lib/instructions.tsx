import type { ReactNode } from 'react'

const markers = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*)/g
const breaks = /<br\s*\/?>/gi

function withBreaks(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(breaks)
  if (parts.length === 1) return [text]
  const out: ReactNode[] = []
  parts.forEach((part, index) => {
    if (index > 0) out.push(<br key={`${keyPrefix}-br-${index}`} />)
    if (part) out.push(<span key={`${keyPrefix}-t-${index}`}>{part}</span>)
  })
  return out
}

function inline(text: string, keyPrefix: string): ReactNode[] {
  return text.split(markers).filter(Boolean).flatMap((part, index) => {
    const key = `${keyPrefix}-${index}`
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={key}>{withBreaks(part.slice(2, -2), key)}</strong>
    if (part.startsWith('__') && part.endsWith('__') && part.length > 4) return <u key={key}>{withBreaks(part.slice(2, -2), key)}</u>
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={key}>{withBreaks(part.slice(1, -1), key)}</em>
    return withBreaks(part, key)
  })
}

export function renderInstructions(text: string): ReactNode {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let list: string[] = []
  const flushList = (key: string) => {
    if (!list.length) return
    blocks.push(<ul key={key} className="instruction-list">{list.map((item, index) => <li key={index}>{inline(item, `${key}-${index}`)}</li>)}</ul>)
    list = []
  }
  lines.forEach((raw, index) => {
    const line = raw.trim()
    if (!line) { flushList(`list-${index}`); return }
    const bullet = line.match(/^[-*\u2022]\s+(.*)$/)
    if (bullet) { list.push(bullet[1]); return }
    flushList(`list-${index}`)
    blocks.push(<p key={`p-${index}`}>{inline(line, `p-${index}`)}</p>)
  })
  flushList('list-end')
  return blocks.length ? blocks : <p className="muted">No instructions provided yet.</p>
}
