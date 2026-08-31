import { expect, test } from "@playwright/test";

function graphJson(jobName: string) {
  return JSON.stringify({
    meta: { jobName, company: "示例公司", department: "增长运营部门" },
    sections: {
      s1: { role: "industry", source: "template", data: { positioning: { text: "推动增长", source: "material" } } },
      s2: { role: "company", source: "interview", data: { org: { text: "汇报给 CTO", source: "material" } } },
      s3: {
        role: "chain",
        source: "ai_inferred",
        data: {
          chain: ["商业分析", "产品运营"],
          salary: { text: "按单结算", source: "material" },
        },
      },
      s4: { role: "screening", source: "mixed", data: { screening: { text: "本科以上", source: "pending" } } },
      s5: { role: "source_info", source: "user_input", data: { infoSource: "访谈" } },
      s6: { role: "ai_context", source: "generated", data: { context: "上下文" } },
    },
  });
}

async function registerAccount(page: import("@playwright/test").Page) {
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  await page.goto("/register", { waitUntil: "networkidle" });
  await page.getByPlaceholder("账号名称").fill(`e2e${suffix}`);
  await page.getByPlaceholder("密码（至少6位）").fill("pass123");
  await page.getByRole("button", { name: "创建账号" }).click();
  await page.waitForURL("/");
}

test("full flow: create, edit, export", async ({ page }) => {
  await registerAccount(page);
  const jobName = `E2E 产品运营 ${Date.now()}`;
  let chatCalls = 0;
  let optimizeCalls = 0;

  await page.route("**/api/chat", async (route) => {
    chatCalls += 1;
    if (chatCalls === 1) {
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: `data: ${JSON.stringify({
          type: "ask",
          key: "org",
          question: "组织归属和汇报线是怎样的？",
          messages: [
            { role: "system", content: "你是资深招聘需求分析师" },
            {
              role: "user",
              content:
                `岗位名称：${jobName}\n\n用户提供的材料：\nJD 文本\n\n` +
                '请从材料中提取以下字段并输出 JSON：\n{"positioning":"岗位核心定位"}',
            },
            {
              role: "assistant",
              content:
                '__EXTRACTED__\n{"positioning":"推动增长","org":null,"scenario":"B 转 C","pain":"数据质量差","screening":"本科以上"}',
            },
            { role: "assistant", content: "组织归属和汇报线是怎样的？" },
          ],
          displayMessages: [
            { role: "user", content: `岗位名称：${jobName}\n已提供材料：JD 文本` },
            { role: "assistant", content: "组织归属和汇报线是怎样的？" },
          ],
        })}\n\n`,
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      body: `data: ${JSON.stringify({
        type: "done",
        conversationId: "e2e-conv",
        content: graphJson(jobName),
      })}\n\n`,
    });
  });

  await page.route("**/api/optimize", async (route) => {
    optimizeCalls += 1;
    if (optimizeCalls === 3) {
      await route.fulfill({
        status: 402,
        contentType: "application/json",
        body: JSON.stringify({
          error: "模型余额不足，请检查 Key 或联系管理员",
        }),
      });
      return;
    }
    const body = route.request().postDataJSON() as {
      fields?: Array<{ eid: string; text: string }>;
    };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        fields: (body.fields ?? []).map((field) => ({
          eid: field.eid,
          text: `${field.text}（优化版）`,
        })),
      }),
    });
  });

  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator(".page-title")).toHaveText("岗位列表", { timeout: 15_000 });
  await page.locator(".nav-item").filter({ hasText: "新建岗位" }).click();
  await expect(page.locator(".nav-item.active")).toHaveText("新建岗位");
  await page.getByPlaceholder("请输入岗位名称，如：产品运营").fill(jobName);
  await page.getByRole("button", { name: "开始生成" }).click();

  await expect(page.getByPlaceholder("回答这个问题，或点击右侧跳过")).toBeVisible();
  await expect(page.getByRole("button", { name: "跳过" })).toBeVisible();
  await expect(page.getByRole("button", { name: "先生成草稿" })).toBeVisible();
  await expect(page.locator("body")).toContainText("信息收集进度");
  await expect(page.locator("body")).not.toContainText("请从材料中提取");
  await expect(page.locator("body")).not.toContainText("__EXTRACTED__");
  await page.getByPlaceholder("回答这个问题，或点击右侧跳过").fill("汇报给 CTO");
  await page.getByRole("button", { name: "发送" }).click();

  await page.waitForURL(/\/maps\//);
  await expect(page.locator("[data-eid]").first()).toBeVisible();
  await expect(page.getByText('这份文档是给 AI 看的"说明书"')).not.toBeVisible();

  const firstEditable = page.locator("[data-eid][contenteditable]").first();
  await firstEditable.click();
  await firstEditable.evaluate((el, text) => {
    el.textContent = text;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, "E2E 新定位内容");
  await page.getByRole("button", { name: "立即保存" }).click();
  await expect(page.getByText(/上次保存/)).toBeVisible();

  await expect(page.getByRole("button", { name: "AI 润色" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "一键AI润色" })).toBeVisible();
  await page.locator("[data-optimize-group=s3]").click();
  await expect(page.getByText("AI 润色结果（1 项）")).toBeVisible();
  await expect(page.getByText("原文：商业分析")).toBeVisible();
  await expect(page.getByText("修改后：商业分析")).toBeVisible();
  await page.getByRole("button", { name: "完成" }).click();
  await expect(page.getByText("还有 1 项未操作")).toBeVisible();
  await page.getByRole("button", { name: "全部更改" }).click();
  await expect(page.getByText("已全部处理")).toBeVisible();
  await expect(page.getByText("已采用修改")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "完成" })).toBeVisible();
  await page.getByRole("button", { name: "完成" }).click();
  await expect(page.getByText("AI 润色结果（1 项）")).not.toBeVisible();

  await page.locator("[data-optimize-field]").first().click();
  await expect(page.getByText("AI 润色结果（1 项）")).toBeVisible();
  await expect(page.getByText(/原文：商业分析/)).toBeVisible();
  await page.getByRole("button", { name: "取消更改" }).click();
  await expect(page.getByText("已保留原文")).toBeVisible();
  await expect(page.getByRole("button", { name: "完成" })).toBeVisible();
  await page.getByRole("button", { name: "完成" }).click();
  await expect(page.getByText("AI 润色结果（1 项）")).not.toBeVisible();

  await page.locator("[data-optimize-field]").last().click();
  await expect(
    page.getByText("AI 润色失败：模型余额不足，请检查 Key 或联系管理员"),
  ).toBeVisible();

  const mapId = page.url().split("/maps/")[1];

  const htmlResponse = await page.request.get(`/api/export?mapId=${mapId}&format=html`);
  expect(htmlResponse.ok()).toBeTruthy();
  const html = await htmlResponse.text();
  expect(html).toContain("EMBEDDED_VERSIONS");
  expect(html).toContain("%%VERSION_INJECTION%%");
  expect(html).toContain(jobName);
  expect(html).not.toContain("推动增长");
  expect(html).toContain("E2E 新定位内容");
  expect(html).not.toContain(
    '<h1 class="editable-block" contenteditable="true">数据分析师</h1>',
  );
  expect(html).toContain("开启编辑");
  expect(html).toContain("md-protocol-box");
  expect(html).toContain('这份文档是给 AI 看的"说明书"');

  const mdResponse = await page.request.get(`/api/export?mapId=${mapId}&format=md`);
  expect(mdResponse.ok()).toBeTruthy();
  const md = await mdResponse.text();
  expect(md).toContain(jobName);
  expect(md).toContain("E2E 新定位内容");
  expect(md).not.toContain("推动增长");
  expect(md).toContain("§6 AI 上下文文档（使用说明）");
  expect(md).toContain("确认加载");

  await page.request.delete(`/api/maps/${mapId}?permanent=1`);
});

