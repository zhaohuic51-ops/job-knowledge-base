export function normalizeAuditText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\\r\\n|\\n|\\r/g, "\n")
    .replace(/\s+/g, "")
    .replace(/[，、]/g, ",")
    .replace(/。/g, ".")
    .replace(/；/g, ";")
    .replace(/：/g, ":")
    .replace(/[（]/g, "(")
    .replace(/[）]/g, ")")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");
}

function greedyMatchLength(segment: string, knownText: string): number {
  let i = 0;
  let matched = 0;
  while (i < segment.length) {
    let best = 0;
    const maxLen = Math.min(10, segment.length - i);
    for (let len = maxLen; len >= 2; len -= 1) {
      if (knownText.includes(segment.slice(i, i + len))) {
        best = len;
        break;
      }
    }
    if (best > 0) {
      matched += best;
      i += best;
    } else {
      i += 1;
    }
  }
  return matched;
}

export function auditTextCoverage(value: string, knownText: string): number {
  const segments = value.split(/[,.;:]/).filter(Boolean);
  if (!segments.length) return 1;
  let total = 0;
  let matched = 0;
  for (const segment of segments) {
    total += segment.length;
    matched += greedyMatchLength(segment, knownText);
  }
  return total ? matched / total : 1;
}
