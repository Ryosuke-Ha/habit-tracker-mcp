import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { registerTodoTools } from "./tools/todos.js"
import { registerReviewTools } from "./tools/reviews.js"
import { registerCoachingTools } from "./tools/coaching.js"

/**
 * ツールを登録済みの McpServer を新しく作る。
 * サーバーレスでは状態を持ち越せないため、リクエストごとに呼び出して使い捨てる。
 */
export const createMcpServer = (): McpServer => {
  const server = new McpServer({
    name: "habit-tracker",
    version: "1.0.0",
  })

  registerTodoTools(server)
  registerReviewTools(server)
  registerCoachingTools(server)

  return server
}
