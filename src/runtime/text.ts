export type TextBlock = { type: 'paragraph', text: string } | { type: 'list', items: string[] }

/**
 * Splits a plain text body into paragraphs and lists. Nothing is interpreted
 * beyond blank lines and `- `: markup in the text stays text.
 */
export function parseText(body: string | null | undefined): TextBlock[] {
  const blocks: TextBlock[] = []
  let open = false
  for (const line of (body ?? '').split(/\r?\n/)) {
    const text = line.trim()
    const last = blocks[blocks.length - 1]
    if (!text) {
      open = false
    }
    else if (/^- +\S/.test(text)) {
      const item = text.replace(/^- +/, '')
      if (open && last?.type === 'list') last.items.push(item)
      else blocks.push({ type: 'list', items: [item] })
      open = true
    }
    else if (open && last?.type === 'list') {
      last.items[last.items.length - 1] += ` ${text}` // a wrapped list item
    }
    else if (open && last?.type === 'paragraph') {
      last.text += `\n${text}`
    }
    else {
      blocks.push({ type: 'paragraph', text })
      open = true
    }
  }
  return blocks
}
