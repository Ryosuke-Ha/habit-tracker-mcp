import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { extractSecret, handleHealthRequest, handleMcpRequest } from './handler.js'

const SECRET = 'test-secret-123'
const BASE = 'http://localhost'

const mcpPost = (path: string, body: unknown, extraHeaders: Record<string, string> = {}): Request =>
  new Request(`${BASE}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  })

const initializeBody = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'test-client', version: '0.0.0' },
  },
}

const toolsListBody = { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }

describe('extractSecret', () => {
  it('/mcp/<secret> からシークレットを取り出す', () => {
    assert.equal(extractSecret(new URL(`${BASE}/mcp/abc`)), 'abc')
  })

  it('末尾スラッシュ付きでも取り出す', () => {
    assert.equal(extractSecret(new URL(`${BASE}/mcp/abc/`)), 'abc')
  })

  it('Vercel rewrite 後のクエリ（/api/mcp?secret=）から取り出す', () => {
    assert.equal(extractSecret(new URL(`${BASE}/api/mcp?secret=abc`)), 'abc')
  })

  it('/mcp のみ・余分な階層はシークレットなし', () => {
    assert.equal(extractSecret(new URL(`${BASE}/mcp`)), null)
    assert.equal(extractSecret(new URL(`${BASE}/mcp/abc/def`)), null)
  })
})

describe('handleMcpRequest: パスシークレット', () => {
  it('MCP_PATH_SECRET 未設定なら 404（fail closed）', async () => {
    const res = await handleMcpRequest(mcpPost(`/mcp/${SECRET}`, initializeBody), undefined)
    assert.equal(res.status, 404)
  })

  it('シークレットなしは 404', async () => {
    const res = await handleMcpRequest(mcpPost('/mcp', initializeBody), SECRET)
    assert.equal(res.status, 404)
  })

  it('シークレット不一致は 404', async () => {
    const res = await handleMcpRequest(mcpPost('/mcp/wrong-secret', initializeBody), SECRET)
    assert.equal(res.status, 404)
  })

  it('シークレット不一致なら OPTIONS も 404', async () => {
    const req = new Request(`${BASE}/mcp/wrong`, { method: 'OPTIONS' })
    const res = await handleMcpRequest(req, SECRET)
    assert.equal(res.status, 404)
  })
})

describe('handleMcpRequest: MCP（ステートレス Streamable HTTP）', () => {
  it('initialize に JSON で応答し、セッション ID を発行しない', async () => {
    const res = await handleMcpRequest(mcpPost(`/mcp/${SECRET}`, initializeBody), SECRET)
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type') ?? '', /application\/json/)
    assert.equal(res.headers.get('mcp-session-id'), null)
    assert.equal(res.headers.get('access-control-allow-origin'), '*')

    const json = (await res.json()) as { result: { serverInfo: { name: string } } }
    assert.equal(json.result.serverInfo.name, 'habit-tracker')
  })

  it('initialize なしの単発リクエストで tools/list が返る（11 ツール）', async () => {
    const res = await handleMcpRequest(
      mcpPost(`/mcp/${SECRET}`, toolsListBody, { 'Mcp-Protocol-Version': '2025-06-18' }),
      SECRET
    )
    assert.equal(res.status, 200)

    const json = (await res.json()) as { result: { tools: { name: string }[] } }
    const names = json.result.tools.map((t) => t.name)
    assert.equal(names.length, 11)
    assert.ok(names.includes('get_today_todos'))
  })

  it('rewrite 後の URL（/api/mcp?secret=）でも処理できる', async () => {
    const res = await handleMcpRequest(
      mcpPost(`/api/mcp?secret=${SECRET}`, toolsListBody, { 'Mcp-Protocol-Version': '2025-06-18' }),
      SECRET
    )
    assert.equal(res.status, 200)
  })

  it('GET は 405（ステートレスなので SSE ストリームを提供しない）', async () => {
    const req = new Request(`${BASE}/mcp/${SECRET}`, { method: 'GET' })
    const res = await handleMcpRequest(req, SECRET)
    assert.equal(res.status, 405)
    assert.equal(res.headers.get('allow'), 'POST, OPTIONS')
  })

  it('DELETE は 405', async () => {
    const req = new Request(`${BASE}/mcp/${SECRET}`, { method: 'DELETE' })
    const res = await handleMcpRequest(req, SECRET)
    assert.equal(res.status, 405)
  })

  it('OPTIONS（CORS プリフライト）は 204', async () => {
    const req = new Request(`${BASE}/mcp/${SECRET}`, { method: 'OPTIONS' })
    const res = await handleMcpRequest(req, SECRET)
    assert.equal(res.status, 204)
    assert.equal(res.headers.get('access-control-allow-origin'), '*')
  })
})

describe('handleHealthRequest', () => {
  it('200 と status: ok を返す', async () => {
    const res = handleHealthRequest()
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { status: 'ok', name: 'habit-tracker-mcp' })
  })
})
