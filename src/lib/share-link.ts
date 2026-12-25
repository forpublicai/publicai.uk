import { deflate, Inflate } from "pako";
import { CHAT_LIMITS } from "@/lib/chat-limits";
import { modes, type ModeId } from "@/lib/modes";

// A link to a conversation holds all of it, in `?c=`: JSON, deflated, then base64. Nothing is
// stored on the server. Anyone can write such a link, so what one says is untrusted.

export interface SharedMessage {
  role: "user" | "assistant";
  content: string;
}

export interface SharedConversation {
  mode: ModeId;
  messages: SharedMessage[];
}

/** The longest address that every server is asked to accept (RFC 9110, section 4.1) */
const MAX_LINK_CHARS = 8_000;

/** Stops a small link from unpacking into a page too big to draw */
const MAX_JSON_CHARS = 100_000;

/** The address-safe kind of base64, which needs no escaping in a link */
const toBase64Url = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/** Reads both kinds of base64. An unescaped `+` in an address arrives as a space. */
const fromBase64 = (text: string) =>
  Uint8Array.from(atob(text.replace(/[- ]/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

function unpack(bytes: Uint8Array): string {
  const inflater = new Inflate({ to: "string" });
  let text = "";
  inflater.onData = (chunk) => {
    text += chunk;
    if (text.length > MAX_JSON_CHARS) throw new Error("Too long");
  };
  inflater.push(bytes, true);
  if (inflater.err) throw new Error("Damaged");
  return text;
}

function readMessage(value: unknown): SharedMessage | null {
  const { role, content } = (value ?? {}) as { role?: unknown; content?: unknown };
  if (role !== "user" && role !== "assistant") return null;
  if (typeof content !== "string" || !content.trim()) return null;
  // The chat route would refuse every later question in this conversation
  if (role === "user" && content.length > CHAT_LIMITS.questionChars) return null;
  return { role, content };
}

/** The conversation in a link's `c`, or null if any part of it is not as this site writes it. */
export function decodeConversation(encoded: string): SharedConversation | null {
  try {
    const { mode, messages } = JSON.parse(unpack(fromBase64(encoded)));
    if (!Object.keys(modes).includes(mode) || !Array.isArray(messages)) return null;
    if (messages.length >= CHAT_LIMITS.messages) return null;
    const read = messages.map(readMessage).filter((message) => message !== null);
    if (read.length !== messages.length || read[0]?.role !== "user") return null;
    return { mode, messages: read };
  } catch {
    return null;
  }
}

/**
 * A link that opens this conversation, or null if it is too long for one. Holds only what was
 * said: a list of pages looked up could be forged in a link, so none is carried.
 */
export function conversationLink(
  origin: string,
  { mode, messages }: SharedConversation
): string | null {
  const said = messages
    .filter(({ content }) => content.trim())
    .map(({ role, content }) => ({ role, content }));
  const encoded = toBase64Url(deflate(JSON.stringify({ mode, messages: said }), { level: 9 }));
  const link = `${origin}/?c=${encoded}`;
  return link.length <= MAX_LINK_CHARS && decodeConversation(encoded) ? link : null;
}
