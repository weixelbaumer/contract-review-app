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
- **Two-column layout**: contract on the left, chat on the right, both always visible
- **Grounded answers**: every reply comes with a `response`, supporting `citation` passages
  (with section number or page) and a short `reasoning`
- **Honest "I don't know"**: if the contract does not contain the answer, the app says
  *"This information is not mentioned in the contract."* instead of guessing
- **Clear states**: empty (no contract yet), loading, error with a readable message
- **Accessible by design**: contrast of at least 4.5:1, touch targets of at least 44 px,
  visible keyboard focus, respects "reduce motion"
- **Zero setup**: plain HTML, CSS and JavaScript. No framework, no npm, no build step

## Run it

1. Download or clone this repository.
2. Open `index.html` in a browser (Chrome, Edge or Firefox recommended).

That is all. Your PDF is previewed locally and only leaves your computer when you press
**Send**.

## How it works

```
Browser  ──(PDF + question, multipart/form-data)──▶  n8n webhook  ──▶  AI workflow
Browser  ◀──────────── JSON answer ────────────────────────────────────────┘
```

When you press **Send**, the app posts two form fields to an [n8n](https://n8n.io) webhook:

| Field     | Content                          |
|-----------|----------------------------------|
| `file`    | the uploaded contract (PDF)      |
| `message` | the question you typed           |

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

### Configuring the webhook

The URL is the `WEBHOOK_URL` constant at the top of `app.js`.

- A `webhook-test/…` URL only works while the workflow is listening in the n8n editor.
  Switch to the production `webhook/…` URL once the workflow is active.
- If you open `index.html` straight from disk, set **Allowed Origins (CORS)** on the n8n
  Webhook node (for example `*`), otherwise the browser blocks the reply.

## Project structure

```
index.html   page structure (upload area + chat)
styles.css   navy and orange design, responsive layout
app.js       upload and preview, webhook request, rendering of answers
```

## Design

A clean navy and orange palette: **navy** for structure and your own messages, **orange**
only for the main action (Send) and for highlighting citations, so colour always means
something. On screens narrower than 800 px the two panels stack.

## Good to know

- The webhook URL is visible in the page source, so anyone who has the page can call it.
  Add authentication or rate limiting on the n8n side before sharing it widely.
- The PDF preview uses the browser's built-in viewer. It looks slightly different in each
  browser, and Safari can be inconsistent inside an iframe.
- Answer quality depends on the n8n workflow behind the webhook, not on this front end.

## Ideas for next steps

- Highlight the cited clause directly in the PDF
- Suggested questions after upload ("Who can terminate?", "What are the payment terms?")
- Mobile layout with a Contract | Chat switch
- Keep conversation history and let users export it
- Risk flags for unusual clauses

## Credits

Built for the Lab, Cohort 11 (Task 1).
