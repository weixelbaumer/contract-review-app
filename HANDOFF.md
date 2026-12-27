# Handoff

## State (2026-12-27)

- Lab 4.2.2 is merged into `main` (PR #12).
- Branch `fix/review-findings`: 12 findings from the HTML/CSS/JS review fixed. Tests pass and a
  browser check with external services blocked passed. Not tested: live agents, Supabase writes,
  Airtable export, PDF fallback viewer, the fast-scroll blank-page fix.
- The page has a CSP: a script from a new host must be added to the meta tag in `index.html`.
- Lab 4.2.2, Step 2: pdf.js viewer with highlights, Key Legal Terms and Risk Analysis tabs, wizard,
  reasoning drawer. The analysis content is still sample data.
- Lab 4.2.2, Step 4: "Answer with" selector, Foundry call, Trace, Export To Airtable, `agent` saved
  with each chat message. Chat tested with the real agent (with PDF,
  without PDF, wrong key). Airtable export, n8n and Supabase tested with stubs only.

## Decisions

- `app.js` only announces `contract:opened` / `contract:closed`; the viewer and the tabs listen.
- Clauses are looked up in the open PDF, so page chips show the real page. If a sample clause is not
  in the PDF, a related phrase is highlighted or the app says it is missing.
- pdf.js 3.11.174 (required by the lab) runs with `isEvalSupported: false` because of CVE-2024-4367.
- A failed n8n ingest keeps the PDF open, so Foundry can use it. Selecting n8n again retries.
- The Azure key is readable in the browser (lab design): local use only, never host the app with it.

## Next

1. Done: the Azure key is in `foundry-config.js` (gitignored).
2. The user approves and runs the database change: the `agent` column in `supabase/schema.sql`.
   Until then saving and loading chats fails (the chat itself still works).
3. The user copies `config.js` from the Mac (n8n and Supabase settings).
4. Test the real Airtable export. It writes one real row: ask first.
5. Commit and push (lab Step 7) after the user's OK.
