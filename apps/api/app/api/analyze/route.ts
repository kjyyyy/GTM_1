import { analyzeHandler } from "../../../lib/deps";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request): Promise<Response> {
  return analyzeHandler(req);
}
