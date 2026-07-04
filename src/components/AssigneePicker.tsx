import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { isHiddenUser } from "@/lib/hidden-users";

interface Member { id: string; full_name: string | null; email: string | null }

const NONE = "__none__";

export function AssigneePicker({
  value,
  onChange,
  placeholder = "Не назначен",
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  placeholder?: string;
}) {
  const [members, setMembers] = useState<Member[]>([]);

  useEffect(() => {
    (async () => {
      // Get IDs of users with an active role, then fetch their profiles
      const { data: roleRows } = await supabase.from("user_roles").select("user_id");
      const activeIds = (roleRows ?? []).map((r: any) => r.user_id as string);
      if (activeIds.length === 0) { setMembers([]); return; }
      const { data } = await supabase
        .from("profiles")
        .select("id,full_name,email")
        .in("id", activeIds)
        .order("full_name");
      setMembers(((data ?? []) as Member[]).filter((m) => !isHiddenUser(m)));
    })();
  }, []);

  return (
    <Select
      value={value ?? NONE}
      onValueChange={(v) => onChange(v === NONE ? null : v)}
    >
      <SelectTrigger>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>— Не назначен —</SelectItem>
        {members.map((m) => (
          <SelectItem key={m.id} value={m.id}>
            {m.full_name || m.email || m.id.slice(0, 6)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
