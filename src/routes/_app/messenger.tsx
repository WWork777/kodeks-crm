import { createFileRoute } from "@tanstack/react-router";
import { MessengerLayout } from "@/components/messenger/MessengerLayout";
import { useEffect, useState } from "react";
import { getEntityChatId } from "@/lib/messenger";

type MessengerSearch = {
  chatId?: string;
  entityType?: "task" | "deal" | "lead";
  entityId?: string;
};

function asSearchString(value: unknown) {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function validateMessengerSearch(raw: Record<string, unknown>): MessengerSearch {
  const chatId = asSearchString(raw.chatId);
  const entityId = asSearchString(raw.entityId);
  const rawEntityType = asSearchString(raw.entityType);
  const entityType = rawEntityType === "task" || rawEntityType === "deal" || rawEntityType === "lead"
    ? rawEntityType
    : undefined;

  return {
    ...(chatId ? { chatId } : {}),
    ...(entityType && entityId ? { entityType, entityId } : {}),
  };
}

export const Route = createFileRoute("/_app/messenger")({
  validateSearch: validateMessengerSearch,
  component: MessengerPage,
});

function MessengerPage() {
  const params = Route.useSearch();
  const [chatId, setChatId] = useState<string | null>(params.chatId ?? null);

  useEffect(() => {
    if (params.chatId) { setChatId(params.chatId); return; }
    if (params.entityType && params.entityId) {
      getEntityChatId(params.entityType, params.entityId).then((id) => setChatId(id));
    }
  }, [params.chatId, params.entityType, params.entityId]);

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Мессенджер</h1>
      <MessengerLayout initialChatId={chatId} onChatChange={setChatId} />
    </div>
  );
}
