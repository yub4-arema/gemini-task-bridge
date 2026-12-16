// One bridge call for Tasks through Desktop Commander: reads the request file, calls the
// loopback MCP and prints the reply. The command line has no arguments so an allowlist can fix it.
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { loadCommanderSettings, takeCommanderRequest } from '../src/commander.ts';
import { toolNames } from '../src/tools.ts';

const settingsFile = fileURLToPath(new URL('../.config/commander-task.json', import.meta.url));

try {
  const settings = loadCommanderSettings(settingsFile);
  const request = takeCommanderRequest(settings.requestFile);
  const names = toolNames(settings.deviceName);
  const methodNames = {
    next_job: names.nextJob,
    get_job_chunk: names.getJobChunk,
    submit_result: names.submitResult,
  };
  const client = new Client({ name: 'commander-task', version: '0.1.0' });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${settings.mcpPort}/mcp`), {
        requestInit: { redirect: 'error' },
      }),
    );
    const result = await client.callTool({
      name: methodNames[request.method],
      arguments: request.arguments,
    });
    const part = Array.isArray(result.content) ? result.content[0] : undefined;
    if (part?.type !== 'text' || typeof part.text !== 'string')
      throw new Error('Expected a text reply from bridge MCP');
    if (result.isError) throw new Error(part.text);
    console.log(`GTB ${JSON.stringify({ ok: true, result: JSON.parse(part.text) })}`);
  } finally {
    await client.close();
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.log(`GTB ${JSON.stringify({ ok: false, error: message })}`);
  process.exitCode = 1;
}
