/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import {
  appendChatHistoryDelta,
  filterUsableHistory,
  getChatHistory,
  getChatHistorySnapshot,
  resetChatHistoryLast,
  setChatHistory,
  subscribeChatHistory,
  type ChatHistoryItem,
} from "@/lib/chat-history";

describe("chat history", () => {
  it("keeps only the latest 50 local messages", () => {
    const history = Array.from({ length: 60 }, (_, index) => ({
      role: "user" as const,
      content: `消息 ${index}`,
    }));
    setChatHistory(history);
    const stored = getChatHistory();
    expect(stored).toHaveLength(50);
    expect(stored[0].content).toBe("消息 10");
    expect(stored[49].content).toBe("消息 59");
  });

  it("notifies subscribers with a stable snapshot", () => {
    let notified = 0;
    const unsubscribe = subscribeChatHistory(() => {
      notified += 1;
    });
    setChatHistory([{ role: "user", content: "你好" }]);
    expect(notified).toBe(1);
    expect(getChatHistorySnapshot()).toEqual([
      { role: "user", content: "你好" },
    ]);
    unsubscribe();
    setChatHistory([]);
    expect(notified).toBe(1);
  });

  it("appends assistant deltas in memory", () => {
    setChatHistory([
      { role: "user", content: "问" },
      { role: "assistant", content: "" },
    ]);
    appendChatHistoryDelta("你");
    appendChatHistoryDelta("好");
    expect(getChatHistorySnapshot().at(-1)?.content).toBe("你好");
    expect(getChatHistory().at(-1)?.content).toBe("你好");
  });

  it("resets the latest assistant message", () => {
    setChatHistory([
      { role: "user", content: "问" },
      { role: "assistant", content: "" },
    ]);
    appendChatHistoryDelta("错误回答");
    resetChatHistoryLast();
    expect(getChatHistorySnapshot().at(-1)?.content).toBe("");
  });

  it("filters old refusal answers from usable history", () => {
    const history: ChatHistoryItem[] = [
      { role: "user", content: "张文静是谁？" },
      { role: "assistant", content: "岗位知识库没有相关内容，无法回答这个问题。" },
      { role: "user", content: "张文静是谁？" },
      { role: "assistant", content: "现有知识库没有对应内容，无法回答该问题。" },
      { role: "user", content: "张文静是谁？" },
      { role: "assistant", content: "岗位知识库中没有关于张文静的相关信息，无法给出对应回答。" },
      { role: "user", content: "数据分析师职责？" },
      { role: "assistant", content: "数据分析师负责指标体系。" },
    ];
    const usable = filterUsableHistory(history);
    expect(usable).toHaveLength(5);
    expect(usable.some((item) => item.content.includes("无法回答"))).toBe(false);
    expect(usable.some((item) => item.content.includes("指标体系"))).toBe(true);
  });

  it("strips old source lines from assistant history", () => {
    const history: ChatHistoryItem[] = [
      { role: "user", content: "对比一下这些岗位" },
      {
        role: "assistant",
        content: "对比结果如下。\n信息来源：直播运营、教学顾问、原神代肝",
      },
    ];
    const usable = filterUsableHistory(history);
    expect(usable[1].content).toBe("对比结果如下。");
  });

  it("filters assistant follow-up loops from usable history", () => {
    const history: ChatHistoryItem[] = [
      { role: "user", content: "业务场景呢" },
      { role: "assistant", content: "你想了解哪些岗位？我帮你查一下。" },
      { role: "user", content: "我有几个岗位" },
    ];
    const usable = filterUsableHistory(history);
    expect(usable).toHaveLength(2);
    expect(usable.some((item) => item.content.includes("你想了解哪些岗位"))).toBe(
      false,
    );
  });
});
