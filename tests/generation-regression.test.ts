import { describe, expect, it } from "vitest";
import { auditGeneratedGraph } from "@/lib/audit";
import { runTurn } from "@/lib/chat";
import type { ChatLLM } from "@/lib/llm";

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
    meta: {
      jobName: "原神代肝",
      company: "666",
      department: "代肝部",
    },
    sections: {
      s1: {
        role: "industry",
        source: "template",
        data: {
          岗位定位: { text: "代玩家完成原神日常任务。", source: "template" },
          常规工作内容: { text: "每日委托、清体力。", source: "template" },
          上下游协作关系: { text: "客户下单，代肝执行。", source: "template" },
          工具与环境: { text: "原神账号、微信。", source: "template" },
          产出物清单: { text: "每日交付截图。", source: "template" },
        },
      },
      s2: {
        role: "chain",
        source: "ai_inferred",
        data: { 岗位区分: { text: "与代练、陪玩区分。", source: "ai_inferred" } },
      },
      s3: {
        role: "company",
        source: "interview",
        data: {
          公司名称: { text: "666", source: "material" },
          主营业务: { text: "各种游戏代肝", source: "material" },
          所属部门: { text: "代肝部", source: "material" },
          组织归属与汇报关系: {
            text: "代肝直接听大B安排，大B向上对接业务方负责人",
            source: "material",
          },
          团队规模: { text: "先招一两个", source: "material" },
          团队组成: {
            text: "目前团队共三人，一人负责接单和客服，两人负责代肝",
            source: "material",
          },
          团队管理风格: {
            text: "大B负责排单和验收，管理直接",
            source: "material",
          },
          业务场景: {
            text: "客户没时间玩游戏，委托代肝完成每日任务。",
            source: "material",
          },
          招聘原因: {
            text: "订单量增多，需要增加人手",
            source: "material",
          },
          岗位价值与痛点: {
            text: "保障订单交付；痛点是质量不稳定、旺季人手不足。",
            source: "material",
          },
          时间分配: {
            text: "晚上7点到12点及周末全天排班",
            source: "material",
          },
          岗位挑战: {
            text: "账号安全风险",
            source: "material",
          },
          现有工作基础与资源环境: {
            text: "客户微信群、排班表、原神账号、微信、截图工具",
            source: "material",
          },
          上下游协作: {
            text: "与接单客服协作，向大B汇报",
            source: "material",
          },
          薪资待遇: {
            text: "按单结算 / 周结 / 月结",
            source: "material",
          },
        },
      },
      s4: {
        role: "screening",
        source: "mixed",
        data: {
          "岗位JD（原始要求）": {
            text: "岗位名称：原神代肝（兼职/全职）\n岗位职责：1. 按排班上号完成每日委托。",
            source: "material",
          },
          "筛选标准（内部补充）": {
            text: "硬性指标：账号练度高、熟悉当前版本深渊环境和主流配队；软性素质：责任心强，不拖单、不擅自消耗客户资源；经验要求：有代肝、陪玩或资深原神玩家经验者优先；加分项：有深渊高排名、能提供新版本测试反馈。",
            source: "material",
          },
        },
      },
      s5: {
        role: "source_info",
        source: "user_input",
        data: {
          信息来源: { text: "JD 与会议转录", source: "material" },
          更新建议: { text: "补充薪资标准", source: "material" },
          免责声明: { text: "以用户材料为准", source: "material" },
        },
      },
      s6: {
        role: "ai_context",
        source: "generated",
        data: {},
      },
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

function invalidBusinessContent() {
  return JSON.stringify({
    sections: {
      s3: { role: "company", source: "interview", data: {} },
      s4: { role: "screening", source: "mixed", data: {} },
      s5: { role: "source_info", source: "user_input", data: {} },
    },
  });
}

const extraction = JSON.stringify({
  company: "666",
  department: null,
  business: null,
  reportingLine: "代肝直接听大B安排，大B向上对接业务方负责人",
  teamSize: "先招一两个",
  teamComposition: "目前团队共三人，一人负责接单和客服，两人负责代肝",
  managementStyle: "大B负责排单和验收，管理直接",
  businessScenario: "客户没时间玩游戏，委托代肝完成每日任务",
  whyHire: "订单量增多，需要增加人手",
  pain: "质量不稳定、旺季人手不足",
  timeAllocation: "晚上7点到12点及周末全天排班",
  challenge: "账号安全风险",
  workBaseResources: "客户微信群、排班表、原神账号、微信、截图工具",
  collaboration: "与接单客服协作，向大B汇报",
  screeningHard: "账号练度高、熟悉当前版本深渊环境和主流配队",
  screeningSoft: "责任心强，不拖单、不擅自消耗客户资源",
  screeningExperience: "有代肝、陪玩或资深原神玩家经验者优先",
  screeningBonus: "有深渊高排名、能提供新版本测试反馈",
  salary: "按单结算 / 周结 / 月结",
  infoSource: "本次会议转录及业务方提供的JD",
  updateSuggestion: "建议补充具体薪资标准",
  disclaimer: "以业务方描述为准",
  jdText: "岗位名称：原神代肝（兼职/全职）\n岗位职责：1. 按排班上号完成每日委托。",
});

const extractionAll = JSON.stringify({
  ...JSON.parse(extraction),
  department: "代肝部",
  business: "各种游戏代肝",
});

function optimizeReply(key: string, value: string) {
  return JSON.stringify({ updates: { [key]: value } });
}

const materials = [
  "岗位 JD\n岗位名称：原神代肝（兼职/全职）\n岗位职责：1. 按排班上号完成每日委托。",
  "业务方：我们这个岗位主要给客户代肝，客户没时间玩。",
];

describe("新建岗位生成链路回归", () => {
  it("材料提取 → 追问部门/业务 → 生成完整六大章节", async () => {
    const llm = new FakeLLM([
      extraction,
      JSON.stringify({ key: "department", question: "这个岗位归属哪个部门？" }),
      optimizeReply("department", "代肝部"),
      JSON.stringify({ key: "business", question: "公司主营业务是什么？" }),
      optimizeReply("business", "各种游戏代肝"),
      genericSectionsContent(),
      businessSectionsContent(),
    ]);
    const first = await runTurn({
      jobName: "原神代肝",
      materials,
      messages: [],
      llm,
      model: "fake",
    });
    expect(first.action).toBe("ask");
    if (first.action !== "ask") return;
    expect(first.key).toBe("department");

    const second = await runTurn({
      jobName: "原神代肝",
      materials,
      answer: "代肝部",
      answerKey: first.key,
      messages: first.messages,
      llm,
      model: "fake",
    });
    expect(second.action).toBe("ask");
    if (second.action !== "ask") return;
    expect(second.key).toBe("business");

    const third = await runTurn({
      jobName: "原神代肝",
      materials,
      answer: "各种游戏代肝",
      answerKey: second.key,
      messages: second.messages,
      llm,
      model: "fake",
    });
    expect(third.action).toBe("generate");
    if (third.action !== "generate") return;
    const graph = JSON.parse(third.content) as {
      meta: { jobName: string };
      sections: Record<string, { data: Record<string, unknown> }>;
    };
    expect(graph.meta.jobName).toBe("原神代肝");
    expect(Object.keys(graph.sections)).toEqual([
      "s1",
      "s2",
      "s3",
      "s4",
      "s5",
      "s6",
    ]);
    expect(Object.keys(graph.sections.s1.data).length).toBeGreaterThanOrEqual(5);
    expect(Object.keys(graph.sections.s3.data).length).toBeGreaterThanOrEqual(4);
    expect(Object.keys(graph.sections.s4.data).length).toBeGreaterThanOrEqual(2);
  });

  it("生成结果通过真实性校验：JD 原样保留、无 true/false 占位", async () => {
    const llm = new FakeLLM([
      extractionAll,
      genericSectionsContent(),
      businessSectionsContent(),
    ]);
    const result = await runTurn({
      jobName: "原神代肝",
      materials,
      messages: [],
      llm,
      model: "fake",
    });
    expect(result.action).toBe("generate");
    if (result.action !== "generate") return;
    const audit = auditGeneratedGraph(JSON.parse(result.content), materials);
    expect(audit.ok).toBe(true);
  });

  it("业务章节缺少字段时自动重试并最终成功", async () => {
    const llm = new FakeLLM([
      extractionAll,
      genericSectionsContent(),
      invalidBusinessContent(),
      genericSectionsContent(),
      businessSectionsContent(),
    ]);
    const result = await runTurn({
      jobName: "原神代肝",
      materials,
      messages: [],
      llm,
      model: "fake",
    });
    expect(result.action).toBe("generate");
  });
});
