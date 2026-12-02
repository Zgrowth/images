import type { LocationQuery, LocationQueryRaw, RouteLocationRaw } from 'vue-router'

const returnPaths = ['/upload', '/management', '/settings']

export function connectionReturnTo(value: unknown): string {
  if (value === '/config')
    return '/upload'
  return typeof value === 'string' && returnPaths.includes(value) ? value : '/upload'
}

export function connectionLocation(returnTo: unknown = '/upload', focus = false): RouteLocationRaw {
  return { path: '/', query: { jump: '0', returnTo: connectionReturnTo(returnTo), ...(focus ? { focus: '1' } : {}) } }
}

export function legacyConfigLocation(query: LocationQuery, saved: { complete: boolean, hasDirectory: boolean }): RouteLocationRaw {
  const returnTo = connectionReturnTo(query.returnTo)
  if (query.focus === '1')
    return connectionLocation(returnTo, true)
  if (saved.complete)
    return { path: '/upload', query: saved.hasDirectory ? {} : { directory: '1' } }
  return { path: '/', query: { jump: '0', returnTo, ...(query.auto === '1' ? { auto: '1' } : {}) } }
}

export function cleanConnectionQuery(query: LocationQuery): LocationQueryRaw {
  return { jump: '0', returnTo: connectionReturnTo(query.returnTo) }
}
