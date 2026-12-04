import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { defaultCall, foldersTool, readTool, run, searchTool, similarTool, type Call } from './tools.ts'

// "Fossick for Claude": 4 read-only tools over the Fossick app's offline index.
// Holds no index and no model: every call goes to the running app
// (bridge-client.ts). Never writes, moves or deletes anything.

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }

export function createServer(call: Call = defaultCall): McpServer {
  const server = new McpServer({ name: 'fossick', version: '1.0.0' })

  server.registerTool(
    'search',
    {
      title: 'Search my files',
      description:
        "Search the person's own documents on this computer with Fossick (offline semantic + keyword search over the folders they indexed: PDFs, Word, slides, spreadsheets, emails, notes). Describe what you're looking for in plain words; it matches meaning, not just exact words. Returns the best-matching passages with each file's path.",
      inputSchema: {
        query: z.string().min(1).max(1000).describe('What to look for, in plain words, e.g. "payment terms agreed with Acme"'),
        limit: z.number().int().min(1).max(20).optional().describe('How many results (default 10, max 20)'),
      },
      annotations: RO,
    },
    ({ query, limit }) => run(() => searchTool(call, query, limit)),
  )

  server.registerTool(
    'read',
    {
      title: 'Read a file',
      description:
        "Read one file's text as Fossick indexed it, in pages of up to 20,000 characters. Use a path exactly as search, similar or folders returned it. Only files in Fossick's index can be read.",
      inputSchema: {
        path: z.string().min(1).max(4096).describe('Full file path from a search or similar result'),
        offset: z.number().int().min(0).optional().describe('Character offset to start from (from the previous page’s "More text follows" note)'),
      },
      annotations: RO,
    },
    ({ path, offset }) => run(() => readTool(call, path, offset)),
  )

  server.registerTool(
    'similar',
    {
      title: 'Find similar files',
      description: "Find the person's indexed files most like a given indexed file (by meaning), e.g. other quotes like this quote.",
      inputSchema: {
        path: z.string().min(1).max(4096).describe('Full path of an indexed file, from search or folders'),
        limit: z.number().int().min(1).max(20).optional().describe('How many files (default 8, max 20)'),
      },
      annotations: RO,
    },
    ({ path, limit }) => run(() => similarTool(call, path, limit)),
  )

  server.registerTool(
    'folders',
    {
      title: 'List searchable folders',
      description: 'List the folders Fossick has indexed, i.e. what search, read and similar can see.',
      inputSchema: {},
      annotations: RO,
    },
    () => run(() => foldersTool(call)),
  )

  return server
}

// Bundled entry (dist/server.cjs): `require.main === module` is how a CJS bundle knows it was run, not imported.
declare const require: { main: unknown } | undefined
declare const module: unknown
if (typeof require !== 'undefined' && require.main === module) {
  void createServer().connect(new StdioServerTransport())
}
