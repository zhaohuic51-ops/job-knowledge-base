import { describe, expect, it } from "vitest";
import {
  ASK_MARKER,
  buildBusinessSectionMessages,
  buildEditorOptimizeMessages,
  buildExtractMessages,
  buildFollowUpMessages,
  buildGenerateMessages,
  buildGroupAnswerOptimizationMessages,
  SYSTEM_PROMPT,
} from "@/lib/prompts";

describe("prompts", () => {
  it("builds grouped answer optimization messages", () => {
    const messages = buildGroupAnswerOptimizationMessages({
      jobName: "产品运营",
      keys: ["reportingLine", "teamSize"],
      question: "组织归属、汇报线、团队规模是怎样的？",
      answer: "汇报给 CTO，团队 5 人",
      materials: [],
    });
    expect(messages[0].role).toBe("system");
    expect(messages[1].content).toContain("用户正在回答一组字段");
    expect(messages[1].content).toContain("reportingLine");
    expect(messages[1].content).toContain("teamSize");
  });

  it("extract prompt includes job name, materials and JSON contract", () => {
    const messages = buildExtractMessages("产品运营", ["JD 文本", "会议转录"]);
    const user = messages[1].content;
    expect(messages[0].content).toBe(SYSTEM_PROMPT);
    expect(user).toContain("产品运营");
    expect(user).toContain("JD 文本");
    expect(user).toContain("company");
    expect(user).toContain("reportingLine");
    expect(user).toContain("jdText");
    expect(user).toContain("只输出 JSON");
  });

  it("generate prompt asks for six-section JSON", () => {
    const messages = buildGenerateMessages(
      { positioning: "推动增长", org: "汇报给 CTO" },
      "产品运营",
      [],
    );
    expect(messages[1].content).toContain("六大章节完整 JSON");
    expect(messages[1].content).toContain('"meta"');
    expect(messages[1].content).toContain('"sections"');
    expect(messages[1].content).toContain("s1");
    expect(messages[1].content).toContain("s6");
    expect(messages[1].content).toContain("§1.1 岗位定位");
    expect(messages[1].content).toContain("§2.1 写清该岗位与相邻岗位的区分");
    expect(messages[1].content).toContain("§3.1 组织归属与汇报关系");
    expect(messages[1].content).toContain("自动生成变体");
    expect(messages[1].content).toContain("§6 AI 上下文文档：固定协议原样输出");
    expect(messages[1].content).toContain("必须原样复制用户提供的 JD 文本");
    expect(messages[1].content).toContain("不要把会议转录当作 JD");
  });

  it("follow-up prompt includes materials, collected state and missing keys", () => {
    const messages = buildFollowUpMessages({
      jobName: "产品运营",
      materials: ["JD 文本", "会议记录"],
      state: { company: "示例公司" },
      missing: [
        { key: "reportingLine", question: "直属上级是谁，再往上汇报给谁？" },
      ],
    });
    expect(messages[1].content).toContain("产品运营");
    expect(messages[1].content).toContain("会议记录");
    expect(messages[1].content).toContain("reportingLine");
    expect(messages[1].content).toContain("key");
    expect(messages[0].content).toBe(SYSTEM_PROMPT);
  });

  it("marks assistant follow-up questions with a hidden key marker", () => {
    expect(ASK_MARKER).toBe("__ASK__");
  });

  it("business prompt never treats transcripts as JD", () => {
    const messages = buildBusinessSectionMessages(
      { jdText: "原始 JD 全文" },
      "产品运营",
      [],
    );
    expect(messages[1].content).toContain("不要把会议转录当作 JD");
  });

  it("editor optimize prompt forbids inventing facts", () => {
    const messages = buildEditorOptimizeMessages({
      jobName: "产品运营",
      fields: [{ eid: "e1", label: "业务场景", text: "B 转 C" }],
    });
    expect(messages[1].content).toContain("不得新增、删除或编造");
  });
});
