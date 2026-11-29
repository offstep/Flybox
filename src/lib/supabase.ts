import { createClient } from '@supabase/supabase-js'

// The publishable key is designed for browser use; RLS protects the database.
// A service-role or secret key must never be added to this file.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://kirtsrsokbsyjuakdrdj.supabase.co'
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_GD_bPiSL8ow2wkynnYeMtw_9_ZVyYgK'

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey)

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null
