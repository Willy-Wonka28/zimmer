/**
 * Hosted MCP server front door. Exposes the SAME tool definitions as the
 * website chat API (imported from mcp/tools.ts) and delegates to the one
 * shared pipeline. Calling agents bring their own LLM key on their host; Zimmer
 * only authenticates the Zimmer account tied to the connection and applies the
 * same quota logic.
 */
import { zimmerToolDefinitions } from './tools.ts'

/**
 * Protocol-agnostic MCP handler. A transport adapter (SSE/stdio) calls these.
 * @param {ReturnType<import('../pipeline/pipeline.ts').createPipeline>} pipeline
 */
export function createMcpServer(pipeline: any) {
  return {
    /** MCP `tools/list` — exactly the canonical definitions. */
    listTools() {
      return { tools: zimmerToolDefinitions() }
    },

    /** MCP `tools/call`. */
    async callTool(name: string, args: any, auth: any = {}) {
      if (name === 'decline_request') {
        return {
          content: [{ type: 'text', text: args?.suggestion || args?.reason || 'No chart available.' }],
          isError: false,
        }
      }
      if (name !== 'generate_chart') {
        return { content: [{ type: 'text', text: `Unknown tool: ${name}` }], isError: true }
      }

      const result = await pipeline.run({
        prompt: args?.prompt ?? `generate ${args?.chart_type}`,
        wallet: auth.wallet,
        chartType: args?.chart_type,
        params: args?.params,
        title: args?.title,
        hasUserKey: Boolean(auth.hasUserKey),
        paymentVerified: Boolean(auth.paymentVerified),
        surface: 'mcp',
      })

      if (!result.ok) {
        return {
          content: [{ type: 'text', text: JSON.stringify(result) }],
          isError: result.kind === 'invalid',
        }
      }
      if (result.kind === 'decline') {
        return { content: [{ type: 'text', text: result.text }], isError: false }
      }
      // Only the finished artifact reference goes back to MCP callers.
      return {
        content: [{ type: 'text', text: JSON.stringify(result.artifact) }],
        isError: false,
      }
    },
  }
}
