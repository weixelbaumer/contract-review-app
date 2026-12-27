# Contract Review

> Upload a contract. Ask a question. Get an answer that points to the exact clause.

Contract Review is a small web app for reading contracts faster. You drop in a PDF, ask
questions in plain language, and an AI workflow answers **only from the contract** and shows
the passages it relied on, so you can check the answer instead of trusting it blindly.

Built as **Task 1 of the Lab, Cohort 11**.

```
┌──────────────────────────────┬──────────────────────────────┐
│  Contract                    │  Chat                        │
│  ┌────────────────────────┐  │  You:  What is the notice    │
│  │                        │  │        period?               │
│  │   PDF preview          │  │  AI:   60 days' written      │
│  │   (your uploaded       │  │        notice.               │
│  │    contract)           │  │        CITATIONS  § 7.2 …    │
│  │                        │  │        REASONING  …          │
│  └────────────────────────┘  │  [ Ask a question…  ][Send]  │
└──────────────────────────────┴──────────────────────────────┘
```

## Features

- **PDF upload** by drag and drop or file picker, with instant preview in the browser
- **PDF tools**: page jumps, zoom, text search and yellow clause highlights (pdf.js)
- **Two agents**: choose with "Answer with" who replies, the n8n workflow or a Microsoft Foundry
  agent. Foundry answers show a **Trace** (status, latency, tokens, IDs)
- **Export To Airtable**: the Foundry agent saves the five contract details with its own Airtable tool
- **Key Legal Terms and Risk Analysis tabs**: a two-step "Review Contract" wizard fills them.
  They show **sample data** for now, clearly labelled "Sample analysis"
- **Two-column layout**: contract on the left, chat on the right, both always visible
- **Grounded answers**: every reply comes with a `response`, supporting `citation` passages
  (with section number or page) and a short `reasoning`
- **Honest "I don't know"**: if the contract does not contain the answer, the app says
  *"This information is not mentioned in the contract."* instead of guessing
- **Clear states**: empty (no contract yet), loading, error with a readable message
- **Accessible by design**: contrast of at least 4.5:1, touch targets of at least 44 px,
  visible keyboard focus, respects "reduce motion"
- **Zero setup**: plain HTML, CSS and JavaScript. No framework, no npm, no build step

## Run it locally

There is nothing to install. You only need a modern browser (Chrome, Edge or Firefox).

1. **Get the code**
   ```bash
   git clone https://github.com/weixelbaumer/contract-review-app.git
   cd contract-review-app
   ```
   (Or use *Code → Download ZIP* on GitHub and unzip it.)
2. **Open the app**: double-click `index.html`, or run `open index.html` on macOS.
3. **Try it**: drop a PDF contract on the left, type a question on the right and press
   **Send**.

Optional: if you prefer to run it from a local web address instead of a file, start a tiny
server in the project folder and open <http://localhost:8000>:

```bash
python3 -m http.server 8000
```

Your PDF is previewed locally in the browser and only leaves your computer when you press
**Send**. The answers come from the n8n webhook (see *How it works*), so you need an internet
connection and an active workflow for real replies.

## How it works

```
Browser ──(PDF once, field "data")──▶ ingestion webhook ──▶ chunk, embed, store
Browser ──(question per turn)──────▶ chat webhook ──▶ agentic RAG workflow
Browser ◀────────────── JSON answer ───────────────────────────┘
```

