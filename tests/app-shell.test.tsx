import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AppShell from "@/components/layout/AppShell";

vi.mock("next/navigation", () => ({
  usePathname: () => "/new",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

describe("AppShell", () => {
  it("renders navigation, topbar and content", () => {
    const html = renderToStaticMarkup(
      <AppShell>
        <div id="content">content-marker</div>
      </AppShell>,
    );
    expect(html).toContain("岗位知识库");
    expect(html).toContain("AI对话");
    expect(html).toContain("岗位列表");
    expect(html).toContain("新建岗位");
    expect(html).toContain("导出互通");
    expect(html).toContain("回收站");
    expect(html).toContain("设置");
    expect(html).toContain("content-marker");
    expect(html).not.toContain("meter-fill");
    expect(html).not.toContain("class=\"tab\"");
    expect(html).not.toContain("编辑模式");
  });

  it("highlights the active nav item and tab", () => {
    const html = renderToStaticMarkup(
      <AppShell>
        <div />
      </AppShell>,
    );
    expect(html).toContain('class="nav-item active"');
    expect(html).toContain("新建岗位");
  });
});
