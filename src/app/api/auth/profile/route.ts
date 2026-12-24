import { NextResponse, type NextRequest } from "next/server";
import { EMPLOYEE_COLUMNS } from "@/lib/constants";
import { validateRealName } from "@/lib/profileName";
import { requireVerifiedSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Employee } from "@/types/database";

/**
 * PATCH /api/auth/profile
 * Allows ANY logged-in employee (regardless of position) to update their own
 * personal real name (`public.employees.name`) without touching `position_id` or `designation`.
 */
export async function PATCH(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
    } | null;

    const validation = validateRealName(
      typeof body?.name === "string" ? body.name : ""
    );
    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.errorEn },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();

    // Try updating name + profile_name_confirmed = true
    const primary = await supabase
      .from("employees")
      .update({
        name: validation.cleanName,
        profile_name_confirmed: true,
      })
      .eq("id", auth.session.id)
      .eq("company_id", auth.session.company_id)
      .select(`${EMPLOYEE_COLUMNS}, profile_name_confirmed`)
      .single();

    if (!primary.error && primary.data) {
      return NextResponse.json({
        employee: primary.data as unknown as Employee,
      });
    }

    // Fallback if profile_name_confirmed column has not been added yet
    const fallback = await supabase
      .from("employees")
      .update({ name: validation.cleanName })
      .eq("id", auth.session.id)
      .eq("company_id", auth.session.company_id)
      .select(EMPLOYEE_COLUMNS)
      .single();

    if (fallback.error || !fallback.data) {
      return NextResponse.json(
        {
          error: `Failed to update profile name: ${
            fallback.error?.message || primary.error?.message || "Unknown error"
          }`,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      employee: {
        ...(fallback.data as unknown as Employee),
        profile_name_confirmed: true,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error updating profile name.",
      },
      { status: 500 }
    );
  }
}
