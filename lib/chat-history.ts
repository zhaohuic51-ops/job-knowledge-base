const MAX_HISTORY_ITEMS = 50;

export interface ChatHistoryItem {
  role: "user" | "assistant";
  content: string;
}

const REFUSAL_PATTERN =
  /无法回答|无法给出|无法识别|没有输入|重新描述|无法准确解答|没有相关|没有对应|你想了解哪些岗位|你要问全部岗位|你直接说具体想|告诉我岗位名|你想了解什么|你是想问哪个岗位|你问的是哪个岗位/;

let historySnapshot: ChatHistoryItem[] = [];
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) listener();
}

export function getChatHistory(): ChatHistoryItem[] {
  return historySnapshot;
}

export function getChatHistorySnapshot(): ChatHistoryItem[] {
  return historySnapshot;
}

export function subscribeChatHistory(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setChatHistory(
  history: ChatHistoryItem[],
) {
  const trimmed = history.slice(-MAX_HISTORY_ITEMS);
  historySnapshot = trimmed;
  notifyListeners();
  if (typeof window !== "undefined" && typeof fetch !== "undefined") {
    void fetch("/api/chat-history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: trimmed }),
    }).catch(() => {});
  }
}

export async function loadChatHistory() {
  try {
    const res = await fetch("/api/chat-history");
    if (!res.ok) return;
    const data = (await res.json()) as {
      messages?: ChatHistoryItem[];
    };
    if (Array.isArray(data.messages)) {
      historySnapshot = data.messages.slice(-MAX_HISTORY_ITEMS);
      notifyListeners();
    }
  } catch {
    // keep current in-memory history when the server is unreachable
  }
}

export function appendChatHistoryDelta(delta: string) {
  if (!historySnapshot.length) return;
  const last = historySnapshot[historySnapshot.length - 1];
  if (last.role !== "assistant") return;
  historySnapshot = [
    ...historySnapshot.slice(0, -1),
    { ...last, content: last.content + delta },
  ];
  notifyListeners();
}

export function resetChatHistoryLast() {
  if (!historySnapshot.length) return;
  const last = historySnapshot[historySnapshot.length - 1];
  if (last.role !== "assistant") return;
  historySnapshot = [
    ...historySnapshot.slice(0, -1),
    { ...last, content: "" },
  ];
  notifyListeners();
}

export function filterUsableHistory(
  history: ChatHistoryItem[],
  options?: { keepSource?: boolean },
): ChatHistoryItem[] {
  return history
    .filter(
      (item) => item.role === "user" || !REFUSAL_PATTERN.test(item.content),
    )
    .map((item) => {
      if (item.role === "user" || options?.keepSource) return item;
      return {
        ...item,
        content: item.content
          .replace(/\n*信息来源[：:][^\n]*/g, "")
          .trim(),
      };
    });
}

if (typeof window !== "undefined") {
  void loadChatHistory();
}
