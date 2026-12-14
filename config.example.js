// Copy this file to config.js and fill in your n8n webhook URLs and your Supabase project.
// config.js is gitignored: anyone with these URLs can run your workflow on your API credit.
window.CONTRACT_REVIEW_CONFIG = {
  ingestWebhookUrl: 'https://YOUR-INSTANCE.app.n8n.cloud/webhook/INGESTION-WEBHOOK-ID',
  chatWebhookUrl: 'https://YOUR-INSTANCE.app.n8n.cloud/webhook/CHAT-WEBHOOK-ID',
  // Supabase: Project Settings -> API. Use the project URL and the public "anon" key ONLY.
  // Never use the service_role key in the browser. Run supabase/schema.sql first.
  supabaseUrl: 'https://YOUR-PROJECT-REF.supabase.co',
  supabaseAnonKey: 'YOUR-PUBLIC-ANON-KEY',
};
