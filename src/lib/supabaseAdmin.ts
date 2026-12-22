import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

function assertServerOnly() {
  if (typeof window !== "undefined") {
    throw new Error("supabaseAdmin must never be imported in client components.");
  }
}

export function isServiceRoleConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  return Boolean(url && serviceKey);
}

/**
 * Privileged server-only Supabase client using SUPABASE_SERVICE_ROLE_KEY.
 * NEVER falls back to the public anon key.
 */
export function getSupabaseAdminClient(): SupabaseClient<Database> {
  assertServerOnly();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";

  if (!supabaseUrl) {
    throw new Error("Server configuration error: NEXT_PUBLIC_SUPABASE_URL is missing.");
  }
  if (!serviceRoleKey) {
    throw new Error(
      "Server configuration error: SUPABASE_SERVICE_ROLE_KEY is missing. Add it to .env.local and Vercel Environment Variables."
    );
  }

  return createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Server-side Supabase client using the anon key solely for SECURITY DEFINER auth RPCs
 * (login_with_mobile_password, claim_employee_profile, verify_employee_session)
 * when SUPABASE_SERVICE_ROLE_KEY is not yet configured.
 */
export function getSupabaseServerAuthClient(): SupabaseClient<Database> {
  assertServerOnly();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";
  const key = serviceRoleKey || anonKey;

  if (!supabaseUrl || !key) {
    throw new Error("Server configuration error: Supabase credentials are missing.");
  }

  return createClient<Database>(supabaseUrl, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
