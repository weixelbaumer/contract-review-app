import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ENDPOINT = 'https://res.services.ai.azure.com/api/projects/p/agents/My-Agent/endpoint/protocols/openai';
const code = readFileSync(new URL('../foundry.js', import.meta.url), 'utf8');
const plain = (value) => JSON.parse(JSON.stringify(value)); // objects from the vm have other prototypes

function load({ config = { AZURE_API_KEY: 'test-key', AZURE_AGENT_ENDPOINT: ENDPOINT }, fetch } = {}) {
  const sandbox = { window: { FOUNDRY_CONFIG: config }, fetch, performance, AbortSignal, console };
  vm.runInNewContext(code, sandbox);
  return sandbox.window.FoundryAgent;
}
const reply = (body, status = 200) => async () =>
  new Response(JSON.stringify(body), { status, headers: { 'apim-request-id': 'req-1' } });
const message = (text) => ({
  id: 'resp-1', status: 'completed', usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
  output: [{ type: 'file_search_call' }, { type: 'message', content: [{ type: 'output_text', text }] }],
});

test('is configured only with both values', () => {
  assert.equal(load().isConfigured, true);
  assert.equal(load().agentName, 'My-Agent');
  assert.equal(load({ config: null }).isConfigured, false);
  assert.equal(load({ config: { AZURE_API_KEY: '', AZURE_AGENT_ENDPOINT: ENDPOINT } }).isConfigured, false);
});

test('sends the contract text to the agent endpoint, without model or instructions', async () => {
  let call;
  const agent = load({ fetch: async (url, init) => { call = { url, init }; return reply(message('Hi'))(); } });
  const { trace } = await agent.ask('What is it?', { text: '[Page 1]\nMSA', pages: 1 });
  assert.equal(call.url, ENDPOINT + '/responses?api-version=2025-05-15-preview');
  assert.equal(call.init.headers['api-key'], 'test-key');
  assert.deepEqual(JSON.parse(call.init.body), {
    input: [{ role: 'user', content: 'CONTRACT TEXT:\n[Page 1]\nMSA\n\nQUESTION: What is it?' }],
  });
  assert.deepEqual(plain({ ...trace, latencyMs: 0 }), {
    agentName: 'My-Agent', status: 200, latencyMs: 0, contract: '1 page, 12 chars',
    tokens: '15 (10 in, 5 out)', responseId: 'resp-1', requestId: 'req-1',
  });
});

test('sends the question alone when there is no contract', async () => {
  let body;
  const agent = load({ fetch: async (url, init) => { body = JSON.parse(init.body); return reply(message('Hi'))(); } });
  const { trace } = await agent.ask('Hello?', null);
  assert.equal(body.input[0].content, 'Hello?');
  assert.equal(trace.contract, 'none sent');
});

test('reads JSON answers, fenced JSON and plain text', () => {
  const { parseAnswer } = load();
  const expected = { response: 'A', citation: ['Page 1: x'], reasoning: 'R' };
  const json = JSON.stringify(expected);
  assert.deepEqual(plain(parseAnswer(json)), expected);
  assert.deepEqual(plain(parseAnswer('Here you go:\n```json\n' + json + '\n```')), expected);
  assert.deepEqual(plain(parseAnswer('{"response":"A","citation":"Page 1: x"}')), { ...expected, reasoning: '' });
  assert.deepEqual(plain(parseAnswer('Just text {not json}')), { response: 'Just text {not json}', citation: [], reasoning: '' });
});

test('reports the HTTP status, network failures and failed runs', async () => {
  const failure = (fetch) => load({ fetch }).ask('Q', null).then(() => null, (err) => err);
  const denied = await failure(reply({ error: { message: 'secret details' } }, 401));
  assert.equal(denied.message, "Couldn't reach the Foundry agent. Foundry returned HTTP 401.");
  const blocked = await failure(async () => { throw new TypeError('Failed to fetch'); });
  assert.equal(blocked.status, 0);
  assert.match(blocked.message, /ad or tracker blocker/);
  assert.match((await failure(reply({ status: 'failed', output: [] }))).message, /no answer/);
});

test('reads the exported values and the Airtable record id from the reply', () => {
  const { parseExport } = load();
  const text = 'Saved.\n- **Contract Name:** Aurelios NDA\n- Service Provider: Acme\n- Customer: Not found\nStart Date: 2025-01-15\nRecord ID: recO5D4HRNHOzFkTE';
  assert.deepEqual(plain(parseExport(text)), {
    values: { 'Contract Name': 'Aurelios NDA', 'Service Provider': 'Acme', Customer: 'Not found', 'Start Date': '2025-01-15', 'End Date': '' },
    recordId: 'recO5D4HRNHOzFkTE',
  });
  assert.equal(parseExport('I could not save the record.').recordId, '');
  const json = parseExport('{"Contract Name":"NDA","End Date":"2027-01-01"}');
  assert.equal(json.values['Contract Name'], 'NDA');
  assert.equal(json.values['End Date'], '2027-01-01');
});
