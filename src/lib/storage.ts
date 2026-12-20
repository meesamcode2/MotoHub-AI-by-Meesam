import type { ChatSession } from '../types/motohub';

const CHAT_STORAGE_KEY = 'motohub_meesam_chat_sessions_v1';
const MAX_STORED_SESSIONS = 25;

export function loadChatSessions(): ChatSession[] {
  try {
    const raw = window.localStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ChatSession =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as ChatSession).id === 'string' &&
        typeof (item as ChatSession).title === 'string' &&
        Array.isArray((item as ChatSession).messages),
    );
  } catch {
    return [];
  }
}

export function saveChatSessions(sessions: ChatSession[]): void {
  try {
    const trimmed = sessions.slice(0, MAX_STORED_SESSIONS);
    window.localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota or privacy-mode errors gracefully
  }
}
