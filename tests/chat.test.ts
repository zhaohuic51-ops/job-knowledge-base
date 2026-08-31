import { describe, expect, it } from "vitest";
import {
  auditLedgerAgainstGraph,
  firstMissing,
  normalizeAnswer,
  parseExtraction,
  parseFollowUpAnswer,
  parseOptimizedAnswer,
  readLedger,
  runTurn,
  toAskEvent,
  toDoneEvent,
  withLedger,
} from "@/lib/chat";
import { buildDisplayMessages } from "@/lib/prompts";
import type { ChatLLM } from "@/lib/llm";
import { parseJobGraphText } from "@/lib/schema";

class FakeLLM implements ChatLLM {
  private call = 0;

  constructor(private readonly replies: string[]) {}

  async streamText(): Promise<string> {
    this.call += 1;
    return this.replies[Math.min(this.call - 1, this.replies.length - 1)];
  }
}

function graphJson() {
  return JSON.stringify({
    meta: { jobName: "产品运营", company: "示例公司", department: "增长运营部门" },
    sections: {
      s1: { role: "industry", source: "template", data: { positioning: { text: "推动增长", source: "material" }, orgPosition: { text: "增长部门", source: "material" }, fixedDuties: { text: "指标体系", source: "material" }, dailyWork: { text: "取数报表", source: "material" }, outputs: { text: "增长报告", source: "material" } } },
      s2: { role: "chain", source: "ai_inferred", data: { relatedRoles: { text: "商业分析", source: "ai_inferred" } } },
      s3: { role: "company", source: "interview", data: { org: { text: "汇报给 CTO", source: "material" }, scenario: { text: "B 转 C", source: "material" }, business: { text: "主营业务", source: "material" }, department: { text: "部门", source: "material" }, teamSize: { text: "5 人", source: "material" }, teamComposition: { text: "运营 + 分析", source: "material" }, managementStyle: { text: "混合型", source: "material" }, businessScenario: { text: "B 转 C", source: "material" }, whyHire: { text: "需要增长", source: "material" }, pain: { text: "数据质量差", source: "material" }, timeAllocation: { text: "取数 40%", source: "material" }, challenge: { text: "口径不统一", source: "material" }, workBaseResources: { text: "Hive", source: "material" }, collaboration: { text: "产品运营", source: "material" } } },
      s4: { role: "screening", source: "mixed", data: { jdRequirements: { text: "本科以上", source: "material" }, jdText: { text: "原始 JD 全文", source: "material" }, screeningStandards: { text: "硬性指标", source: "material" }, screeningHard: { text: "本科以上", source: "material" }, screeningSoft: { text: "沟通能力强", source: "material" }, screeningExperience: { text: "3 年经验", source: "material" }, screeningBonus: { text: "教育背景", source: "material" }, salary: { text: "面议", source: "material" } } },
      s5: { role: "source_info", source: "user_input", data: { infoSource: { text: "访谈", source: "material" }, updateSuggestion: { text: "季度更新", source: "material" }, disclaimer: { text: "以实际沟通为准", source: "material" } } },
      s6: { role: "ai_context", source: "generated", data: { context: "context" } },
    },
  });
}

function genericSectionsContent() {
  const graph = JSON.parse(graphJson()) as {
    sections: Record<string, unknown>;
  };
  return JSON.stringify({
    sections: { s1: graph.sections.s1, s2: graph.sections.s2 },
  });
}

function businessSectionsContent() {
  const graph = JSON.parse(graphJson()) as {
    sections: Record<string, unknown>;
  };
  return JSON.stringify({
    sections: {
      s3: graph.sections.s3,
      s4: graph.sections.s4,
      s5: graph.sections.s5,
    },
  });
}

function invalidGenericContent() {
  return JSON.stringify({
    sections: {
      s1: { role: "industry", source: "template", data: {} },
      s2: { role: "chain", source: "ai_inferred", data: {} },
    },
  });
}

