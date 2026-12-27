(function () {
  'use strict';

  // Calls the Microsoft Foundry agent straight from the browser. No DOM code here.
  // The endpoint already belongs to one agent, so no model and no instructions are sent.
  // Key and endpoint come from foundry-config.js (gitignored).

  const CONFIG = window.FOUNDRY_CONFIG || {};
  const API_KEY = (CONFIG.AZURE_API_KEY || '').trim();
  const ENDPOINT = (CONFIG.AZURE_AGENT_ENDPOINT || '').trim().replace(/\/+$/, '');
  const API_VERSION = '2025-05-15-preview'; // other versions are rejected by the agent endpoint
  const TIMEOUT_MS = 180000;
  const UNREACHABLE = "Couldn't reach the Foundry agent. ";

  const EXPORT_FIELDS = ['Contract Name', 'Service Provider', 'Customer', 'Start Date', 'End Date'];
  // The agent saves with its own AirtableCRM tool: this app has no Airtable token, base or table.
  const EXPORT_INSTRUCTION =
    'Extract the contract name, service provider, customer, start date and end date (YYYY-MM-DD) from the ' +
    'contract text, then save them to Airtable using insertContractDetails with this body: ' +
    '{"records":[{"fields":{"Contract Name":"","Service Provider":"","Customer":"","Start Date":"","End Date":""}}],"typecast":true}. ' +
    "If a field isn't found, omit it instead of sending an empty string. " +
    'Reply with the five values and the Airtable record ID.';

  function agentNameFrom(endpoint) {
    const match = endpoint.match(/\/agents\/([^/]+)/);
    return match ? decodeURIComponent(match[1]) : 'Foundry agent';
  }
  const AGENT_NAME = agentNameFrom(ENDPOINT);

  /** @param {number} status HTTP status, or 0 when there was no HTTP answer */
  function foundryError(message, status) {
    const err = new Error(message);
    err.status = status;
    return err;
  }

  function outputText(data) {
    if (typeof data.output_text === 'string' && data.output_text) return data.output_text;
    return (Array.isArray(data.output) ? data.output : [])
      .filter((item) => item.type === 'message')
      .flatMap((item) => item.content || [])
      .filter((part) => part.type === 'output_text')
      .map((part) => part.text)
      .join('\n')
      .trim();
  }

  function parseObject(text) {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const braces = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
    for (const candidate of [text, fenced && fenced[1], braces]) {
      try {
        const value = JSON.parse(candidate);
        if (value && typeof value === 'object' && !Array.isArray(value)) return value;
      } catch {
        // Not JSON: try the next form.
      }
    }
    return null;
  }

  /** The agent's instructions decide the format: JSON if it follows them, otherwise plain text. */
  function parseAnswer(text) {
    const data = parseObject(text);
    if (!data || typeof data.response !== 'string') return { response: text, citation: [], reasoning: '' };
    return {
      response: data.response,
      citation: [].concat(data.citation || []).filter((item) => typeof item === 'string' && item.trim() !== ''),
      reasoning: typeof data.reasoning === 'string' ? data.reasoning : '',
    };
  }

  /** The five values and the record id, as far as the agent's reply names them. */
  function parseExport(text) {
    const data = parseObject(text) || {};
    const values = {};
    EXPORT_FIELDS.forEach((field) => {
      const line = text.match(new RegExp(field + '["*\\s]*:["*\\s]*([^\\n]+)', 'i'));
      const value = typeof data[field] === 'string' ? data[field] : line ? line[1] : '';
      values[field] = value.replace(/[*",\s]+$/, '').trim();
    });
    const record = text.match(/\brec[A-Za-z0-9]{14}\b/);
    return { values, recordId: record ? record[0] : '' };
  }

  function describeContract(contract) {
    if (!contract) return 'none sent';
    return contract.pages + (contract.pages === 1 ? ' page, ' : ' pages, ') + contract.text.length + ' chars';
  }

  function describeTokens(usage) {
    if (!usage) return 'not reported';
    return usage.total_tokens + ' (' + usage.input_tokens + ' in, ' + usage.output_tokens + ' out)';
  }

  /**
   * One agent run. The agent only knows the contract if its text is sent with every question.
   * @param {string} question
   * @param {{text: string, pages: number} | null} contract
   * @returns {Promise<{text: string, trace: object}>}
   */
  async function ask(question, contract) {
    const content = contract ? 'CONTRACT TEXT:\n' + contract.text + '\n\nQUESTION: ' + question : question;
    const startedAt = performance.now();
    let res;
    try {
      res = await fetch(ENDPOINT + '/responses?api-version=' + API_VERSION, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'api-key': API_KEY },
        body: JSON.stringify({ input: [{ role: 'user', content }] }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      console.error('Foundry request failed:', err);
      throw foundryError(UNREACHABLE + (err.name === 'TimeoutError'
        ? 'It did not answer within ' + TIMEOUT_MS / 60000 + ' minutes.'
        : 'The browser got no answer. Check your connection, and turn off any ad or tracker blocker (such as Privacy Badger) for this page.'), 0);
    }
    if (!res.ok) {
      console.error('Foundry returned HTTP ' + res.status + ':', await res.text().catch(() => ''));
      throw foundryError(UNREACHABLE + 'Foundry returned HTTP ' + res.status + '.', res.status);
    }
    const data = await res.json().catch(() => ({}));
    const text = outputText(data);
    if (!text) {
      console.error('Foundry run without an answer:', data.status, data.error || data.incomplete_details || '');
      throw foundryError('The Foundry agent gave no answer (HTTP ' + res.status + ').', res.status);
    }
    return {
      text,
      trace: {
        agentName: AGENT_NAME,
        status: res.status,
        latencyMs: Math.round(performance.now() - startedAt),
        contract: describeContract(contract),
        tokens: describeTokens(data.usage),
        responseId: data.id || 'not reported',
        requestId: res.headers.get('apim-request-id') || res.headers.get('x-request-id') || 'not reported',
      },
    };
  }

  window.FoundryAgent = Object.freeze({
    isConfigured: Boolean(API_KEY && ENDPOINT),
    agentName: AGENT_NAME,
    exportInstruction: EXPORT_INSTRUCTION,
    ask,
    parseAnswer,
    parseExport,
  });
})();
