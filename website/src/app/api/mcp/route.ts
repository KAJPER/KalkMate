import { handleMcpRequest } from "@/lib/mcp/server";

// Zdalny serwer MCP sklepu (konektor claude.ai) — patrz lib/mcp/server.ts
// i docs/mcp-connector.md. Wymaga MCP_ENABLED=1 i tokena OAuth (Bearer).
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const POST = handleMcpRequest;
export const GET = handleMcpRequest;
export const DELETE = handleMcpRequest;
export const OPTIONS = handleMcpRequest;
