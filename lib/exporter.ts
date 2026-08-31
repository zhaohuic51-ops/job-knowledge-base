import fs from "node:fs";
import path from "node:path";
import type { MapRecord } from "@/lib/db";
import {
  jobGraphSchema,
  type JobGraph,
  type SectionGraph,
} from "@/lib/schema";
import {
  type EditableSnapshot,
  fieldLabel,
  graphToFields,
  mergeSnapshotFields,
} from "@/lib/editor";
import {
  SIX_PROTOCOL_STEPS,
  SIX_PROTOCOL_TITLE,
  SIX_PROTOCOL_USAGE,
} from "@/lib/six-protocol";

const SECTION_ORDER = ["s1", "s2", "s3", "s4", "s5", "s6"] as const;

const HTML_SECTION_META: Record<
  string,
  { number: string; title: string; desc: string }
> = {
  s1: { number: "§1", title: "岗位全景信息", desc: "行业通用部分 · 岗位定位 / 常规工作内容 / 上下游协作 / 工具环境 / 产出物清单" },
  s2: { number: "§2", title: "岗位链路区分", desc: "相邻岗位区分与上下游协作关系" },
  s3: { number: "§3", title: "公司本岗位详情", desc: "组织归属与汇报 / 业务场景 / 岗位价值与痛点 / 数据基础" },
  s4: { number: "§4", title: "简历筛选标准", desc: "岗位 JD + 筛选标准（硬性 / 软性 / 经验 / 加分）" },
  s5: { number: "§5", title: "信息来源与更新说明", desc: "信息源、使用对象与更新建议" },
  s6: { number: "§6", title: "AI 上下文文档", desc: "复制下方 Markdown，粘贴给你的 AI，AI 即可获得完整岗位上下文" },
};

const FIELD_LABELS: Record<string, string> = {
  industry: "行业领域",
  jobCategory: "岗位类别",
  workMode: "工作方式",
  employmentType: "用工类型",
  settlementMethod: "结算方式",
  positioning: "核心定位",
  orgPosition: "组织位置",
  valueProp: "核心价值主张",
  workGoals: "典型工作目标",
  fixedDuties: "固定职责",
  dailyWork: "日常重复性工作",
  tools: "工具与环境",
  "工具与数据环境": "工具与环境",
  "工具与资源环境": "工具与环境",
  outputs: "产出物清单",
  collaboration: "上下游协作关系",
  org: "组织归属",
  scenario: "核心业务场景",
  pain: "核心痛点",
  screening: "筛选硬性指标",
  businessScenario: "业务场景",
  jobValuePain: "岗位价值与痛点",
  dataBase: "现有数据基础",
  workBaseResources: "现有工作基础与资源环境",
  relatedRoles: "相关岗位区分",
  jdRequirements: "岗位 JD（原始要求）",
  screeningStandards: "筛选标准（内部补充）",
  companyInfo: "公司信息",
  company: "公司名称",
  department: "所属部门",
  teamSize: "团队规模",
  reportingLine: "汇报线",
  companyCulture: "团队文化",
  workTime: "排班要求",
  salary: "薪资待遇",
  salaryRange: "薪资范围",
  benefits: "福利待遇",
  workflow: "工作流程",
  stakeholders: "相关方",
  riskPoints: "风险点",
  hardSkills: "硬性技能",
  softSkills: "软性素质",
  experience: "经验要求",
  certifications: "证书要求",
  additionalRequirements: "加分项",
  sourceNote: "来源说明",
  workLocation: "工作地点",
  prohibitedActions: "禁止行为",
  accountSecurity: "账号安全",
  jobNameProvided: "岗位名称已提供",
  summary: "岗位摘要",
  openQuestions: "待确认问题",
  aiInferred: "AI 推断标记",
  infoSource: "信息来源",
  updateSuggestion: "更新建议",
  disclaimer: "免责声明",
};

