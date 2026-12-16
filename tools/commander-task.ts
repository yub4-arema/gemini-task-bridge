// One JSON request over stdin so Desktop Commander can launch a fixed command.
import { createInterface } from 'node:readline/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { z } from 'zod';
import { getJobChunkInput, nextJobInput, submitResultInput } from '../src/mcp.ts';
import { resolveDeviceName, toolNames } from '../src/tools.ts';

const requestSchema = z.discriminatedUnion('method', [
  z.strictObject({
    method: z.literal('next_job'),
    arguments: z.strictObject({ ...nextJobInput, wait_s: z.number().int().min(0).max(15).default(10) }),
  }),
  z.strictObject({ method: z.literal('get_job_chunk'), arguments: z.strictObject(getJobChunkInput) }),
  z.strictObject({ method: z.literal('submit_result'), arguments: z.strictObject(submitResultInput) }),
]);

async function readRequest() {
  const lines = createInterface({ input: process.stdin, terminal: false, crlfDelay: Infinity });
  const timeout = setTimeout(() => lines.close(), 60_000);
  console.log('GTB_READY');
  try {
    for await (const line of lines) {
      return requestSchema.parse(JSON.parse(line));
    }
    throw new Error('Expected one JSON request on stdin');
  } finally {
    clearTimeout(timeout);
    lines.close();
    process.stdin.pause();
  }
}

try {
  const request = await readRequest();
  const port = z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .parse(process.env.BRIDGE_MCP_PORT ?? 8030);
  const names = toolNames(resolveDeviceName());
  const methodNames = {
    next_job: names.nextJob,
    get_job_chunk: names.getJobChunk,
    submit_result: names.submitResult,
  };
  const client = new Client({ name: 'commander-task', version: '0.1.0' });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), {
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
