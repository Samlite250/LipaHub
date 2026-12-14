import type { ReactNode } from 'react'

const markers = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*)/g

function inline(text: string, keyPrefix: string): ReactNode[] {
  return text.split(markers).filter(Boolean).map((part, index) => {
    const key = `${keyPrefix}-${index}`
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={key}>{part.slice(2, -2)}</strong>
    if (part.startsWith('__') && part.endsWith('__') && part.length > 4) return <u key={key}>{part.slice(2, -2)}</u>
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={key}>{part.slice(1, -1)}</em>
    return <span key={key}>{part}</span>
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
