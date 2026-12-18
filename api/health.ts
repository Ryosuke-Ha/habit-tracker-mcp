import { handleHealthRequest } from "../src/handler.js"

export default {
  fetch(): Response {
    return handleHealthRequest()
  },
}
