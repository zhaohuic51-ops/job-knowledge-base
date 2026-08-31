import fs from "node:fs";
import path from "node:path";
import type { JobGraph } from "@/lib/schema";

export const EXAMPLE_JOB_NAME = "例：原神代肝";

export function loadExampleGraph(): JobGraph {
  const file = path.join(
    process.cwd(),
    "data",
    "templates",
    "example-yuanshen-daigan.json",
  );
  const parsed = JSON.parse(fs.readFileSync(file, "utf-8")) as {
    __graph: JobGraph;
  };
  return parsed.__graph;
}
