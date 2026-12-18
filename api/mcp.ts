import { handleMcpRequest } from "../src/handler.js"

// Vercel Function（Web 標準の fetch ハンドラ）。全メソッドを handleMcpRequest に渡す
export default {
  fetch(request: Request): Promise<Response> {
    return handleMcpRequest(request)
  },
}
