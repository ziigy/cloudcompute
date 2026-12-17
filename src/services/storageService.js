const localStore = require('./localStore');
const supabaseStore = require('./supabaseStore');

function isSupabaseConfigured() {
  const url = process.env.SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  return Boolean(
    url &&
      key &&
      !url.includes('your-project-id') &&
      !key.includes('your-supabase-service-role-key')
  );
}

function getStore() {
  return isSupabaseConfigured() ? supabaseStore : localStore;
}

module.exports = { getStore, isSupabaseConfigured };
