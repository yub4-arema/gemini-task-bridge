// Request file for tools/commander-task.ts: Desktop Commander writes one bridge call into a file,
// then starts the helper with a fixed command line that has no arguments.
import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { getJobChunkInput, nextJobInput, submitResultInput } from './mcp.ts';
import { resolveDeviceName } from './tools.ts';

export const commanderRequestSchema = z.discriminatedUnion('method', [
  z.strictObject({
    method: z.literal('next_job'),
    arguments: z.strictObject({ ...nextJobInput, wait_s: z.number().int().min(0).max(15).default(10) }),
  }),
  z.strictObject({ method: z.literal('get_job_chunk'), arguments: z.strictObject(getJobChunkInput) }),
  z.strictObject({ method: z.literal('submit_result'), arguments: z.strictObject(submitResultInput) }),
]);

export type CommanderRequest = z.infer<typeof commanderRequestSchema>;

const settingsSchema = z.strictObject({
  request_file: z.string().refine((p) => path.isAbsolute(p), 'request_file must be an absolute path'),
  mcp_port: z.number().int().min(1).max(65535).default(8030),
  device_name: z.string().optional(),
});

export interface CommanderSettings {
  requestFile: string;
  mcpPort: number;
  deviceName: string;
}

// The settings file sits beside the code because the command line is fixed and
// Desktop Commander does not pass the bridge's environment.
export function loadCommanderSettings(
  settingsFile: string,
  env: Record<string, string | undefined> = process.env,
): CommanderSettings {
  let raw: unknown = {};
  try {
    raw = JSON.parse(readFileSync(settingsFile, 'utf8'));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  const fromEnv = {
    ...(env.BRIDGE_COMMANDER_REQUEST_FILE ? { request_file: env.BRIDGE_COMMANDER_REQUEST_FILE } : {}),
    ...(env.BRIDGE_MCP_PORT ? { mcp_port: Number(env.BRIDGE_MCP_PORT) } : {}),
    ...(env.BRIDGE_DEVICE_NAME !== undefined ? { device_name: env.BRIDGE_DEVICE_NAME } : {}),
  };
  const s = settingsSchema.parse({ ...(raw as object), ...fromEnv });
  return {
    requestFile: s.request_file,
    mcpPort: s.mcp_port,
    deviceName: resolveDeviceName(s.device_name === undefined ? {} : { BRIDGE_DEVICE_NAME: s.device_name }),
  };
}

// Reads the request and removes the file, so a request is never sent twice
// and the next call starts from an empty file even when this one was broken.
export function takeCommanderRequest(requestFile: string): CommanderRequest {
  let text: string;
  try {
    text = readFileSync(requestFile, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT')
      throw new Error(`No request file at ${requestFile}`, { cause: e });
    throw e;
  }
  rmSync(requestFile, { force: true });
  return commanderRequestSchema.parse(JSON.parse(text));
}
