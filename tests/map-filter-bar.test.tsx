import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import MapFilterBar from "@/components/maps/MapFilterBar";

describe("MapFilterBar", () => {
  it("renders search input and status filters", () => {
    const html = renderToStaticMarkup(
      <MapFilterBar
        query="产品"
        status="all"
        onQueryChange={() => {}}
        onStatusChange={() => {}}
      />,
    );
    expect(html).toContain("搜索岗位名称");
    expect(html).toContain("全部");
    expect(html).toContain("待确认");
    expect(html).toContain("已确认");
    expect(html).toContain('class="filter-seg-btn active"');
  });
});
