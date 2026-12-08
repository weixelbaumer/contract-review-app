# n8n workflow

`n8n-agentworkflow-final.json` is the export of the [n8n](https://n8n.io) workflow behind the
Contract Review app. It receives the PDF and the question from the front end, reads the
contract, asks an AI model and returns the answer as JSON.

> JSON files cannot hold comments, so the file itself is kept exactly as exported and all
> notes live here.

## How the workflow runs

```
Webhook ─▶ Extract from File ─▶ AI Agent ─▶ Respond to Webhook
                                   ▲
                          OpenAI Chat Model
```

| Node | What it does |
|------|--------------|
| **Webhook** | `POST`, answers via the *Respond to Webhook* node (`responseMode: responseNode`). Accepts the multipart upload and stores the PDF as a binary property with the prefix `data` (so `data0`). CORS: `allowedOrigins: *`. |
| **Extract from File** | Reads `data0` as PDF and turns it into plain text (`$json.text`). |
| **AI Agent** | Gets `user_query` (the `message` field from the webhook body) and `file_context` (the full contract text). The system message defines the role, the guardrails and the exact JSON reply format. No tools, no memory. |
| **OpenAI Chat Model** | The language model used by the agent (`gpt-6.1-terra`, billed through n8n's managed AI credits, shown as the credential `Gateway credits`). |
| **Respond to Webhook** | Sends the agent's `output` back as the HTTP response with `Content-Type: application/Json`. |

The prompt matches what the front end expects: `response`, `citation` (always an array),
`reasoning`, and the fixed sentence *"This information is not mentioned in the contract."*
with `[]` and `""` when the answer is not in the document.

## Import it into your own n8n

1. In n8n: **Workflows → Import from File** and choose `n8n-agentworkflow-final.json`.
2. Open the **OpenAI Chat Model** node and select **your own** OpenAI credential and model.
   The export contains no API key, only a reference to a credential called `Gateway credits`
   that exists in the original workspace.
3. Copy the webhook URL from the **Webhook** node (Production URL once the workflow is
   active) and set it as `WEBHOOK_URL` in `app.js`. (Note: the app on `feat/two-webhooks-ingest-chat` and later reads the two-webhook URLs from `config.js` instead, see `config.example.js`.)

## Security check before publishing

The export was checked before it was added to this public repository:

- No API keys, tokens, passwords, bearer or JWT strings, e-mail addresses or external URLs
  appear in the file.
- The only credential is a reference without a value (`id: null`, managed by n8n).
- `pinData` (saved test data from past executions) is empty, so no contract text or
  questions are included.

What the file does contain, none of it a secret:

- The webhook path (`0a9ea939-…`). It is already visible in `app.js`.
- The workflow id, `versionId` and `meta.instanceId`. They identify the workflow and the n8n
  instance but give no access. They can be deleted from the JSON before sharing without
  breaking an import.

## Notes and recommendations

These come from reading the file. The workflow itself was **not** executed for this review.

**Important (cost and abuse)**

1. **The webhook is open to anyone.** The URL is public in this repository, there is no
   authentication, and CORS is `*`. Anyone who knows the URL can send PDFs and consume your
   AI credits. For a demo this is acceptable. Before wider use, add *Header Auth* on the
   Webhook node, restrict `allowedOrigins` to your own site, and consider a request limit.
   If the URL was shared too widely, give the webhook a new path to retire the old one.
2. **No limits on the upload.** There is no check for file type or size. Very long PDFs are
   sent to the model completely (`file_context`), which costs more and can exceed the
   model's context window.

**Reliability**

3. **The reply must be pure JSON.** The agent returns free text, so if the model ever adds
   markdown or a sentence around the JSON, the front end shows its error message. A
   *Structured Output Parser* on the agent, or parsing the JSON in a small node before
   *Respond to Webhook*, would make this safe.
4. **Scanned PDFs have no text.** *Extract from File* only reads text. A scanned contract
   (images) yields an empty text, and the agent then answers "not mentioned in the
   contract", which is misleading. Detect an empty text and return a clear message instead.
5. **No error branch.** If extraction or the model call fails, the caller gets an HTTP error
   (the front end shows a generic failure message). An error path that still answers with a
   helpful JSON message would be friendlier.
6. **Every question re-reads the whole contract.** Nothing is stored between requests, so
   each question extracts and sends the entire PDF again. Fine for a demo, slower and more
   expensive at scale (the usual next step is chunking plus a vector store).

**Small things**

7. Use `application/json` in lower case for the response header. Browsers accept both, but
   lower case is the standard form.
8. The prompt asks the model to treat unclear wording as *"This may need review by an
   expert."* This fits the JSON format (it goes into `response`), but the app has no special
   display for it.
9. The contract text is passed to the model as untrusted input. A hostile PDF could contain
   instructions aimed at the model. The agent has no tools, so the worst case is a
   manipulated answer, not data access. Keep it that way if tools are added later.
10. I cannot check the model name `gpt-6.1-terra` against a model list. If a call ever fails
    with "model not found", that is the first place to look.
