/**
 * ローカル開発用サーバー。
 * 本番（Vercel）は api/mcp.ts・api/health.ts が同じハンドラを呼ぶ。
 *
 *   GET  /health          ヘルスチェック
 *   POST /mcp/<secret>    MCP（Streamable HTTP・ステートレス）
 */
import http, { type IncomingMessage, type ServerResponse } from "node:http"
import { handleHealthRequest, handleMcpRequest } from "./handler.js"

const PORT = parseInt(process.env.PORT || "8080", 10)

const toWebRequest = async (req: IncomingMessage): Promise<Request> => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? `localhost:${PORT}`}`)

  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue
    if (Array.isArray(value)) {
      for (const v of value) headers.append(key, v)
    } else {
      headers.set(key, value)
    }
  }

  const method = req.method ?? "GET"
  let body: string | undefined
  if (method !== "GET" && method !== "HEAD") {
    const chunks: Buffer[] = []
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
    }
    body = Buffer.concat(chunks).toString("utf8")
  }

  return new Request(url, { method, headers, body })
}

const sendWebResponse = async (response: Response, res: ServerResponse): Promise<void> => {
  res.writeHead(response.status, Object.fromEntries(response.headers))
  res.end(Buffer.from(await response.arrayBuffer()))
}

const httpServer = http.createServer(async (req, res) => {
  try {
    const request = await toWebRequest(req)
    const { pathname } = new URL(request.url)

    let response: Response
    if (pathname === "/health" && request.method === "GET") {
      response = handleHealthRequest()
    } else if (pathname.startsWith("/mcp/")) {
      response = await handleMcpRequest(request)
    } else {
      response = new Response("Not found", { status: 404 })
    }

    await sendWebResponse(response, res)
  } catch (error) {
    console.error("Unhandled error:", error)
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "application/json" })
    }
    res.end(JSON.stringify({ error: "Internal server error" }))
  }
})

httpServer.listen(PORT, () => {
  if (!process.env.MCP_PATH_SECRET) {
    console.error("警告: MCP_PATH_SECRET が未設定のため /mcp/* はすべて 404 になります")
  }
  console.error(`habit-tracker MCP server (local) running on http://localhost:${PORT}`)
})