function invalidBusinessContent() {
  return JSON.stringify({
    sections: {
      s3: { role: "company", source: "interview", data: {} },
      s4: { role: "screening", source: "mixed", data: {} },
      s5: { role: "source_info", source: "user_input", data: {} },
    },
  });
}

const extractionAll = JSON.stringify({
  company: "公司",
  business: "主营业务",
  department: "部门",
  reportingLine: "汇报给 CTO",
  teamSize: "5 人",
  teamComposition: "运营 + 分析",
  managementStyle: "混合型",
  businessScenario: "B 转 C",
  whyHire: "需要增长",
  pain: "数据质量差",
  timeAllocation: "取数 40%",
  challenge: "口径不统一",
  workBaseResources: "Hive",
  collaboration: "产品运营",
  screeningHard: "本科以上",
  screeningSoft: "沟通能力强",
  screeningExperience: "3 年经验",
  screeningBonus: "教育背景",
  salary: "面议",
  infoSource: "用人经理",
  updateSuggestion: "季度更新",
  disclaimer: "以实际沟通为准",
  jdText: "原始 JD 全文",
});

const extractionOrgMissing = JSON.stringify({
  company: "公司",
  business: "主营业务",
  department: "部门",
  teamSize: "5 人",
  teamComposition: "运营 + 分析",
  managementStyle: "混合型",
  businessScenario: "B 转 C",
  whyHire: "需要增长",
  pain: "数据质量差",
  timeAllocation: "取数 40%",
  challenge: "口径不统一",
  workBaseResources: "Hive",
  collaboration: "产品运营",
  screeningHard: "本科以上",
  screeningSoft: "沟通能力强",
  screeningExperience: "3 年经验",
  screeningBonus: "教育背景",
  salary: "面议",
  infoSource: "用人经理",
  updateSuggestion: "季度更新",
  disclaimer: "以实际沟通为准",
  jdText: "原始 JD 全文",
});

const extractionOrgCompanyMissing = JSON.stringify({
  business: "主营业务",
  department: "部门",
  teamSize: "5 人",
  teamComposition: "运营 + 分析",
  managementStyle: "混合型",
  businessScenario: "B 转 C",
  whyHire: "需要增长",
  pain: "数据质量差",
  timeAllocation: "取数 40%",
  challenge: "口径不统一",
  workBaseResources: "Hive",
  collaboration: "产品运营",
  screeningHard: "本科以上",
  screeningSoft: "沟通能力强",
  screeningExperience: "3 年经验",
  screeningBonus: "教育背景",
  salary: "面议",
  infoSource: "用人经理",
  updateSuggestion: "季度更新",
  disclaimer: "以实际沟通为准",
  jdText: "原始 JD 全文",
});

const followUpReportingLineJson = JSON.stringify({
  key: "reportingLine",
  question: "组织归属和汇报线具体是什么？",
});

const followUpCompanyJson = JSON.stringify({
  key: "company",
  question: "公司名称和主营业务是什么？",
});

function optimizeReply(key: string, value: string) {
  return JSON.stringify({ updates: { [key]: value } });
}

