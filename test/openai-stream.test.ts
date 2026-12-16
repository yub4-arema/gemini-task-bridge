import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { Broker } from '../src/broker.ts';
import { startOpenAiHttp } from '../src/openai.ts';

async function openTaskStream(t: TestContext, broker: Broker): Promise<Response> {
  const server = await startOpenAiHttp(broker, { port: 0, getPrompt: () => 'Start the test worker' });
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');

  const response = await fetch(`http://127.0.0.1:${address.port}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'gemini-bridge/task',
      messages: [{ role: 'user', content: 'Hello' }],
      stream: true,
    }),
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /^text\/event-stream/);
  return response;
}

test('the OpenAI stream provides Tasks setup and delivers the worker reply', async (t) => {
  const broker = new Broker({ mintWorker: () => 'W1', jobTimeoutMs: 5000 });
  const response = await openTaskStream(t, broker);
  const job = await broker.nextJob('W1', 0);
  assert.equal(job.status, 'job');
  assert.equal(typeof job.job_id, 'string');
  broker.submitResult({ job_id: job.job_id as string, content: 'Hello from Tasks' });

  const stream = await response.text();
  assert.match(stream, /Start the test worker/);
  assert.match(stream, /"content":"Hello from Tasks"/);
  assert.match(stream, /"finish_reason":"stop"/);
  assert.match(stream, /data: \[DONE\]/);
});

test('the OpenAI stream carries a structured error when Tasks does not reply', async (t) => {
  const broker = new Broker({ mintWorker: () => 'W1', jobTimeoutMs: 50 });
  const response = await openTaskStream(t, broker);
  const stream = await response.text();
  assert.match(stream, /data: \{"error":\{"message":"Gemini did not answer in time","code":"timeout"\}\}/);
});