The app talks to two [n8n](https://n8n.io) webhooks:

| Webhook   | When                         | Form field | Content                      |
|-----------|------------------------------|------------|------------------------------|
| Ingestion | right after a PDF is loaded  | `data`     | the uploaded contract (PDF, binary) |
| Chat      | on every **Send**            | `message`  | the question you typed       |

While the PDF is being indexed the app shows "Indexing contract…" and keeps the chat input
disabled for the n8n Agent. If ingestion fails, the app shows an error and keeps the PDF open, so the
Foundry Agent can still be used. The vector store behind the workflow is one shared in-memory store that is
rewritten on every upload, so there is no session or document id: one contract at a time.

The workflow answers with exactly one JSON object:

```json
{
  "response": "Final answer, based only on the retrieved contract",
  "citation": ["§ 7.2, Page 4: \"Either party may terminate …\""],
  "reasoning": "One or two sentences on how the citations support the answer"
}
```

Rules the app relies on:

- `citation` is always an array of strings, and `[]` when nothing relevant was found.
- If the contract does not contain the answer, `response` is
  `"This information is not mentioned in the contract."`, `citation` is `[]` and
  `reasoning` is `""`.

The app also copes with an array-wrapped response (a common n8n habit) and shows a friendly
error if the reply is not in this shape.

### n8n dependency (important)

The AI part lives in an [n8n](https://n8n.io) workflow. Its export is included in
[`n8n/n8n-agentworkflow-final.json`](n8n/n8n-agentworkflow-final.json), with a walkthrough,
import steps and security notes in [`n8n/README.md`](n8n/README.md). Without a running
workflow the app opens and previews PDFs, but every question ends in an error message.

To get real answers, import that workflow into your own n8n (n8n Cloud or self-hosted) and
connect your own OpenAI credential, or build your own workflow that:

1. **Starts with two Webhook nodes** set to `POST`: an ingestion webhook receiving
   `multipart/form-data` with the binary file `data`, and a chat webhook receiving the text
   field `message`. (The original single-webhook workflow in `n8n/` takes `file` + `message` in one call.) n8n stores the upload as a binary
   property with the prefix set in the node (`data0` in the included workflow).
2. **Reads the contract and answers from it only**, for example by extracting the PDF text
   and passing it to an AI model together with the question. How you retrieve and prompt is
   up to you.
3. **Returns exactly one JSON object** in the shape above (`response`, `citation`,
   `reasoning`), with no markdown, no code fences and no text around it. Use the webhook's
   response option *Respond to Webhook* (or *When Last Node Finishes*) and send it as JSON.
4. **Allows browser requests**: set **Options → Allowed Origins (CORS)** on the Webhook node
   (for example `*` while testing), otherwise the browser blocks the reply.
5. **Is reachable from the internet** and, for production use, **active**.

Afterwards, copy `config.example.js` to `config.js` and put your two webhook URLs in it.
`config.js` is gitignored, so the URLs never reach the repository.

### Configuring the webhook

The URLs live in `config.js` (gitignored; template: `config.example.js`). Without it the app
shows a "not configured" error on upload.

- A `webhook-test/…` URL only works while the workflow is listening in the n8n editor.
  Switch to the production `webhook/…` URL once the workflow is active.
- If you open `index.html` straight from disk, set **Allowed Origins (CORS)** on the n8n
  Webhook node (for example `*`), otherwise the browser blocks the reply.

## Foundry agent (optional)

Copy `foundry-config.example.js` to `foundry-config.js` (gitignored) and fill in the API key and the
agent endpoint. The browser sends the question and the text of the open PDF straight to the agent, so
Foundry works without n8n. Without this file only the n8n Agent can be chosen.

The key is readable by anyone who can open the page with your `foundry-config.js`: use it on your own
computer only and never host the app with it.

Existing Supabase projects: run `supabase/schema.sql` again first. It adds the `agent` column that
the app needs to save and load chats.

## Feedback form (Supabase)

The **Feedback** button in the header opens a form (rating 1-5, comment, optional name and
email). It saves to a Supabase table with the official `supabase-js` client, loaded from a CDN in
`index.html` (pinned version, so there is no npm and no build step).

1. In your Supabase project open **SQL Editor**, paste `supabase/schema.sql` and run it. This
   creates the `feedback` and `chat_messages` tables (plus a small history summary function) and
   limits the browser key with Row Level Security: `feedback` is **insert only**; `chat_messages`
   is **insert and select only**. Nothing can be updated or deleted from the browser.
2. In **Project Settings → API** copy the project URL and the public **anon/publishable** key into
   `config.js` as `supabaseUrl` and `supabaseAnonKey` (template: `config.example.js`).
3. Read the submitted feedback in the dashboard under **Table Editor → feedback**.

Never put the `service_role` key into `config.js`. Anything in the browser is public. Without
the two values the form shows its error message instead of sending.

## Chat history (Supabase)

Every question and answer (with citations and reasoning) is saved to `chat_messages`, keyed by the
contract name (file name without extension, or "Untitled contract"). Saving happens in the
background: if it fails, the chat keeps working and the error is only logged to the console.

- **Chat history** (header button) lists contracts by latest activity with their question count.
  Click one to read its full conversation.
- Uploading a contract with the same name again restores its earlier messages in the chat.

## Project structure

```
index.html   page structure (upload area + chat)
styles.css   navy and orange design, responsive layout
app.js       upload, webhook requests, rendering of answers
foundry.js   calls the Foundry agent and reads its answers
pdf-viewer.js  PDF view with pdf.js: pages, zoom, search, clause highlights
text-match.js  finds a clause in the text of a PDF page
analysis.js  Key Legal Terms and Risk Analysis tabs, wizard, reasoning drawer
analysis-data.js  sample analysis; getAnalysis() is the one function to swap for a real agent
tests/       node --test tests/*.test.mjs (Node only, nothing to install)
feedback.js  feedback form: validation, states, insert into Supabase
supabase-client.js  shared Supabase client (URL and anon key from config.js)
chat-store.js  save, list and load chat messages
history.js   Chat history panel
supabase/    schema.sql: tables, Row Level Security, history function
config.example.js  template for config.js (your webhook URLs, gitignored)
foundry-config.example.js  template for foundry-config.js (Azure key, gitignored)
n8n/         the n8n workflow export and notes on how it works
```

## Design

A clean navy and orange palette: **navy** for structure and your own messages, **orange**
only for the main action (Send) and for highlighting citations, so colour always means
something. On screens narrower than 800 px the two panels stack.

## Good to know

- The webhook URL is visible in the page source, so anyone who has the page can call it.
  Add authentication or rate limiting on the n8n side before sharing it widely.
- The PDF is shown with pdf.js, loaded from a CDN. If that is blocked, the browser's built-in
  viewer is used instead, without highlighting. Scanned PDFs have no text to highlight.
- Answer quality depends on the n8n workflow behind the webhook, not on this front end.

## Ideas for next steps

- Suggested questions after upload ("Who can terminate?", "What are the payment terms?")
- Mobile layout with a Contract | Chat switch
- Keep conversation history and let users export it
- Risk flags for unusual clauses

## Credits

Built for the Lab, Cohort 11 (Task 1).