describe("chat", () => {
  it("keeps an answer ledger and detects missing graph fields", () => {
    const state = withLedger(
      { company: "示例公司" },
      { company: "示例公司", salary: "按单结算" },
    );
    expect(readLedger(state).company).toBe("示例公司");
    const graph = parseJobGraphText(graphJson());
    expect(
      auditLedgerAgainstGraph({ company: "示例公司" }, graph!).ok,
    ).toBe(true);
    expect(
      auditLedgerAgainstGraph(
        { company: "示例公司", salary: "按单结算" },
        graph!,
      ).ok,
    ).toBe(false);
  });

  it("accepts ledger values whose line breaks differ from graph JSON escaping", () => {
    const jdText =
      "岗位名称：原神代肝（兼职/全职）\n工作地点：远程\n排班：晚上 7 点到 12 点，周末全天";
    const graph = parseJobGraphText(graphJson());
    expect(graph).not.toBeNull();
    if (!graph) return;
    graph.sections.s4.data.jdText = { text: jdText, source: "material" };
    const result = auditLedgerAgainstGraph({ jdText }, graph);
    expect(result.ok).toBe(true);
  });

  it("accepts ledger values restructured into nested graph fields", () => {
    const graph = parseJobGraphText(graphJson());
    expect(graph).not.toBeNull();
    if (!graph) return;
    graph.sections.s3.data = {
      "公司名称": { text: "666", source: "material" },
      "组织归属与汇报关系": {
        text: "所属部门：代肝部；汇报关系：代肝直接听大B安排，大B向上对接业务方负责人；团队规模：先招一两个",
        source: "material",
      },
      "工作时间": { text: "晚上7点到12点及周末全天排班", source: "material" },
      "现有工作基础与资源环境": {
        text: "客户微信群、排班表、原神账号、微信、截图工具，客户资源充足",
        source: "material",
      },
      "协作方式": { text: "与接单客服协作，向大B汇报", source: "material" },
    };
    graph.sections.s4.data = {
      "筛选标准（内部补充）": {
        text: "硬性指标：账号练度高，熟悉当前版本深渊环境和主流配队，能独立规划日常任务路线，时间稳定性好，能接受晚间及节假日排班，责任心强；软性素质：责任心强，不拖单、不擅自消耗客户资源，不泄露账号信息，能处理异地登录等账号安全问题；经验要求：有代肝、陪玩或资深原神玩家经验者优先；加分项：有国服/省标英雄或深渊高排名、能提供新版本测试反馈或打法攻略、熟悉多区服账号环境",
        source: "material",
      },
    };
    const ledger = {
      timeAllocation: "晚上7点到12点及周末全天排班",
      workBaseResources: "客户微信群、排班表、原神账号、微信、截图工具，客户资源充足",
      collaboration: "与接单客服协作，向大B汇报，大B向业务方负责人汇报",
      screeningHard: "账号练度高、熟悉当前版本深渊环境和主流配队、能独立规划日常任务、责任心强、时间稳定",
      screeningSoft: "责任心强，不拖单、不擅自消耗客户资源、不泄露账号信息",
      screeningBonus: "有国服/省标英雄或深渊高排名、能提供新版本测试反馈或打法攻略、熟悉多区服账号环境",
    };
    expect(auditLedgerAgainstGraph(ledger, graph).ok).toBe(true);
  });

  it("rejects ledger values that are genuinely absent from the graph", () => {
    const graph = parseJobGraphText(graphJson());
    expect(graph).not.toBeNull();
    if (!graph) return;
    const result = auditLedgerAgainstGraph(
      { salary: "公司主营业务是游戏陪玩，客户按小时付费" },
      graph!,
    );
    expect(result.ok).toBe(false);
  });

  it("parses extraction JSON", () => {
    const state = parseExtraction(
      '{"company":"示例公司","reportingLine":"汇报给 CTO","pain":"数据质量差","screeningHard":"本科以上"}',
    );
    expect(state.company).toBe("示例公司");
    expect(state.reportingLine).toBe("汇报给 CTO");
    expect(state.screeningHard).toBe("本科以上");
  });

  it("parses LLM follow-up answers with question or value", () => {
    expect(parseFollowUpAnswer('{"key":"org","question":"汇报给谁？"}')).toEqual({
      key: "org",
      question: "汇报给谁？",
    });
    expect(parseFollowUpAnswer('{"key":"company","value":"示例公司"}')).toEqual({
      key: "company",
      value: "示例公司",
    });
    expect(
      parseFollowUpAnswer(
        '{"key":"org","keys":["org","teamSize"],"question":"组织与团队信息是怎样的？"}',
      ),
    ).toEqual({
      key: "org",
      keys: ["org", "teamSize"],
      question: "组织与团队信息是怎样的？",
    });
  });

  it("parses optimized answer updates", () => {
    expect(
      parseOptimizedAnswer(
        '{"updates":{"company":"示例公司","business":"在线教育"}}',
      ),
    ).toEqual({ company: "示例公司", business: "在线教育" });
  });

  it("normalizes casual and skip answers", () => {
    expect(normalizeAnswer("  汇报给ccc  ")).toBe("汇报给ccc");
    expect(normalizeAnswer("跳过")).toBe("待确认");
    expect(normalizeAnswer("不确定")).toBe("待确认");
  });

  it("builds display messages without internal prompts or extraction JSON", () => {
    const display = buildDisplayMessages([
      { role: "system", content: "内部系统提示" },
      {
        role: "user",
        content:
          "岗位名称：产品运营\n\n用户提供的材料：\nJD 文本\n\n请从材料中提取以下字段并输出 JSON：\n{\"positioning\":\"岗位核心定位\"}\n只输出 JSON。",
      },
      {
        role: "assistant",
        content: '__EXTRACTED__\n{"positioning":"推动增长","org":null}',
      },
      { role: "assistant", content: "组织归属和汇报线是怎样的？" },
      { role: "user", content: "汇报给 CTO" },
    ]);
    expect(display.some((m) => m.content.includes("请从材料中提取"))).toBe(false);
    expect(display.some((m) => m.content.includes("__EXTRACTED__"))).toBe(false);
    expect(display.some((m) => m.role === "system")).toBe(false);
    expect(display.some((m) => m.content.includes("岗位名称：产品运营"))).toBe(true);
    expect(display.some((m) => m.content === "汇报给 CTO")).toBe(true);
  });

  it("asks for the first missing field", () => {
    const missing = firstMissing({ company: "公司", business: "主营业务" });
    expect(missing?.key).toBe("department");
  });

  it("returns full conversation messages in ask and done events", async () => {
    const llm = new FakeLLM([
      extractionOrgMissing,
      followUpReportingLineJson,
      optimizeReply("reportingLine", "汇报给 CTO"),
      genericSectionsContent(),
      businessSectionsContent(),
    ]);
    const first = await runTurn({
      jobName: "产品运营",
      materials: [],
      messages: [],
      llm,
      model: "fake",
    });
    if (first.action !== "ask") throw new Error("expected ask");
    const askEvent = toAskEvent(first);
    expect(askEvent.messages.length).toBeGreaterThan(0);
    expect(askEvent.messages.some((m) => m.content.includes("__EXTRACTED__"))).toBe(true);
    expect(askEvent.displayMessages.some((m) => m.content.includes("__EXTRACTED__"))).toBe(false);
    expect(askEvent.displayMessages.some((m) => m.content.includes("请从材料中提取"))).toBe(false);

    const second = await runTurn({
      jobName: "产品运营",
      materials: [],
      answer: "本科以上",
      answerKey: first.key,
      messages: askEvent.messages,
      llm,
      model: "fake",
    });
    if (second.action !== "generate") throw new Error("expected generate");
    const doneEvent = toDoneEvent(second, "conv-1");
    expect(doneEvent.messages.length).toBeGreaterThan(0);
    expect(doneEvent.content).toContain("positioning");
  });

  it("generates after all required fields are collected", async () => {
    const llm = new FakeLLM([
      extractionAll,
      genericSectionsContent(),
      businessSectionsContent(),
    ]);
    const result = await runTurn({
      jobName: "产品运营",
      materials: [],
      messages: [],
      llm,
      model: "fake",
    });
    expect(result.action).toBe("generate");
    if (result.action === "generate") {
      expect(result.content).toContain("positioning");
    }
  });

  it("applies an answer before asking the next question", async () => {
    const llm = new FakeLLM([
      extractionOrgMissing,
      followUpReportingLineJson,
      optimizeReply("reportingLine", "汇报给 CTO"),
      genericSectionsContent(),
      businessSectionsContent(),
    ]);
    const first = await runTurn({
      jobName: "产品运营",
      materials: [],
      messages: [],
      llm,
      model: "fake",
    });
    expect(first.action).toBe("ask");
    if (first.action !== "ask") return;
    const second = await runTurn({
      jobName: "产品运营",
      materials: [],
      answer: "本科以上",
      answerKey: first.key,
      messages: first.messages,
      llm,
      model: "fake",
    });
    expect(second.action).toBe("generate");
  });

  it("remembers previous answers across multiple turns", async () => {
    const llm = new FakeLLM([
      extractionOrgCompanyMissing,
      followUpReportingLineJson,
      optimizeReply("reportingLine", "汇报给 CTO"),
      followUpCompanyJson,
      genericSectionsContent(),
      businessSectionsContent(),
    ]);
    const first = await runTurn({
      jobName: "产品运营",
      materials: [],
      messages: [],
      llm,
      model: "fake",
    });
    expect(first.action).toBe("ask");
    if (first.action !== "ask") return;
    expect(first.key).toBe("reportingLine");

    const second = await runTurn({
      jobName: "产品运营",
      materials: [],
      answer: "汇报给 CTO",
      answerKey: first.key,
      messages: first.messages,
      llm,
      model: "fake",
    });
    expect(second.action).toBe("ask");
    if (second.action !== "ask") return;
    expect(second.key).toBe("company");

    const third = await runTurn({
      jobName: "产品运营",
      materials: [],
      answer: "跳过",
      answerKey: second.key,
      messages: second.messages,
      llm,
      model: "fake",
    });
    expect(third.action).toBe("generate");
  });

  it("uses the LLM-generated question instead of a fixed question", async () => {
    const llm = new FakeLLM([extractionOrgMissing, followUpReportingLineJson]);
    const result = await runTurn({
      jobName: "产品运营",
      materials: [],
      messages: [],
      llm,
      model: "fake",
    });
    expect(result.action).toBe("ask");
    if (result.action === "ask") {
      expect(result.key).toBe("reportingLine");
      expect(result.question).toBe("组织归属和汇报线具体是什么？");
    }
  });

  it("fills a field automatically when the LLM confirms it from materials", async () => {
    const llm = new FakeLLM([
      extractionOrgMissing,
      JSON.stringify({ key: "reportingLine", value: "汇报给 CTO" }),
      genericSectionsContent(),
      businessSectionsContent(),
    ]);
    const result = await runTurn({
      jobName: "产品运营",
      materials: ["会议记录：增长运营负责人汇报给 CTO"],
      messages: [],
      llm,
      model: "fake",
    });
    expect(result.action).toBe("generate");
  });

  it("finalizes a draft and marks remaining fields as pending", async () => {
    const llm = new FakeLLM([
      extractionOrgCompanyMissing,
      genericSectionsContent(),
      businessSectionsContent(),
    ]);
    const result = await runTurn({
      jobName: "产品运营",
      materials: [],
      messages: [],
      finalize: true,
      llm,
      model: "fake",
    });
    expect(result.action).toBe("generate");
  });

  it("retries invalid generated output before failing", async () => {
    const llm = new FakeLLM([
      extractionAll,
      "not json",
      "not json",
      genericSectionsContent(),
      businessSectionsContent(),
    ]);
    const result = await runTurn({
      jobName: "产品运营",
      materials: [],
      messages: [],
      llm,
      model: "fake",
    });
    expect(result.action).toBe("generate");
    if (result.action === "generate") {
      expect(result.content).toContain("meta");
    }
  });

  it("retries when generated sections are empty", async () => {
    const llm = new FakeLLM([
      extractionAll,
      invalidGenericContent(),
      invalidBusinessContent(),
      genericSectionsContent(),
      businessSectionsContent(),
    ]);
    const result = await runTurn({
      jobName: "产品运营",
      materials: [],
      messages: [],
      llm,
      model: "fake",
    });
    expect(result.action).toBe("generate");
  });
});
