import { describe, expect, it } from "vitest";
import { needsAnswerRecheck, missingQuestionNumbers } from "@/lib/answer-check";
import {
  isFragmentQuestion,
  resolveFragmentQuestion,
  buildRetrievalText,
} from "@/lib/chat-memory";
import { buildDutySummary } from "@/lib/duty-summary";
import {
  extractPeopleFromContexts,
  idsContainingPeople,
  peopleMentionedInSearch,
} from "@/lib/entity-search";
import { findExplicitContextIds } from "@/lib/entity-resolution";
import {
  buildFieldSummary,
  detectFieldFilterMode,
  extractFieldKeys,
} from "@/lib/field-summary";
import { companySectionsMarkdown, industrySectionsMarkdown } from "@/lib/graph-content";
import { buildJobInventory } from "@/lib/knowledge-summary";
import {
  classifyQuestionMode,
  qualifiedJobName,
  type LibraryContext,
} from "@/lib/library-retrieval";
import type { JobGraph } from "@/lib/schema";
import { ensureSourceLine, stripInvalidSources } from "@/lib/source-check";

function baseGraph(): JobGraph {
  return {
    meta: { jobName: "原神代肝", company: "666", department: "代肝部" },
    sections: {
      s1: {
        role: "industry",
        source: "template",
        data: { 岗位定位: { 核心定位: "代玩家完成原神日常任务。" } },
      },
      s2: {
        role: "chain",
        source: "ai_inferred",
        data: { 岗位区分: "代肝以重复性日常任务为主，代练偏高高难内容。" },
      },
      s3: {
        role: "company",
        source: "interview",
        data: {
          公司名称: "666",
          组织归属与汇报关系: "代肝直接听大B安排，大B再向ccc汇报",
          业务场景: "客户没时间玩游戏，委托代肝完成每日委托。",
          岗位价值与痛点: "价值是保障订单交付；痛点是不稳定、旺季缺人。",
          现有工作基础与资源环境: "客户微信群、排班表。",
        },
      },
      s4: {
        role: "screening",
        source: "mixed",
        data: {
          "岗位JD（原始要求）":
            "岗位职责：\n1. 按排班上号完成每日委托。\n任职要求：熟悉当前版本。",
          "筛选标准（内部补充）": {
            硬性指标: ["账号练度高"],
            软性素质: ["责任心强"],
          },
        },
      },
      s5: {
        role: "source_info",
        source: "user_input",
        data: {
          信息来源: "岗位 JD 与需求会议转录",
          更新建议: "建议补充具体薪资标准",
          免责声明: "本信息基于用户材料整理",
        },
      },
      s6: {
        role: "ai_context",
        source: "generated",
        data: {},
      },
    },
  };
}

function withMeta(
  graph: JobGraph,
  meta: Partial<JobGraph["meta"]>,
): JobGraph {
  return { ...graph, meta: { ...graph.meta, ...meta } };
}

function withSalary(graph: JobGraph, salary: string): JobGraph {
  return {
    ...graph,
    sections: {
      ...graph.sections,
      s3: {
        ...graph.sections.s3,
        data: { ...graph.sections.s3.data, 薪资待遇: salary },
      },
    },
  };
}

function context(id: string, graph: JobGraph): LibraryContext {
  return {
    id,
    name: graph.meta.jobName,
    markdown: companySectionsMarkdown(graph),
    referenceMarkdown: industrySectionsMarkdown(graph),
    graph,
    versionId: `v-${id}`,
  };
}

describe("AI 问答回归用例集", () => {
  it("数量问题：识别为 broad 并直接给出岗位清单", () => {
    const contexts = [
      context("a", baseGraph()),
      context("b", withMeta(baseGraph(), { jobName: "直播运营" })),
    ];
    expect(classifyQuestionMode("岗位库里一共有多少个岗位")).toBe("broad");
    const inventory = buildJobInventory(contexts);
    expect(inventory).toContain("共 2 个岗位");
    expect(inventory).toContain("原神代肝");
    expect(inventory).toContain("直播运营");
  });

  it("同名岗位：按公司/部门区分，不被混为一个岗位", () => {
    const a = context("a", baseGraph());
    const b = context(
      "b",
      withMeta(baseGraph(), { company: "A公司", department: "电竞部" }),
    );
    expect(qualifiedJobName(a)).not.toBe(qualifiedJobName(b));
    expect(qualifiedJobName(a)).toContain("666");
    expect(qualifiedJobName(b)).toContain("A公司");
    const ids = findExplicitContextIds("原神代肝的薪资是多少", [a, b]);
    expect(ids).toContain(a.id);
    expect(ids).toContain(b.id);
  });

  it("省略追问：识别片段并回看上一轮对象", () => {
    const history = [
      { role: "user" as const, content: "原神代肝是做什么的？" },
      { role: "assistant" as const, content: "原神代肝负责每日委托。" },
    ];
    expect(isFragmentQuestion("的薪资呢")).toBe(true);
    expect(resolveFragmentQuestion("的薪资呢", history)).toContain("原神代肝");
    expect(
      buildRetrievalText("那薪资呢", history, {
        names: ["原神代肝"],
        people: [],
        entities: [],
      }),
    ).toContain("原神代肝是做什么的？");
  });

  it("人员问题：命中库内人员，禁止用未找到替代", () => {
    const graph = baseGraph();
    const people = extractPeopleFromContexts([context("a", graph)]);
    expect(people).toContain("大B");
    expect(people).toContain("ccc");
    const mentioned = peopleMentionedInSearch("大B是谁", people);
    expect(mentioned).toContain("大B");
    expect(idsContainingPeople([context("a", graph)], mentioned)).toContain("a");
  });

  it("薪资问题：字段级摘要命中已记录薪资", () => {
    const ctx = context("a", withSalary(baseGraph(), "按单结算 / 周结 / 月结"));
    expect(extractFieldKeys("原神代肝薪资多少")).toContain("薪资/结算");
    const summary = buildFieldSummary(
      [ctx],
      "薪资/结算",
      detectFieldFilterMode("原神代肝薪资多少"),
    );
    expect(summary).toContain("按单结算");
  });

  it("职责问题：只从 JD 取职责，不拿岗位名凑数", () => {
    const ctx = context("a", baseGraph());
    const summary = buildDutySummary([ctx], "all");
    expect(summary).toContain("按排班上号完成每日委托");
    expect(summary).not.toContain("待完善");
  });

  it("反问循环：多问题缺编号要重答，否定回答命中上下文要复查", () => {
    expect(
      missingQuestionNumbers(["岗位有几个？", "哪个适合？"], "1. 共 2 个岗位"),
    ).toEqual([2]);
    expect(
      needsAnswerRecheck({
        answer: "岗位库中没有原神代肝这个岗位",
        keywords: ["原神代肝"],
        context: "原神代肝：负责每日委托",
      }),
    ).toBe(true);
  });

  it("来源校验：无效来源被剔除，有效来源被保留", () => {
    const ctx = context("a", baseGraph());
    const invalid = stripInvalidSources(
      "原神代肝负责每日委托。\n信息来源：不存在的岗位",
      [ctx],
    );
    expect(invalid).not.toContain("信息来源");
    const withSource = ensureSourceLine("原神代肝负责每日委托。", [ctx]);
    expect(withSource).toContain("信息来源：原神代肝");
  });
});
