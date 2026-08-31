import { describe, expect, it } from "vitest";
import {
  normalizeEditableData,
  normalizeVersion,
  remapLegacyData,
  sanitizeEditableHtml,
  stripDeleteButtons,
} from "@/lib/interop";

describe("interop", () => {
  it("normalizes editable entries from string and object", () => {
    const data = normalizeEditableData({
      e0: { html: "<b>核心定位</b>", text: "核心定位" },
      e1: "纯文本",
    });
    expect(data.e0.html).toBe("<b>核心定位</b>");
    expect(data.e1.text).toBe("纯文本");
  });

  it("remaps legacy edit_N keys using eid order", () => {
    const result = remapLegacyData(
      {
        edit_0: { html: "<b>a</b>", text: "a" },
        edit_1: "b",
      },
      ["e0", "e1", "e2"],
    );
    expect(result.e0.html).toBe("<b>a</b>");
    expect(result.e1.text).toBe("b");
    expect(result.e2).toBeUndefined();
  });

  it("normalizes versions and fills base data", () => {
    const version = normalizeVersion({
      id: "v1",
      name: "产品运营",
      date: "",
      data: { e0: { html: "x", text: "x" } },
    });
    expect(version.date).toBeTruthy();
    expect(version.baseData.e0.text).toBe("x");
  });

  it("strips del-btn buttons from captured html", () => {
    const html =
      '<div class="info-card"><button class="del-btn del-btn--top-right" onclick="removeCard(this)">×</button><div class="card-text">内容</div></div>';
    expect(stripDeleteButtons(html)).not.toContain("del-btn");
    expect(stripDeleteButtons(html)).toContain("card-text");
  });

  it("sanitizes contenteditable artifacts", () => {
    const html = '<span></span><div></div><br><br>文本';
    expect(sanitizeEditableHtml(html)).toBe("文本");
  });
});
