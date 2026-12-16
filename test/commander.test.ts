import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, writeFileSync, appendFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadCommanderSettings, takeCommanderRequest } from '../src/commander.ts';

const tmp = (): string => mkdtempSync(path.join(os.tmpdir(), 'gtb-commander-'));

test('a request written in several appends is read whole and then removed', () => {
  const file = path.join(tmp(), 'request.json');
  writeFileSync(file, '{"method":"submit_result",\n"arguments":{"job_id":"job_1",\n');
  appendFileSync(file, '"content":"line 1\\nline 2"}}\n');
  assert.deepEqual(takeCommanderRequest(file), {
    method: 'submit_result',
    arguments: { job_id: 'job_1', content: 'line 1\nline 2' },
  });
  assert.equal(existsSync(file), false);
});

test('a broken request is removed so the next call starts clean', () => {
  const file = path.join(tmp(), 'request.json');
  writeFileSync(file, '{"method":"next_job"');
  assert.throws(() => takeCommanderRequest(file));
  assert.equal(existsSync(file), false);
});

test('next_job waits at most 15 seconds so Desktop Commander gets the reply in one call', () => {
  const file = path.join(tmp(), 'request.json');
  writeFileSync(file, JSON.stringify({ method: 'next_job', arguments: { worker_id: 'w', wait_s: 60 } }));
  assert.throws(() => takeCommanderRequest(file));
});

test('a missing request file is reported by path', () => {
  const file = path.join(tmp(), 'request.json');
  assert.throws(() => takeCommanderRequest(file), /No request file at/);
});

test('settings come from the file, and the environment overrides them', () => {
  const settings = path.join(tmp(), 'commander-task.json');
  writeFileSync(settings, JSON.stringify({ request_file: '/data/request.json', device_name: 'My Box' }));
  assert.deepEqual(loadCommanderSettings(settings, {}), {
    requestFile: '/data/request.json',
    mcpPort: 8030,
    deviceName: 'my_box',
  });
  assert.equal(loadCommanderSettings(settings, { BRIDGE_MCP_PORT: '9000' }).mcpPort, 9000);
});

test('a relative request file is refused', () => {
  const settings = path.join(tmp(), 'commander-task.json');
  writeFileSync(settings, JSON.stringify({ request_file: 'request.json' }));
  assert.throws(() => loadCommanderSettings(settings, {}));
});
