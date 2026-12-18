export interface TourLink {
  key: string
  preview?: string
  counts?: boolean
}

export interface TourParams {
  tourParam: string
  previewParam: string
  countsParam: string
}

/**
 * Only a path of this site is followed. `//host`, `/\host` and everything with
 * a scheme is not, whoever wrote the content.
 */
export function safePath(path: string | null | undefined): string | null {
  const value = (path ?? '').trim()
  // eslint-disable-next-line no-control-regex -- browsers drop tabs and line breaks inside an address
  return /^\/(?![/\\])/.test(value) && !/[\u0000-\u001F]/.test(value) ? value : null
}

const bare = (path: string) => path.split(/[?#]/)[0]!.replace(/\/+$/, '').toLowerCase()

/** The same page, with or without a language prefix (`/de`, `/de-AT`). Query and hash do not count. */
export function samePath(current: string, wanted: string): boolean {
  const here = bare(current)
  const there = bare(wanted)
  return here === there || here.replace(/^\/[a-z]{2}(?:[-_][a-z]{2})?(?=\/|$)/, '') === there
}

/** The tour a link names, or null. */
export function readTourLink(search: string, names: TourParams): TourLink | null {
  const query = new URLSearchParams(search)
  const key = query.get(names.tourParam)?.trim()
  if (!key) return null
  const preview = query.get(names.previewParam)?.trim()
  const counts = query.get(names.countsParam)
  return {
    key,
    ...(preview ? { preview } : {}),
    ...(counts === '1' ? { counts: true } : counts === '0' ? { counts: false } : {}),
  }
}

/** The address without the tour parameters. Everything else stays as it was written. */
export function stripTourLink(address: string, names: TourParams): string {
  const [, path = '', search = '', hash = ''] = /^([^?#]*)(\?[^#]*)?(#.*)?$/s.exec(address) ?? []
  const drop = new Set([names.tourParam, names.previewParam, names.countsParam])
  const kept = search.slice(1).split('&').filter((pair) => {
    const name = pair.split('=')[0]!.replace(/\+/g, ' ')
    try {
      return pair && !drop.has(decodeURIComponent(name))
    }
    catch {
      return true
    }
  })
  return path + (kept.length ? `?${kept.join('&')}` : '') + hash
}
