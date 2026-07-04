import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import type { Database } from "@/integrations/supabase/types";

const ROLES = ["admin", "lawyer", "assistant", "receptionist", "it"] as const;

const inputSchema = z.object({
  login: z.string().trim().min(2).max(64).regex(/^[a-zA-Z0-9_.-]+$/, "Только латиница, цифры, . _ -"),
  password: z.string().min(6).max(72),
  full_name: z.string().trim().min(1).max(120),
  position: z.string().trim().max(120).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  role: z.enum(ROLES),
});

export const createStaffAccount = createServerFn({ method: "POST" })
  .middleware([attachSupabaseAuth, requireSupabaseAuth])
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // verify caller is admin and has a team
    const { data: me } = await supabase.from("profiles").select("team_id").eq("id", userId).maybeSingle();
    const teamId = me?.team_id;
    if (!teamId) throw new Error("У вас нет команды");

    const { data: roleRow } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("team_id", teamId)
      .eq("role", "admin")
      .maybeSingle();
    if (!roleRow) throw new Error("Только руководитель может создавать сотрудников");

    const email = `${data.login.toLowerCase()}@staff.local`;

    // Re-attach path: if a profile with this login already exists in our team (e.g. a
    // previously excluded staff member whose auth account still exists), just restore their
    // role and details instead of creating a new auth account (which would fail as "already
    // exists"). Their previous password stays unchanged.
    const { data: existingProfile } = await supabase
      .from("profiles")
      .select("id, team_id")
      .ilike("email", email)
      .maybeSingle();
    if (existingProfile && existingProfile.team_id === teamId) {
      const reId = existingProfile.id as string;
      await supabase
        .from("profiles")
        .update({ full_name: data.full_name, position: data.position ?? null, phone: data.phone ?? null })
        .eq("id", reId);
      await supabase.from("user_roles").delete().eq("user_id", reId);
      const { error: reErr } = await supabase
        .from("user_roles")
        .insert({ user_id: reId, role: data.role, team_id: teamId });
      if (reErr) throw new Error(reErr.message);
      return { id: reId, login: data.login.toLowerCase(), reattached: true };
    }

    // Under team-scoped RLS an admin cannot directly INSERT another user's profile/role.
    // Instead we create a team_invitation; the handle_new_user() trigger (SECURITY DEFINER)
    // consumes it on signup and assigns team_id + role automatically.
    await supabase
      .from("team_invitations")
      .delete()
      .eq("team_id", teamId)
      .ilike("email", email)
      .eq("accepted", false);

    const { error: invErr } = await supabase.from("team_invitations").insert({
      team_id: teamId,
      email,
      role: data.role,
      invited_by: userId,
      accepted: false,
    });
    if (invErr) throw new Error(invErr.message);

    // Create the auth user via signUp (no service role key required).
    // Requires "Enable email confirmations" to be OFF in the Supabase project
    // (typical for internal staff tools that use @staff.local addresses).
    const SUPABASE_URL = process.env.SUPABASE_URL!;
    const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY!;

    const anonClient = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    });

    const { data: created, error: createErr } = await anonClient.auth.signUp({
      email,
      password: data.password,
      options: {
        data: { full_name: data.full_name, login: data.login.toLowerCase() },
      },
    });

    const rollbackInvite = async () => {
      await supabase
        .from("team_invitations")
        .delete()
        .eq("team_id", teamId)
        .ilike("email", email)
        .eq("accepted", false);
    };

    if (createErr || !created.user) {
      await rollbackInvite();
      const msg = createErr?.message ?? "";
      throw new Error(
        msg.toLowerCase().includes("already")
          ? "Такой логин уже существует"
          : (msg || "Не удалось создать аккаунт"),
      );
    }

    // When email confirmations are enabled, Supabase returns an obfuscated user with
    // an empty identities array if the address is already registered.
    if (created.user.identities && created.user.identities.length === 0) {
      await rollbackInvite();
      throw new Error("Такой логин уже существует");
    }

    const newId = created.user.id;

    // Profile now belongs to our team (set by the trigger) → the "profiles update by admin"
    // RLS policy lets the admin fill in the optional fields. The freshly-created row may not
    // be visible immediately, so retry until exactly one row is updated.
    let updatedRows = 0;
    for (let attempt = 0; attempt < 8 && updatedRows === 0; attempt++) {
      const { data: rows, error: profileErr } = await supabase
        .from("profiles")
        .update({
          full_name: data.full_name,
          position: data.position ?? null,
          phone: data.phone ?? null,
        })
        .eq("id", newId)
        .select("id");
      if (profileErr) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      updatedRows = rows?.length ?? 0;
      if (updatedRows === 0) await new Promise((r) => setTimeout(r, 400));
    }

    return { id: newId, login: data.login.toLowerCase() };
  });

export const setStaffPassword = createServerFn({ method: "POST" })
  .middleware([attachSupabaseAuth, requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ user_id: z.string().uuid(), password: z.string().min(6).max(72) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: me } = await supabase.from("profiles").select("team_id").eq("id", userId).maybeSingle();
    const teamId = me?.team_id;
    if (!teamId) throw new Error("У вас нет команды");

    const { data: adminRow } = await supabase
      .from("user_roles").select("role")
      .eq("user_id", userId).eq("team_id", teamId).eq("role", "admin").maybeSingle();
    if (!adminRow) throw new Error("Только руководитель может менять пароли");

    const { data: target } = await supabase.from("profiles").select("team_id").eq("id", data.user_id).maybeSingle();
    if (!target || target.team_id !== teamId) throw new Error("Сотрудник не найден");

    // Password reset via admin API requires a service role key which is not available
    // in this deployment. The staff member can use "Forgot password" flow to reset
    // their own password, or the Supabase dashboard can be used directly.
    throw new Error(
      "Смена пароля недоступна: для этой операции требуется сервисный ключ Supabase. " +
      "Воспользуйтесь дашбордом Supabase или функцией сброса пароля.",
    );
  });
