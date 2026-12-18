import { createHash, timingSafeEqual } from "node:crypto"
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import { createMcpServer } from "./server.js"

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Accept, Authorization, Mcp-Protocol-Version, Mcp-Session-Id",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
}

// /mcp/<secret>（rewrite 前のパス）と /api/mcp/<secret> の両方を受け付ける
const SECRET_PATH_PATTERN = /^\/(?:api\/)?mcp\/([^/]+)\/?$/

const withCors = (response: Response): Response => {
  const headers = new Headers(response.headers)
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value)
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

const jsonResponse = (status: number, body: unknown, extraHeaders: Record<string, string> = {}): Response =>
  withCors(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json", ...extraHeaders },
    })
  )

const notFound = (): Response => new Response("Not found", { status: 404 })

/**
 * リクエスト URL からパスシークレットを取り出す。
 * Vercel の rewrite（/mcp/:secret → /api/mcp?secret=:secret）後は
 * クエリに、ローカルサーバーではパスに入っているため両方を見る。
 */
export const extractSecret = (url: URL): string | null => {
  const fromQuery = url.searchParams.get("secret")
  if (fromQuery) return fromQuery

  const match = SECRET_PATH_PATTERN.exec(url.pathname)
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return null
  }
}

// 長さや内容でタイミングが変わらないよう、ハッシュ化してから比較する
const secretsMatch = (provided: string, expected: string): boolean => {
  const a = createHash("sha256").update(provided).digest()
  const b = createHash("sha256").update(expected).digest()
  return timingSafeEqual(a, b)
}

/**
 * MCP エンドポイント（Streamable HTTP・ステートレス）。
 * Vercel Function とローカル開発サーバーの両方から使う。
 *
 * - MCP_PATH_SECRET が未設定、またはシークレットが一致しない場合は 404
 * - リクエストごとに McpServer と transport を作り、処理後に破棄する
 */
export const handleMcpRequest = async (
  request: Request,
  expectedSecret: string | undefined = process.env.MCP_PATH_SECRET
): Promise<Response> => {
  if (!expectedSecret) {
    console.error("MCP_PATH_SECRET is not set; rejecting all MCP requests")
    return notFound()
  }

  const provided = extractSecret(new URL(request.url))
  if (!provided || !secretsMatch(provided, expectedSecret)) {
    return notFound()
  }

  if (request.method === "OPTIONS") {
    return withCors(new Response(null, { status: 204 }))
  }

  // ステートレスなので GET（サーバー→クライアントの SSE ストリーム）と
  // DELETE（セッション終了）は提供しない。MCP 仕様上 405 を返してよい。
  if (request.method !== "POST") {
    return jsonResponse(
      405,
      {
        jsonrpc: "2.0",
        error: { code: -32000, message: "Method not allowed" },
        id: null,
      },
      { Allow: "POST, OPTIONS" }
    )
  }

  const server = createMcpServer()
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    // SSE ではなく JSON で返す。応答が揃ってから Response が返るので、直後に破棄できる
    enableJsonResponse: true,
  })

  try {
    await server.connect(transport)
    const response = await transport.handleRequest(request)
    return withCors(response)
  } catch (error) {
    console.error("Error handling MCP request:", error)
    return jsonResponse(500, {
      jsonrpc: "2.0",
      error: { code: -32603, message: "Internal server error" },
      id: null,
    })
  } finally {
    await transport.close()
    await server.close()
  }
}

export const handleHealthRequest = (): Response =>
  new Response(JSON.stringify({ status: "ok", name: "habit-tracker-mcp" }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })
