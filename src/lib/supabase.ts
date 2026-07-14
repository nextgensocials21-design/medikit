import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

let supabaseInstance: SupabaseClient | null = null;
let isValidConfig = Boolean(supabaseUrl && supabaseAnonKey);

if (isValidConfig) {
  try {
    supabaseInstance = createClient(supabaseUrl as string, supabaseAnonKey as string);
  } catch (error) {
    console.error("Invalid Supabase configuration detected:", error);
    isValidConfig = false;
  }
}

export const isSupabaseConfigured = isValidConfig;
export const supabase = supabaseInstance;
export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error("Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env");
  }
  return supabase;
}
