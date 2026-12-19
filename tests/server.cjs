const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const {
  StdioServerTransport,
} = require("@modelcontextprotocol/sdk/server/stdio.js");
const { z } = require("zod");
const server = new McpServer({ name: "fixture", version: "1.0" });
server.registerTool(
  "generate",
  { inputSchema: { prompt: z.string() } },
  async ({ prompt }) => ({
    content: [{ type: "text", text: "MCP reply: " + prompt }],
  }),
);
server.connect(new StdioServerTransport());