test("shows friendly not-found for missing map", async ({ page }) => {
  await registerAccount(page);
  await page.goto("/maps/not-exist", { waitUntil: "networkidle" });
  await expect(page.getByText("岗位不存在或已删除")).toBeVisible();
  await expect(page.getByRole("link", { name: "返回岗位列表" })).toBeVisible();
});

test("library chat answers from mocked context", async ({ page }) => {
  await registerAccount(page);
  await page.route("**/api/library-chat", async (route) => {
    const body = route.request().postDataJSON() as { question?: string };
    expect(body.question).toBe("哪些岗位需要 SQL？");
    await route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      body:
        `data: ${JSON.stringify({ type: "reset" })}\n\n` +
        `data: ${JSON.stringify({
          type: "delta",
          content: "需要 SQL 的岗位是数据分析。",
        })}\n\n` +
        `data: ${JSON.stringify({
          type: "done",
          content: "需要 SQL 的岗位是数据分析。",
        })}\n\n`,
    });
  });
  await page.goto("/chat", { waitUntil: "networkidle" });
  await expect(page.locator(".nav-item.active")).toHaveText("AI对话");
  await page.getByPlaceholder("随心输入").fill("哪些岗位需要 SQL？");
  await page.getByRole("button", { name: "发送" }).click();
  await expect(page.getByText("需要 SQL 的岗位是数据分析。")).toBeVisible();
  await page.getByRole("link", { name: "岗位列表" }).click();
  await expect(page.locator(".page-title")).toHaveText("岗位列表");
  await page.getByRole("link", { name: "AI对话" }).click();
  await expect(page.getByText("需要 SQL 的岗位是数据分析。")).toBeVisible();
});
