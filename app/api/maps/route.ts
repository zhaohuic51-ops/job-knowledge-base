import { NextRequest } from "next/server";
import { getDb, MAX_MAPS_PER_USER } from "@/lib/db";
import { saveGraphAsVersion } from "@/lib/graph-repo";
import { jobGraphSchema } from "@/lib/schema";
import { requireAccount } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  return Response.json({ maps: getDb().listMaps(auth.account.id) });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    jobName?: string;
    company?: string;
    department?: string;
    graph?: unknown;
  };
  const auth = requireAccount(req);
  if ("response" in auth) return auth.response;
  const db = getDb();
  if (db.countMaps(auth.account.id) >= MAX_MAPS_PER_USER) {
    return Response.json(
      { error: "map_limit_reached", message: "岗位数量已达上限（500）" },
      { status: 429 },
    );
  }
  if (!body.jobName) {
    return Response.json({ error: "jobName is required" }, { status: 400 });
  }
  const map = db.createMap({
    ownerId: auth.account.id,
    jobName: body.jobName,
    company: body.company,
    department: body.department,
  });
  if (body.graph) {
    const parsed = jobGraphSchema.safeParse(body.graph);
    if (!parsed.success) {
      return Response.json({ error: "invalid graph" }, { status: 400 });
    }
    parsed.data.sections.s6.data = {};
    saveGraphAsVersion(db, map.id, parsed.data);
  }
  return Response.json(map, { status: 201 });
}
