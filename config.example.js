// Copy this file to config.js and fill in your n8n webhook URLs and your Supabase project.
// config.js is gitignored: anyone with these URLs can run your workflow on your API credit.
window.APP_CONFIG = {
  ingestWebhookUrl: 'YOUR_INGESTION_WEBHOOK_URL',
  chatWebhookUrl: 'YOUR_CHAT_WEBHOOK_URL',
  // Supabase: Project Settings -> API. Use the project URL and the public "anon" key ONLY.
  // Never use the service_role key in the browser. Run supabase/schema.sql first.
  supabaseUrl: 'YOUR_SUPABASE_URL',
  supabaseAnonKey: 'YOUR_SUPABASE_ANON_KEY',
};
