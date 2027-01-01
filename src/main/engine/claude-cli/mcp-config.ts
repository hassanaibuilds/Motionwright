import type { McpEndpoint } from '../port'

/** The JSON written to `--mcp-config`: one HTTP server with a bearer token valid for this turn. */
export type McpConfigFile = {
  mcpServers: Record<
    string,
    { type: 'http'; url: string; headers: { Authorization: string }; timeout: number }
  >
}

/**
 * How long one app tool may take. Without it the CLI gives up on an HTTP tool after 60 seconds and the answer
 * is lost (https://code.claude.com/docs/en/mcp). Longer than the longest terminal command (spec 067), with
 * room to wait for the one before it.
 */
export const TOOL_TIMEOUT_MS = 15 * 60_000

/** Builds the `--mcp-config` file content from the turn's endpoint (spec 047 AC-4). */
export const buildMcpConfig = (endpoint: McpEndpoint): McpConfigFile => ({
  mcpServers: {
    [endpoint.serverName]: {
      type: 'http',
      url: endpoint.url,
      headers: { Authorization: `Bearer ${endpoint.token}` },
      timeout: TOOL_TIMEOUT_MS,
    },
  },
})
