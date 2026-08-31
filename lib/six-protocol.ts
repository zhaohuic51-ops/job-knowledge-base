export const SIX_PROTOCOL_TITLE = "这份文档是给 AI 看的\"说明书\"";

export const SIX_PROTOCOL_STEPS = [
  {
    title: "确认加载",
    desc: "AI 收到这份文档后，应先输出结构化目录，告诉用户它掌握了哪些信息",
  },
  {
    title: "问答响应",
    desc: "用户提问时，AI 优先从本文档检索答案，并在回答末尾标注信息来源章节",
  },
  {
    title: "简历匹配判断",
    desc: "当用户发送简历要求评估时，AI 只参考 §4（JD + 筛选标准）给出定性结论 + 简要原因，不给具体分数",
  },
  {
    title: "不编造",
    desc: "所有判断必须基于文档明确内容，遇到不确定的明确告知“文档未涉及”",
  },
];

export const SIX_PROTOCOL_USAGE =
  "① 在岗位知识库中编辑并保存岗位最新信息 → ② 导出 HTML 后点击「下载 .md 文档」→ ③ 将文档粘贴到你的 AI 对话中即可。岗位信息有更新时，回到岗位知识库修改保存后重新导出，保持 AI 上下文同步。";
