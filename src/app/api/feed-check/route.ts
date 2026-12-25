// Temporary, for one check on a preview. Removed before review.
import { POST } from "../chat/route";
import { bbcNewsSearch } from "@/lib/tools";

export const runtime = "edge";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const QUESTION =
  "Find one current story on each of these: MPs in Parliament, hospital waiting times, and artificial intelligence.";

export async function GET(req: Request) {
  if (process.env.VERCEL_ENV !== "preview") return new Response("Not found", { status: 404 });
  if (new URL(req.url).searchParams.get("ask") !== "1") {
    const answer = await bbcNewsSearch.execute({ query: "hospital waiting times" }, {} as never);
    return Response.json(answer);
  }
  return POST(
    new Request(new URL("/api/chat", req.url), {
      method: "POST",
      body: JSON.stringify({ mode: "bbc", messages: [{ role: "user", content: QUESTION }] }),
    })
  );
}
