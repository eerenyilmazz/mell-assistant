import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type { ClosableToolServer } from '../application/supervised-tool-server.js';
import type { ToolCallMeta } from '../application/tool-catalog.js';
import type { ToolDefinition } from '../domain/tool-definition.js';

const CALL_TIMEOUT_MS = 15_000;

/** MCP client for one first-party server. */
export class McpToolServer implements ClosableToolServer {
  private constructor(private readonly client: Client) {}

  static async connect(transport: Transport): Promise<McpToolServer> {
    const client = new Client({ name: 'mell-backend', version: '0.1.0' });
    await client.connect(transport);
    return new McpToolServer(client);
  }

  /**
   * Spawns a first-party MCP server over stdio (ADR 0009: no port). Only the variables named here
   * are passed, on top of the SDK's minimal default environment.
   */
  static spawn(script: string, env: Record<string, string>): Promise<McpToolServer> {
    return McpToolServer.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [script],
        env,
        stderr: 'inherit',
      }),
    );
  }

  async listDefinitions(): Promise<ToolDefinition[]> {
    const { tools } = await this.client.listTools();
    return tools.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      outputSchema: t.outputSchema,
      annotations: t.annotations,
    }));
  }

  async call(
    name: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
    _profileId?: string,
    meta?: ToolCallMeta,
  ): Promise<unknown> {
    return this.client.callTool(
      { name, arguments: args, ...(meta === undefined ? {} : { _meta: { ...meta } }) },
      undefined,
      { signal, timeout: CALL_TIMEOUT_MS },
    );
  }

  /** Called when the connection ends: the server exited or crashed. */
  onClose(handler: () => void): void {
    this.client.onclose = handler;
  }

  close(): Promise<void> {
    return this.client.close();
  }
}
