import { describe, expect, it } from "vitest";
import {
  buildCompactConversation,
  buildRetrievalText,
  compactAnswer,
  hasExplicitRetrievalSubject,
  isFragmentQuestion,
  resolveFragmentQuestion,
} from "@/lib/chat-memory";
import type { ChatHistoryItem } from "@/lib/chat-history";

const objects = {
  names: ["直播运营", "原神代肝"],
  people: ["ccc", "大B"],
  entities: ["示例公司", "按单结算"],
};

describe("chat memory", () => {
  it("recognizes explicit retrieval subjects", () => {
    expect(
      hasExplicitRetrievalSubject("直播运营的薪资是多少？", objects),
    ).toBe(true);
    expect(
      hasExplicitRetrievalSubject("他们的薪资是多少？", objects),
    ).toBe(false);
    expect(
      hasExplicitRetrievalSubject("哪些岗位按单结算？", objects),
    ).toBe(true);
    expect(hasExplicitRetrievalSubject("ccc是谁？", objects)).toBe(true);
    expect(hasExplicitRetrievalSubject("具体讲讲", objects)).toBe(false);
  });

  it("falls back to the last user question only when needed", () => {
    const history: ChatHistoryItem[] = [
      { role: "user", content: "原神代肝、直播运营的核心职责是什么？" },
      { role: "assistant", content: "职责分别是……" },
    ];
    expect(buildRetrievalText("直播运营的薪资呢？", history, objects)).toBe(
      "直播运营的薪资呢？",
    );
    expect(buildRetrievalText("那薪资呢？", history, objects)).toBe(
      "那薪资呢？\n原神代肝、直播运营的核心职责是什么？",
    );
    expect(buildRetrievalText("具体讲讲", history, objects)).toBe(
      "具体讲讲\n原神代肝、直播运营的核心职责是什么？",
    );
  });

  it("compacts answers to one line with source jobs", () => {
    const compact = compactAnswer(
      "直播运营每周直播不低于15小时。\n信息来源：直播运营",
    );
    expect(compact).toContain("岗位：直播运营");
    expect(compact).toContain("每周直播不低于15小时");
    expect(compact).not.toContain("信息来源");
  });

  it("builds a compact conversation without full previous answers", () => {
    const history: ChatHistoryItem[] = [
      {
        role: "user",
        content: "原神代肝、直播运营、内容运营的核心职责分别是什么？",
      },
      {
        role: "assistant",
        content:
          "原神代肝负责日常委托。直播运营负责直播。内容运营负责内容策略。\n信息来源：原神代肝、直播运营、内容运营",
      },
      { role: "user", content: "直播运营的薪资呢？" },
    ];
    const compact = buildCompactConversation(history);
    expect(compact).toContain("原神代肝、直播运营、内容运营的核心职责分别是什么？");
    expect(compact).toContain("岗位：原神代肝、直播运营、内容运营");
    expect(compact).not.toContain("原神代肝负责日常委托。直播运营负责直播。");
    const withNames = buildCompactConversation(history, 3, 120, [
      "原神代肝",
      "直播运营",
      "内容运营",
    ]);
    expect(withNames).toContain("对象：原神代肝、直播运营、内容运营");
  });

  it("resolves fragment questions with the last user subject", () => {
    const history: ChatHistoryItem[] = [
      { role: "user", content: "原神代肝" },
      { role: "assistant", content: "这是游戏服务岗位。" },
    ];
    expect(resolveFragmentQuestion("的岗位职责", history)).toBe(
      "原神代肝的岗位职责",
    );
    expect(resolveFragmentQuestion("直播运营的薪资呢？", history)).toBe(
      "直播运营的薪资呢？",
    );
    expect(resolveFragmentQuestion("那他们呢？", history)).toContain(
      "上一轮提到的：原神代肝",
    );
    expect(resolveFragmentQuestion("分别的职责都是啥", history)).toBe(
      "所有岗位的职责分别是什么",
    );
    expect(resolveFragmentQuestion("业务场景呢", history)).toContain(
      "上一轮提到的：原神代肝",
    );
  });

  it("only carries history for fragment questions", () => {
    expect(isFragmentQuestion("业务场景呢")).toBe(true);
    expect(isFragmentQuestion("那他们呢？")).toBe(true);
    expect(isFragmentQuestion("我有几个岗位")).toBe(false);
    expect(isFragmentQuestion("直播运营的薪资呢？")).toBe(false);
  });
});
