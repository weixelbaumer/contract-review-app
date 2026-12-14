(function () {
  'use strict';

  // One shared Supabase client for the feedback form and the chat history.
  // The project URL and the public anon/publishable key come from config.js (gitignored). That key
  // is safe in the browser only because Row Level Security limits it (see supabase/schema.sql).
  // Never put the service_role key here.

  const CONFIG = window.CONTRACT_REVIEW_CONFIG || {};
  const SUPABASE_URL = CONFIG.supabaseUrl || '';
  const SUPABASE_ANON_KEY = CONFIG.supabaseAnonKey || '';
  const MISSING_CONFIG_MESSAGE =
    'Supabase is not configured. Add supabaseUrl and supabaseAnonKey to config.js.';
  const MISSING_LIBRARY_MESSAGE = 'The Supabase library could not be loaded.';

  let client = null;

  /** @returns {object} the shared supabase-js client; throws if config or library is missing. */
  function getClient() {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error(MISSING_CONFIG_MESSAGE);
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      throw new Error(MISSING_LIBRARY_MESSAGE);
    }
    if (!client) {
      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        // No login in this app: do not create or persist an auth session.
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
    }
    return client;
  }

  window.ContractReviewSupabase = Object.freeze({ getClient });
})();
