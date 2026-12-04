import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { parseManifest, resetManifestCache, useManifest } from './manifest'

const valid = {
  slot: 'sentinel',
  file: 'sentinel.glb',
  source: 'https://quaternius.com/packs/robot.html',
  licence: 'CC0-1.0',
  author: 'Quaternius',
  scale: 1.5,
}

describe('parseManifest', () => {
  it('keeps a valid CC0 entry', () => {
    const { entries, rejected } = parseManifest([valid])
    expect(rejected).toEqual([])
    expect(entries.get('sentinel')).toEqual(valid)
  })

  it('keeps optional position, rotation and animations', () => {
    const extra = {
      ...valid,
      slot: 'prop:bench',
      position: [0, 1, 2],
      rotation: [0, 3, 0],
      animations: { idle: 'Idle', talk: 'Talk' },
    }
    const { entries } = parseManifest([extra])
    expect(entries.get('prop:bench')).toEqual(extra)
  })

  it('accepts highlight and texture slots', () => {
    const { entries, rejected } = parseManifest([
      { ...valid, slot: 'highlight:james-webb-lance', licence: 'CC-BY-4.0' },
      { ...valid, slot: 'texture:floor' },
    ])
    expect(rejected).toEqual([])
    expect([...entries.keys()]).toEqual(['highlight:james-webb-lance', 'texture:floor'])
  })

  it('accepts image slots and rejects an unnamed one', () => {
    const { entries, rejected } = parseManifest([
      { ...valid, slot: 'image:premiere-image-trou-noir' },
      { ...valid, slot: 'image:' },
    ])
    expect([...entries.keys()]).toEqual(['image:premiere-image-trou-noir'])
    expect(rejected).toHaveLength(1)
  })

  it('accepts NASA media-guideline models', () => {
    const { entries } = parseManifest([{ ...valid, slot: 'highlight:curiosity-rover-mars', licence: 'NASA-media' }])
    expect(entries.size).toBe(1)
  })

  it('rejects a non-commercial licence, naming the licence', () => {
    const { entries, rejected } = parseManifest([{ ...valid, licence: 'CC-BY-NC-4.0' }])
    expect(entries.size).toBe(0)
    expect(rejected).toHaveLength(1)
    expect(rejected[0].index).toBe(0)
    expect(rejected[0].reason).toContain('licence')
  })

  it('rejects an unknown slot', () => {
    const { entries, rejected } = parseManifest([{ ...valid, slot: 'prop:spaceship' }])
    expect(entries.size).toBe(0)
    expect(rejected[0].reason).toContain('slot')
  })

  it('rejects an empty highlight id', () => {
    const { rejected } = parseManifest([{ ...valid, slot: 'highlight:' }])
    expect(rejected).toHaveLength(1)
  })

  it('rejects an entry with no author', () => {
    const { author: _author, ...noAuthor } = valid
    const { entries, rejected } = parseManifest([noAuthor])
    expect(entries.size).toBe(0)
    expect(rejected[0].reason).toContain('author')
  })

  it('rejects a bad scale and a malformed position', () => {
    const { entries, rejected } = parseManifest([
      { ...valid, scale: 0 },
      { ...valid, slot: 'prop:rope', position: [1, 2] },
    ])
    expect(entries.size).toBe(0)
    expect(rejected.map((r) => r.index)).toEqual([0, 1])
  })

  it('keeps the first of a duplicate slot and rejects the second', () => {
    const { entries, rejected } = parseManifest([valid, { ...valid, file: 'other.glb' }])
    expect(entries.get('sentinel')?.file).toBe('sentinel.glb')
    expect(rejected).toHaveLength(1)
    expect(rejected[0].index).toBe(1)
    expect(rejected[0].reason).toContain('duplicate')
  })

  it('rejects non-object items without dropping the others', () => {
    const { entries, rejected } = parseManifest([null, 'x', valid])
    expect(entries.size).toBe(1)
    expect(rejected.map((r) => r.index)).toEqual([0, 1])
  })

  it('returns an empty map and one rejection for non-array input', () => {
    for (const input of [{}, 'nope', null, undefined, 3]) {
      const { entries, rejected } = parseManifest(input)
      expect(entries.size).toBe(0)
      expect(rejected).toHaveLength(1)
    }
  })
})

describe('useManifest', () => {
  beforeEach(resetManifestCache)

  it('fetches the manifest once and shares it', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => [valid] }))
    vi.stubGlobal('fetch', fetchMock)
    const first = renderHook(() => useManifest())
    await waitFor(() => expect(first.result.current.get('sentinel')?.author).toBe('Quaternius'))
    const second = renderHook(() => useManifest())
    await waitFor(() => expect(second.result.current.size).toBe(1))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('/models/manifest.json')
  })

  it('gives an empty map when the fetch fails', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('offline')
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useManifest())
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(result.current.size).toBe(0)
  })

  it('gives an empty map on a non-ok response', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => [valid] })))
    const { result } = renderHook(() => useManifest())
    await new Promise((r) => setTimeout(r, 20))
    expect(result.current.size).toBe(0)
  })
})
