import { demoHandlers } from "../../../lib/deps";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request): Promise<Response> {
  return demoHandlers.POST(req);
}

export function OPTIONS(req: Request): Response {
  return demoHandlers.OPTIONS(req);
}
