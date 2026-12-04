import { callFossick, FossickError } from './bridge-client.ts'

// The 4 read-only tools, as plain functions returning the text Claude reads.
// server.ts registers them; tests call them with a fake `call`.

export type Call = (action: string, body?: object) => Promise<unknown>

interface SearchHit {
  path: string
  text: string
  matchType: 'content' | 'name'
  modifiedMs?: number
}
interface SearchReply {
  results: SearchHit[]
  coverage?: { content: number; nameOnly: number; empty: number }
}
interface FilePage {
  path: string
  text: string
  offset: number
  nextOffset: number | null
  totalChars: number
  nameOnly: boolean
}
interface Similar {
  path: string
  similarity?: number
}

export const READ_PAGE = 20_000
const SNIPPET = 700

const day = (ms?: number): string => (ms ? ` · modified ${new Date(ms).toISOString().slice(0, 10)}` : '')
const squash = (t: string): string => {
  const s = t.replace(/\s+/g, ' ').trim()
  return s.length > SNIPPET ? `${s.slice(0, SNIPPET)}…` : s
}

export async function searchTool(call: Call, query: string, limit?: number): Promise<string> {
  const r = (await call('search', { query, limit: limit ?? 10 })) as SearchReply
  if (!r.results.length) return `No matches in Fossick's index for "${query}". Try other words, or call folders to see what Fossick can search.`
  const lines = r.results.map((h, i) => {
    const body = h.matchType === 'name' ? '(matched by file name only: this file is online-only, so its contents are not indexed)' : squash(h.text)
    return `${i + 1}. ${h.path}${day(h.modifiedMs)}\n   ${body}`
  })
  return `${r.results.length} result${r.results.length === 1 ? '' : 's'} for "${query}" (best first; each is one passage from the file):\n\n${lines.join('\n\n')}\n\nCall read with a path for more of that file.`
}

export async function readTool(call: Call, path: string, offset?: number): Promise<string> {
  const p = (await call('read', { path, offset: offset ?? 0, maxChars: READ_PAGE })) as FilePage | null
  if (!p) return `Fossick has no indexed text for "${path}". Use a path exactly as search, similar or folders returned it.`
  if (p.nameOnly) return `${path} is online-only (in a cloud folder and not downloaded), so Fossick indexed only its name, not its text.`
  if (p.totalChars === 0) return `Fossick indexed ${path} but found no text in it (for example a scan with no readable text).`
  if (!p.text) return `${path} has ${p.totalChars} characters of text; offset ${offset} is past the end.`
  const end = p.offset + p.text.length
  const head = `${path} — characters ${p.offset + 1}–${end} of ${p.totalChars} (text as Fossick indexed it):\n\n`
  const tail = p.nextOffset !== null ? `\n\n[More text follows. Call read with offset=${p.nextOffset} for the next part.]` : ''
  return head + p.text + tail
}

export async function similarTool(call: Call, path: string, limit?: number): Promise<string> {
  const r = (await call('similar', { path, limit: limit ?? 8 })) as Similar[]
  if (!r.length) return `No similar files found for "${path}". It may not be in Fossick's index; use a path exactly as search or folders returned it.`
  const lines = r.map((h, i) => `${i + 1}. ${h.path}${h.similarity !== undefined ? ` (${Math.round(h.similarity * 100)}% similar)` : ''}`)
  return `Files most like ${path}:\n\n${lines.join('\n')}`
}

export async function foldersTool(call: Call): Promise<string> {
  const r = (await call('folders')) as string[]
  if (!r.length) return "Fossick hasn't indexed any folders yet. Add a folder in the Fossick app's Library first."
  return `Fossick can search ${r.length === 1 ? 'this folder' : 'these folders'} (and everything inside):\n\n${r.map((f) => `- ${f}`).join('\n')}`
}

/** Runs a tool body and shapes the MCP reply; a FossickError becomes an error result Claude can show. */
export async function run(fn: () => Promise<string>): Promise<{ content: { type: 'text'; text: string }[]; isError?: boolean }> {
  try {
    return { content: [{ type: 'text', text: await fn() }] }
  } catch (e) {
    const text = e instanceof FossickError ? e.message : `Fossick extension error: ${(e as Error).message}`
    return { content: [{ type: 'text', text }], isError: true }
  }
}

export const defaultCall: Call = (action, body) => callFossick(action, body)
