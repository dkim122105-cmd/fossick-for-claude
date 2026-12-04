import { describe, it, expect, vi } from 'vitest'
import { foldersTool, readTool, run, searchTool, similarTool, READ_PAGE } from '../src/tools.ts'
import { FossickError, MSG_OFF } from '../src/bridge-client.ts'

describe('tools', () => {
  it('search lists passages with paths and dates, and names name-only hits', async () => {
    const call = vi.fn(async () => ({
      results: [
        { path: '/docs/acme.pdf', text: 'Payment   terms:\n30 days', matchType: 'content', modifiedMs: Date.UTC(2026, 2, 2) },
        { path: '/cloud/x.pdf', text: 'x.pdf', matchType: 'name' },
      ],
    }))
    const out = await searchTool(call, 'payment terms')
    expect(call).toHaveBeenCalledWith('search', { query: 'payment terms', limit: 10 })
    expect(out).toContain('1. /docs/acme.pdf · modified 2026-03-02\n   Payment terms: 30 days')
    expect(out).toContain('2. /cloud/x.pdf\n   (matched by file name only')
  })

  it('search says so when nothing matches', async () => {
    expect(await searchTool(async () => ({ results: [] }), 'zzz')).toMatch(/^No matches/)
  })

  it('read shows the page and how to get the next one', async () => {
    const call = vi.fn(async () => ({ path: '/a.md', text: 'hello', offset: 0, nextOffset: 5, totalChars: 9, nameOnly: false }))
    const out = await readTool(call, '/a.md')
    expect(call).toHaveBeenCalledWith('read', { path: '/a.md', offset: 0, maxChars: READ_PAGE })
    expect(out).toBe('/a.md — characters 1–5 of 9 (text as Fossick indexed it):\n\nhello\n\n[More text follows. Call read with offset=5 for the next part.]')
  })

  it('read explains unknown, online-only and textless files', async () => {
    expect(await readTool(async () => null, '/nope')).toMatch(/no indexed text/)
    expect(await readTool(async () => ({ path: '/c', text: '', offset: 0, nextOffset: null, totalChars: 0, nameOnly: true }), '/c')).toMatch(/online-only/)
    expect(await readTool(async () => ({ path: '/s', text: '', offset: 0, nextOffset: null, totalChars: 0, nameOnly: false }), '/s')).toMatch(/no text/)
  })

  it('similar and folders list paths', async () => {
    expect(await similarTool(async () => [{ path: '/b.pdf', similarity: 0.783 }], '/a.pdf')).toContain('1. /b.pdf (78% similar)')
    expect(await similarTool(async () => [], '/a.pdf')).toMatch(/^No similar files/)
    expect(await foldersTool(async () => ['/docs', '/work'])).toContain('- /docs\n- /work')
    expect(await foldersTool(async () => [])).toMatch(/hasn't indexed any folders/)
  })

  it('run turns a FossickError into an error result with its message', async () => {
    expect(await run(async () => { throw new FossickError(MSG_OFF) })).toEqual({ content: [{ type: 'text', text: MSG_OFF }], isError: true })
    expect(await run(async () => 'ok')).toEqual({ content: [{ type: 'text', text: 'ok' }] })
  })
})
