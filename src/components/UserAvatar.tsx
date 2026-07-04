import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface UserLite {
  id?: string;
  full_name?: string | null;
  email?: string | null;
  avatar_url?: string | null;
}

function initials(p?: UserLite | null) {
  const src = (p?.full_name || p?.email || "?").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

function colorFromId(id?: string) {
  if (!id) return "hsl(220 14% 80%)";
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 60% 60%)`;
}

const SIZE: Record<"xs" | "sm" | "md", string> = {
  xs: "h-5 w-5 text-[9px]",
  sm: "h-6 w-6 text-[10px]",
  md: "h-8 w-8 text-xs",
};

const RING: Record<string, string> = {
  responsible: "ring-2 ring-primary/70",
  creator: "ring-2 ring-amber-400/70",
  assignee: "ring-2 ring-primary/70",
  watcher: "ring-2 ring-emerald-400/70",
  none: "",
};

export function UserAvatar({
  user,
  size = "sm",
  role = "none",
  roleLabel,
  className,
}: {
  user?: UserLite | null;
  size?: "xs" | "sm" | "md";
  role?: keyof typeof RING;
  roleLabel?: string;
  className?: string;
}) {
  const name = user?.full_name || user?.email || "Не назначен";
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Avatar className={cn(SIZE[size], RING[role], "shrink-0", className)}>
            {user?.avatar_url ? <AvatarImage src={user.avatar_url} alt={name} /> : null}
            <AvatarFallback
              className="text-white font-medium"
              style={{ background: colorFromId(user?.id) }}
            >
              {initials(user ?? undefined)}
            </AvatarFallback>
          </Avatar>
        </TooltipTrigger>
        <TooltipContent>
          {roleLabel ? <span className="opacity-70 mr-1">{roleLabel}:</span> : null}
          {name}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
