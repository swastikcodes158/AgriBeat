import type { NextRequest } from "next/server";
import { getClientIp } from "@/lib/rateLimit";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Json } from "@/types/database";

export interface AuditLogInput {
  companyId: string;
  actorEmployeeId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeJson?: Json | Record<string, unknown> | null;
  afterJson?: Json | Record<string, unknown> | null;
  request?: NextRequest;
}

/**
 * Server-side audit logging helper.
 * Never throws or interrupts the primary mutation if `public.audit_logs` is not yet migrated.
 */
export async function writeAuditLog(input: AuditLogInput): Promise<void> {
  try {
    const ipAddress = input.request ? getClientIp(input.request) : null;
    const userAgent = input.request
      ? input.request.headers.get("user-agent")?.slice(0, 300) ?? null
      : null;

    const supabase = getSupabaseAdminClient();
    const { error } = await supabase.from("audit_logs").insert({
      company_id: input.companyId,
      actor_employee_id: input.actorEmployeeId,
      action: input.action.slice(0, 120),
      entity_type: input.entityType.slice(0, 80),
      entity_id: input.entityId ? String(input.entityId).slice(0, 120) : null,
      before_json: (input.beforeJson ?? null) as Json | null,
      after_json: (input.afterJson ?? null) as Json | null,
      ip_address: ipAddress,
      user_agent: userAgent,
    });

    if (error) {
      console.warn("[auditLog] Failed to persist audit log:", error.message);
    }
  } catch (err) {
    console.warn(
      "[auditLog] Unexpected error:",
      err instanceof Error ? err.message : String(err)
    );
  }
}
