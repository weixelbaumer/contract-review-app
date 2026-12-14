(function () {
  'use strict';

  // Data layer for saved chats (table public.chat_messages). No DOM code here.
  // Reads and writes use the anon key and are limited by the RLS policies in supabase/schema.sql.

  const TABLE = 'chat_messages';
  const SUMMARIES_FUNCTION = 'chat_contract_summaries';
  const UNTITLED_CONTRACT = 'Untitled contract';
  const MAX_NAME_LENGTH = 200; // matches the check constraint on contract_name
  const MAX_CONTRACTS = 100;
  const MAX_MESSAGES_PER_CONTRACT = 200;

  function db() {
    return window.ContractReviewSupabase.getClient();
  }

  /**
   * Display name of a contract: file name without its extension, trimmed.
   * @param {string | null | undefined} fileName
   * @returns {string}
   */
  function contractNameFromFile(fileName) {
    const name = String(fileName || '').replace(/\.[^./\\]+$/, '').trim().slice(0, MAX_NAME_LENGTH).trim();
    return name || UNTITLED_CONTRACT;
  }

  /**
   * Insert one question/answer pair. Empty citation or reasoning is stored as null.
   * @param {{contractName: string, question: string, response: string, citation: string[], reasoning: string}} entry
   */
  async function saveMessage(entry) {
    const reasoning = (entry.reasoning || '').trim();
    const row = {
      contract_name: entry.contractName,
      question: entry.question,
      response: entry.response,
      citation: entry.citation && entry.citation.length > 0 ? entry.citation : null,
      reasoning: reasoning === '' ? null : entry.reasoning,
    };
    const { error } = await db().from(TABLE).insert(row);
    if (error) throw new Error('Supabase error: ' + error.message);
  }

  /**
   * One entry per contract, most recent activity first.
   * @returns {Promise<Array<{name: string, count: number, lastMessageAt: string}>>}
   */
  async function listContracts() {
    const { data, error } = await db().rpc(SUMMARIES_FUNCTION, { max_contracts: MAX_CONTRACTS });
    if (error) throw new Error('Supabase error: ' + error.message);
    return (data || []).map((row) => ({
      name: row.contract_name,
      count: Number(row.question_count),
      lastMessageAt: row.last_message_at,
    }));
  }

  /**
   * The latest messages of one contract, oldest first (only the columns the UI renders).
   * @param {string} contractName
   * @returns {Promise<Array<{id: string, question: string, response: string, citation: string[], reasoning: string, createdAt: string}>>}
   */
  async function loadConversation(contractName) {
    const { data, error } = await db()
      .from(TABLE)
      .select('id, question, response, citation, reasoning, created_at')
      .eq('contract_name', contractName)
      .order('created_at', { ascending: false })
      .limit(MAX_MESSAGES_PER_CONTRACT);
    if (error) throw new Error('Supabase error: ' + error.message);
    // Newest-first query keeps the latest N rows; flip to chronological order for display.
    return (data || []).reverse().map((row) => ({
      id: row.id,
      question: row.question,
      response: row.response,
      citation: Array.isArray(row.citation) ? row.citation : [],
      reasoning: row.reasoning || '',
      createdAt: row.created_at,
    }));
  }

  window.ChatStore = Object.freeze({
    contractNameFromFile,
    saveMessage,
    listContracts,
    loadConversation,
  });
})();
