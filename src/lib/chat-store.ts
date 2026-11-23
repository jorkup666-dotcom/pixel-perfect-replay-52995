import { useSyncExternalStore } from "react";

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type Thread = { id: string; title: string; updatedAt: number; messages: ChatMessage[] };

// In-memory only: conversations disappear on page refresh (user's choice).
let threads: Thread[] = [];
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export const chatStore = {
  subscribe: (f: () => void) => { subs.add(f); return () => subs.delete(f); },
  get: () => threads,
  create: (): string => {
    const id = crypto.randomUUID().slice(0, 8);
    threads = [{ id, title: "Nieuw gesprek", updatedAt: Date.now(), messages: [] }, ...threads];
    emit(); return id;
  },
  append: (id: string, m: ChatMessage) => {
    threads = threads.map((t) => t.id !== id ? t : {
      ...t, updatedAt: Date.now(), messages: [...t.messages, m],
      title: t.messages.length === 0 && m.role === "user" ? m.content.slice(0, 40) : t.title,
    }).sort((a, b) => b.updatedAt - a.updatedAt);
    emit();
  },
  remove: (id: string) => { threads = threads.filter((t) => t.id !== id); emit(); },
};

export const useThreads = () => useSyncExternalStore(chatStore.subscribe, chatStore.get, () => [] as Thread[]);
