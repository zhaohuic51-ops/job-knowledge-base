import { z } from "zod";

export const sourceSchema = z.enum(["material", "ai_inferred", "pending"]);

export const fieldSchema = z.object({
  text: z.string(),
  source: sourceSchema,
});

export const sectionSchema = z.object({
  role: z.string(),
  source: z.string(),
  data: z.record(z.string(), z.any()),
});

export const jobGraphSchema = z.object({
  meta: z.object({
    jobName: z.string().min(1),
    company: z.string().optional(),
    department: z.string().optional(),
  }),
  sections: z.object({
    s1: sectionSchema,
    s2: sectionSchema,
    s3: sectionSchema,
    s4: sectionSchema,
    s5: sectionSchema,
    s6: sectionSchema,
  }),
});

export type JobGraph = z.infer<typeof jobGraphSchema>;
export type SectionGraph = z.infer<typeof sectionSchema>;

export function parseJobGraphText(text: string): JobGraph | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    return jobGraphSchema.parse(JSON.parse(cleaned));
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return jobGraphSchema.parse(JSON.parse(match[0]));
    } catch {
      return null;
    }
  }
}
