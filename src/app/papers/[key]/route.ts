import { createDecipheriv } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const dynamic = "force-dynamic";

// A draft for a few readers. This repository is public, so the PDF is kept here encrypted, and the
// link is the only place its key exists. Nothing links to it. Made by scripts/lock-paper.mjs.
const PAPER = join(process.cwd(), "private", "paper.bin");

const missing = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });

export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!/^[\w-]{22}$/.test(key)) return missing();
  try {
    const locked = await readFile(PAPER);
    const open = createDecipheriv("aes-128-gcm", Buffer.from(key, "base64url"), locked.subarray(0, 12), { authTagLength: 16 });
    open.setAuthTag(locked.subarray(12, 28));
    const pdf = Buffer.concat([open.update(locked.subarray(28)), open.final()]);
    return new Response(pdf, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="draft-for-comment.pdf"',
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  } catch {
    // The wrong key fails its check, and looks the same as no paper at all
    return missing();
  }
}