const EXTRA_CSS = `
.section-fields { display: flex; flex-direction: column; gap: 12px; margin-top: 14px; }
.field {
  border-left: 3px solid #bfdbfe;
  background: #f8fafc;
  border-radius: 8px;
  padding: 12px 14px;
}
.field-label { font-size: 13px; font-weight: 800; color: #1e40af; margin-bottom: 4px; }
.field-value { font-size: 14px; color: #1f2937; white-space: pre-wrap; }
.field-source { font-size: 12px; color: #9ca3af; margin-top: 6px; }
.field-list { margin: 6px 0 0 18px; font-size: 14px; }
.field-list li { margin-bottom: 4px; }
.field-nested { display: flex; flex-direction: column; gap: 10px; margin-top: 6px; }
.empty { color: #9ca3af; font-size: 13px; }
.md-toolbar { display: flex; gap: 8px; flex-wrap: wrap; margin: 18px 0 10px; }
.md-textarea {
  width: 100%;
  min-height: 280px;
  border: 1px solid #374151;
  border-radius: 10px;
  padding: 14px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  line-height: 1.7;
  resize: vertical;
  background: #111827;
  color: #e5e7eb;
}
.md-stats { display: flex; gap: 18px; margin-top: 8px; font-size: 12px; color: #6b7280; }
`;

