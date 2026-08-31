import fs from "node:fs";
import path from "node:path";
import type { ChatLLM } from "@/lib/llm";
import { jobGraphSchema, type JobGraph } from "@/lib/schema";
import type { ChatMessage } from "@/lib/prompts";

export class GraphGenerationError extends Error {
  constructor(
    message = "graph generation failed",
    public reason:
      | "invalid_json"
      | "missing_fields"
      | "audit_failed"
      | "unknown" = "unknown",
  ) {
    super(message);
    this.name = "GraphGenerationError";
  }
}

export interface TemplateGraph {
  sequence: string;
  role: string;
  source: string;
  data: Record<string, unknown>;
}

export function loadTemplate(sequence: string): TemplateGraph | null {
  const file = path.join(process.cwd(), "data", "templates", `${sequence}.json`);
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8")) as TemplateGraph;
  } catch {
    return null;
  }
}

export function parseGraph(content: string): JobGraph {
  const cleaned = content
    .replace(/^```json\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const parsed = JSON.parse(cleaned) as unknown;
  return jobGraphSchema.parse(parsed);
}

export function buildGraphPrompt(input: {
  jobName: string;
  company: string;
  department: string;
  sequence: string;
  collected: Record<string, string>;
}): ChatMessage[] {
  const template = loadTemplate(input.sequence);
  return [
    {
      role: "system",
      content:
        "你是资深招聘需求分析师。只整理用户提供的信息，不编造公司内部信息；" +
        "AI 推断内容必须标为 ai_inferred，缺失内容标为 pending。只输出 JSON。",
    },
    {
      role: "user",
      content:
        `岗位名称：${input.jobName}\n` +
        `公司：${input.company || "待确认"}\n` +
        `部门：${input.department || "待确认"}\n` +
        `序列模板：${template ? JSON.stringify(template.data) : "无匹配模板，自行按行业常识生成"}\n\n` +
        `已收集信息：\n${Object.entries(input.collected)
          .filter(([, value]) => value)
          .map(([key, value]) => `${key}：${value}`)
          .join("\n")}\n\n` +
        `请输出符合以下结构的六大章节 JSON：\n` +
        `{"meta":{"jobName":"...","company":"...","department":"..."},"sections":{"s1":{"role":"industry","source":"template","data":{}},"s2":{"role":"chain","source":"ai_inferred","data":{}},"s3":{"role":"company","source":"interview","data":{}},"s4":{"role":"screening","source":"mixed","data":{}},"s5":{"role":"source_info","source":"user_input","data":{}},"s6":{"role":"ai_context","source":"generated","data":{}}}}\n` +
        `章节要求：\n` +
        `§1 岗位全景信息（行业通用部分）：岗位定位 / 常规工作内容（固定职责 + 日常底色）/ 上下游协作关系 / 工具与环境 / 产出物清单。\n` +
        `§2 岗位链路区分：写清相邻岗位区分与上下游协作关系。\n` +
        `§3 公司本岗位详情：组织归属与汇报关系 / 业务场景 / 岗位价值与痛点 / 现有工作基础与资源环境，只使用用户提供的信息。\n` +
        `§4 简历筛选标准：岗位 JD（原始要求，必须原样复制用户提供的 JD，不总结不改写）+ 筛选标准（内部补充）。\n` +
        `§5 信息来源与更新说明：固定为信息来源 / 更新建议 / 免责声明。\n` +
        `每个字段尽量带 source 标记。`,
    },
  ];
}

export async function generateGraph(input: {
  jobName: string;
  company: string;
  department: string;
  sequence: string;
  collected: Record<string, string>;
  llm: ChatLLM;
  model: string;
}): Promise<{ graph: JobGraph; content: string }> {
  const messages = buildGraphPrompt(input);
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const content = await input.llm.streamText({
      messages,
      model: input.model,
    });
    try {
      const graph = parseGraph(content);
      return { graph: ensureSourceMarkers(graph), content };
    } catch (error) {
      lastError = error;
    }
  }
  throw new GraphGenerationError(
    lastError instanceof Error ? lastError.message : "invalid graph",
  );
}

export function ensureSourceMarkers(graph: JobGraph): JobGraph {
  const copy: JobGraph = JSON.parse(JSON.stringify(graph));
  for (const section of Object.values(copy.sections)) {
    for (const value of Object.values(section.data)) {
      if (
        value &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        "text" in value &&
        !("source" in value)
      ) {
        (value as { source: string }).source = "pending";
      }
    }
  }
  return copy;
}

export function countSources(graph: JobGraph): {
  material: number;
  aiInferred: number;
  pending: number;
} {
  const counts = { material: 0, aiInferred: 0, pending: 0 };
  for (const section of Object.values(graph.sections)) {
    for (const value of Object.values(section.data)) {
      if (value && typeof value === "object" && "source" in value) {
        const source = (value as { source: string }).source;
        if (source === "material") counts.material += 1;
        if (source === "ai_inferred") counts.aiInferred += 1;
        if (source === "pending") counts.pending += 1;
      }
    }
  }
  return counts;
}
