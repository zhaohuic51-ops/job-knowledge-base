export function isLikelyTruncated(
  text: string,
  minLength = 24,
): boolean {
  const value = text.trim();
  if (!value || value.length < minLength) return false;
  if (/^(待确认|待完善|无|是|远程|N\/A)$/i.test(value)) return false;

  const compact = value.replace(/\s+/g, "");
  if (/[。！？!?；;]$/.test(compact)) return false;
  if (
    /(、|，|；|：|和|与|以及|还有|需要|负责|平台|系统|的|是|等|及|或|并)$/.test(
      compact,
    )
  ) {
    return true;
  }
  if (/\d+\s*(个|名|人|项)$/.test(compact)) return true;

  const tail = compact.slice(-30);
  if (!/[。！？!?；;]/.test(tail) && compact.length >= 40) return true;
  return false;
}

export function truncationNote(text: string): string {
  return isLikelyTruncated(text) ? "（疑似截断，建议到编辑页补充）" : "";
}