function labelFor(key: string): string {
  return FIELD_LABELS[key] ?? key;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function graphToMarkdown(graph: JobGraph): string {
  const lines: string[] = [];
  lines.push("---");
  lines.push(`岗位名称: ${graph.meta.jobName}`);
  lines.push(`公司: ${graph.meta.company ?? ""}`);
  lines.push(`部门: ${graph.meta.department ?? ""}`);
  lines.push("---");
  lines.push("");

  const sectionTitles: Record<string, string> = {
    s1: "§1 岗位全景信息",
    s2: "§2 岗位链路区分",
    s3: "§3 公司本岗位详情",
    s4: "§4 简历筛选标准",
    s5: "§5 信息来源与更新说明",
    s6: "§6 AI 上下文文档",
  };

  for (const [sectionKey, section] of Object.entries(graph.sections)) {
    if (sectionKey === "s6") continue;
    lines.push(`## ${sectionTitles[sectionKey] ?? sectionKey}`);
    lines.push("");
    for (const [key, value] of Object.entries(section.data)) {
      const label = labelFor(key);
      if (typeof value === "string") {
        lines.push(`- **${label}**：${value}`);
      } else if (Array.isArray(value)) {
        lines.push(`**${label}**`);
        for (const item of value) {
          if (typeof item === "string") lines.push(`- ${item}`);
        }
      } else if (value && typeof value === "object" && "text" in value) {
        const field = value as { text: string; source?: string; label?: string };
        const source = field.source ? `（${labelFor(field.source)}）` : "";
        const label = field.label || labelFor(key);
        lines.push(`- **${label}**：${field.text}${source}`);
      }
    }
    lines.push("");
  }
  lines.push("---");
  lines.push("");
  lines.push("# §6 AI 上下文文档（使用说明）");
  lines.push("");
  lines.push(`> ${SIX_PROTOCOL_TITLE}`);
  lines.push("");
  SIX_PROTOCOL_STEPS.forEach((step, index) => {
    lines.push(`${index + 1}. **${step.title}**：${step.desc}`);
  });
  lines.push("");
  lines.push(`> 如何使用：${SIX_PROTOCOL_USAGE}`);
  lines.push("");
  lines.push("---");
  lines.push("**END**");
  return lines.join("\n");
}

export function buildJsonExport(
  graph: JobGraph,
  snapshot?: Record<string, unknown>,
): string {
  return JSON.stringify(
    {
      __meta: {
        exportTime: new Date().toISOString(),
        title: graph.meta.jobName,
        version: "v2.0",
      },
      __graph: graph,
      __snapshot: snapshot ?? null,
    },
    null,
    2,
  );
}

export function jsonToGraph(json: string): JobGraph {
  const parsed = JSON.parse(json) as {
    __graph?: JobGraph;
    __snapshot?: Record<string, unknown>;
    meta?: JobGraph["meta"];
    sections?: JobGraph["sections"];
  };
  const graph = parsed.__graph
    ? jobGraphSchema.parse(parsed.__graph)
    : jobGraphSchema.parse({
        meta: parsed.meta ?? {},
        sections: parsed.sections ?? {},
      });
  if (parsed.__snapshot) {
    return applySnapshotToGraph(graph, parsed.__snapshot as EditableSnapshot);
  }
  return graph;
}

export function applySnapshotToGraph(
  graph: JobGraph,
  snapshot: EditableSnapshot,
): JobGraph {
  const fields = mergeSnapshotFields(graphToFields(graph), snapshot);
  const next: JobGraph = JSON.parse(JSON.stringify(graph));
  for (const sectionKey of Object.keys(next.sections)) {
    next.sections[sectionKey as keyof JobGraph["sections"]].data = {};
  }
  for (const field of fields) {
    const section = next.sections[field.section as keyof JobGraph["sections"]];
    section.data[`field_${field.eid}`] = {
      text: field.text,
      source: field.source ?? "pending",
      label: field.label ?? fieldLabel(field.key),
    };
  }
  return next;
}

function renderGraphValue(key: string, value: unknown): string {
  const explicitLabel =
    value && typeof value === "object" && "label" in value
      ? String((value as { label?: unknown }).label ?? "")
      : "";
  const label = explicitLabel || labelFor(key);
  if (Array.isArray(value)) {
    const items = value
      .map(
        (item) =>
          `<li class="editable-block" contenteditable="true">${escapeHtml(item)}</li>`,
      )
      .join("");
    return `<div class="field"><div class="field-label editable-block" contenteditable="true">${escapeHtml(labelFor(key))}</div><ul class="field-list">${items}</ul></div>`;
  }
  if (value && typeof value === "object") {
    if ("text" in value) {
      const field = value as { text?: unknown; source?: unknown };
      return `<div class="field"><div class="field-label editable-block" contenteditable="true">${escapeHtml(label)}</div><div class="field-value editable-block" contenteditable="true">${escapeHtml(field.text)}</div></div>`;
    }
    const nested = Object.entries(value)
      .map(([nestedKey, nestedValue]) => renderGraphValue(nestedKey, nestedValue))
      .join("");
    return `<div class="field"><div class="field-label editable-block" contenteditable="true">${escapeHtml(labelFor(key))}</div><div class="field-nested">${nested}</div></div>`;
  }
  return `<div class="field"><div class="field-label editable-block" contenteditable="true">${escapeHtml(labelFor(key))}</div><div class="field-value editable-block" contenteditable="true">${escapeHtml(value)}</div></div>`;
}

function renderSection(sectionKey: string, section: SectionGraph): string {
  const isS6 = sectionKey === "s6";
  const meta = HTML_SECTION_META[sectionKey] ?? {
    number: sectionKey,
    title: sectionKey,
    desc: "",
  };
  const fields = isS6
    ? ""
    : Object.entries(section.data)
        .map(([key, value]) => renderGraphValue(key, value))
        .join("");
  const extra = isS6
    ? `
    <div class="md-protocol-box">
      <h4>🤖 ${SIX_PROTOCOL_TITLE}</h4>
      <ol>
        ${SIX_PROTOCOL_STEPS.map(
          (step) =>
            `<li><strong>${step.title}</strong>：${step.desc}</li>`,
        ).join("\n")}
      </ol>
    </div>
    <div class="callout callout-info">
      <div class="callout-icon">🔄</div>
      <div class="callout-body">
        <div class="callout-title editable-block" contenteditable="true">如何使用</div>
        <div class="callout-text">${SIX_PROTOCOL_USAGE}</div>
      </div>
    </div>
    <div class="md-toolbar">
      <button class="toolbar-btn" onclick="copyMarkdown()">复制全文</button>
      <button class="toolbar-btn" onclick="downloadMarkdown()">下载 .md 文件</button>
      <button class="md-copy-btn" onclick="copyMarkdown()" id="mdCopyFloat">📋 复制</button>
    </div>
    <div class="md-textarea-wrap">
      <textarea class="md-textarea" id="mdOutput" spellcheck="false"></textarea>
    </div>
    <div class="md-stats" id="mdStats">
      <span>字数：<strong id="mdCharCount">0</strong></span>
      <span>行数：<strong id="mdLineCount">0</strong></span>
      <span>最后生成：<strong id="mdGenTime">—</strong></span>
    </div>`
    : "";
  return `
  <div class="section" id="${sectionKey}">
    <div class="section-header">
      <div class="section-num" style="background:var(--primary)">${escapeHtml(meta.number)}</div>
      <div>
        <div class="section-title editable-block" contenteditable="true">${escapeHtml(meta.title)}</div>
        <div class="section-desc editable-block" contenteditable="true">${escapeHtml(meta.desc)}</div>
      </div>
    </div>
    <div class="section-source">角色：${escapeHtml(section.role)} · 来源：${escapeHtml(labelFor(section.source))}</div>
    ${isS6 ? "" : `<div class="section-fields">${fields || '<div class="empty">暂无内容</div>'}</div>`}
    ${extra}
  </div>`;
}

function buildContainer(map: MapRecord, graph: JobGraph, markdown: string): string {
  const jobName = graph.meta.jobName || map.job_name;
  const company = graph.meta.company || map.company || "待确认";
  const department = graph.meta.department || map.department || "待确认";
  const today = new Date().toISOString().slice(0, 10);

  const tocHtml = SECTION_ORDER.map((key) => {
    const meta = HTML_SECTION_META[key];
    return `<a class="toc-item" onclick="scrollToSection('${key}')"><span class="toc-num">${escapeHtml(meta.number)}</span>${escapeHtml(meta.title)}</a>`;
  }).join("");

  const sectionsHtml = SECTION_ORDER.map((key) => {
    const section = graph.sections[key];
    return section ? renderSection(key, section) : "";
  }).join("");
  const prefilledSectionsHtml = sectionsHtml.replace(
    '<textarea class="md-textarea" id="mdOutput" spellcheck="false"></textarea>',
    `<textarea class="md-textarea" id="mdOutput" spellcheck="false">${escapeHtml(markdown)}</textarea>`,
  );

  return `<div class="container">

  <div class="hero">
    <div class="hero-content">
      <span class="hero-tag editable-block" contenteditable="true">岗位图谱 v2.0 · 内部资料</span>
      <h1 class="editable-block" contenteditable="true">${escapeHtml(jobName)}</h1>
      <div class="hero-subtitle editable-block" contenteditable="true">${escapeHtml(company)} · ${escapeHtml(department)}</div>
      <div class="hero-meta">
        <span class="hero-meta-item"><span class="icon">🏢</span><span class="editable-block" contenteditable="true"> ${escapeHtml(company)}</span></span>
        <span class="hero-meta-item"><span class="icon">📅</span> 最后更新：${escapeHtml(today)}</span>
        <span class="hero-meta-item"><span class="icon">👤</span><span class="editable-block" contenteditable="true"> 信息源：访谈对象</span></span>
        <span class="hero-meta-item"><span class="icon">🎯</span><span class="editable-block" contenteditable="true"> 使用对象：招聘团队及新实习生</span></span>
      </div>
    </div>
  </div>

  <div class="version-bar" id="versionBar">
    <div class="version-bar-header">
      <span class="version-bar-title">📋 岗位需求版本</span>
      <span class="version-bar-hint">业务方向或招聘需求有调整时，点击「保存并新建版本」保留当前内容，再编辑新方向</span>
      <button class="toolbar-btn primary" onclick="saveAsNewVersion()"><span class="icon">➕</span><span>保存并新建版本</span></button>
    </div>
    <div class="version-list" id="versionList">
      <div class="version-card note">${escapeHtml(jobName)}</div>
    </div>
  </div>

  <div class="section">
    <div class="section-header">
      <div class="section-num" style="background:var(--gray-400)">📑</div>
      <div>
        <div class="section-title editable-block" contenteditable="true">文档目录</div>
        <div class="section-desc editable-block" contenteditable="true">点击跳转到对应章节</div>
      </div>
    </div>
    <div class="toc-grid">
      ${tocHtml}
    </div>
  </div>

  ${prefilledSectionsHtml}

  <div class="footer">
    <div class="footer-warn" editable-block contenteditable="true">🔒 本文档为内部资料，请勿外传</div>
    <div>岗位图谱可视化系统 · ${escapeHtml(company)}招聘团队 · v2.0</div>
  </div>

</div>`;
}

export function buildHtmlExport(
  map: MapRecord,
  graph: JobGraph,
  snapshot?: Record<string, unknown> | null,
): string {
  const effectiveGraph = snapshot
    ? applySnapshotToGraph(graph, snapshot as EditableSnapshot)
    : graph;
  const templatePath = path.resolve(
    process.cwd(),
    "data",
    "templates",
    "export-template.html",
  );
  const template = fs.readFileSync(templatePath, "utf-8");
  const markdown = graphToMarkdown(effectiveGraph);
  const container = buildContainer(map, effectiveGraph, markdown);

  const jobName = effectiveGraph.meta.jobName || map.job_name;
  const company = effectiveGraph.meta.company || map.company || "待确认";
  const safeNamespace = map.namespace.replace(/[^a-zA-Z0-9_]/g, "_");
  const newPubId = `${safeNamespace}_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const version = {
    id: "v1",
    name: map.job_name,
    date: new Date().toISOString(),
    data: { __graph: effectiveGraph },
    _baseData: { __graph: effectiveGraph },
  };
  const embeddedVersionsJson = JSON.stringify([version]).replace(/</g, "\\u003c");
  const embeddedMarkdownJson = JSON.stringify(markdown).replace(/</g, "\\u003c");
  const injectionPayload =
    `var PUBLISH_ID = '${newPubId}';\n` +
    `var EMBEDDED_VERSIONS = ${embeddedVersionsJson};\n` +
    `var EMBEDDED_CURRENT_ID = 'v1';\n` +
    `var EMBEDDED_MARKDOWN = ${embeddedMarkdownJson};\n` +
    "/* %%VERSION_INJECTION%% */";

  let html = template.replace(
    /var PUBLISH_ID = '[^']*';[\s\S]*?\/\*\s*%%VERSION_INJECTION%%\s*\*\//,
    injectionPayload,
  );
  if (!html.includes("EMBEDDED_VERSIONS")) {
    html = html.replace(
      /var PUBLISH_ID = '[^']*'/,
      `$&\n${injectionPayload}`,
    );
  }

  const containerStart = html.indexOf('<div class="container">');
  const scriptStart = html.indexOf("<script>", containerStart);
  if (containerStart >= 0 && scriptStart > containerStart) {
    html = html.slice(0, containerStart) + container + "\n\n" + html.slice(scriptStart);
  }

  html = html.replace("</head>", `<style>${EXTRA_CSS}</style></head>`);

  const overrideScript = `<script>
var keepToolbar = ['打印', '复制全文', '下载 .md 文件'];
document.querySelectorAll('.toolbar-btn').forEach(function(btn) {
  var visible = keepToolbar.some(function(key) {
    return btn.textContent.indexOf(key) >= 0;
  });
  if (!visible) btn.style.display = 'none';
});
var editBanner = document.getElementById('editBanner');
if (editBanner) editBanner.style.display = 'none';
var versionBar = document.getElementById('versionBar');
if (versionBar) versionBar.style.display = 'none';
[].forEach.call(document.querySelectorAll('div'), function(el) {
  var t = el.textContent || '';
  if (t.indexOf('提示：点击工具栏"开启编辑"') >= 0 && t.length < 160) {
    el.style.display = 'none';
  }
});
</script>`;
  html = html.replace("</body>", `${overrideScript}\n</body>`);

  return html
    .split("{{岗位名称}}").join(jobName)
    .split("{{公司名称}}").join(company)
    .split("{{公司简称}}").join(company)
    .split("{{所属部门}}").join(graph.meta.department || map.department || "部门")
    .split("{{job_namespace}}").join(safeNamespace);
}
