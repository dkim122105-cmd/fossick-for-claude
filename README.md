# Fossick for Claude

A Claude Desktop extension (`.mcpb`) that lets Claude search the documents on your computer through
[Fossick](https://www.getfossick.com), an offline semantic-search desktop app for Mac and Windows.

**Setup guide, example prompts and troubleshooting:** https://www.getfossick.com/claude  
**Download:** https://github.com/dkim122105-cmd/fossick-releases/releases/latest/download/fossick.mcpb

## Tools
All four are read-only (`readOnlyHint: true`, `destructiveHint: false`).

| Tool | What it does |
|------|--------------|
| `search` | Search the indexed folders by meaning and keywords; returns passages with file paths |
| `read` | Read one indexed file's text, a page at a time (from Fossick's index, never the disk) |
| `similar` | Find indexed files most like a given file |
| `folders` | List the folders Fossick has indexed |

## How it works
```
Claude Desktop ──stdio/MCP──> this extension ──HTTP 127.0.0.1 + bearer token──> Fossick app
```
The extension holds no index, no model and no native code. It forwards each tool call to the Fossick app
running on the same computer, which answers with the same access checks as its own search window:

- The app only listens while the user has turned on **Settings → Preferences → "Let Claude search Fossick"** (off by default).
- It binds to `127.0.0.1` on a random port and requires a random bearer token, written to a file in the app's
  data folder that only the user can read. Requests with an `Origin` header or a foreign `Host` are refused.
- Claude only sees folders the user added to Fossick. Email from a connected Gmail account is never shown.
- The extension makes no internet calls. Only the passages Claude asks for are sent to Claude.

Privacy policy: https://www.getfossick.com/privacy (section "If you use Fossick with Claude").

## Build
```
npm ci
npm test
npm run pack    # → fossick.mcpb
```

## Contact
Support and security reports: getfossick@gmail.com
