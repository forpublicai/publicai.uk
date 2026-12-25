import { Fragment, memo, type ReactNode } from "react";

/**
 * Shows an answer's light Markdown (paragraphs, bold, italics, lists, links) as React elements.
 * It never builds HTML from a string, so markup inside an answer stays plain text. Answers can also
 * come from a shared link, which anyone can write, so treat the text as untrusted.
 */

const MAX_EMPHASIS_DEPTH = 6;
const MAX_LIST_DEPTH = 4;

const HEADING = /^ {0,3}#{1,6} +(.+)$/;
const RULE = /^ {0,3}([-*_])(?: *\1){2,} *$/;
const LIST_ITEM = /^( *)(?:[-*+•]|(\d{1,3})[.)]) +(\S.*)$/;
/** A last line that may be the start of a heading, a rule or a list item */
const UNFINISHED_LINE_START = /(^|\n) *(?:[-+*_#]{1,6}|\d{1,3}[.)]) *$/;

/** Characters that change the reading direction and could move a site's name away from its link */
const DIRECTION_CONTROLS = /[\u202A-\u202E\u2066-\u2069]/g;

const ESCAPED = /\\([\\`*_{}[\]()#+\-.!<>|~])/y;
const EVERY_ESCAPED = new RegExp(ESCAPED.source, "g");
/** `[label](address "title")`. The label and the address may each hold one level of brackets. */
const LINK =
  /\[((?:[^[\]\n]|\[[^[\]\n]{0,200}\]){0,500})\]\( *<?((?:\\\S|[^\s()<>\\]|\((?:\\\S|[^\s()<>\\]){0,200}\)){1,2000})>?(?: +"[^"\n]{0,200}")? *\)/y;
const UNFINISHED_LINK =
  /\[((?:[^[\]\n]|\[[^[\]\n]{0,200}\]){0,500})(?:\](?:\([^\n)]{0,2000})?)?$/y;
const ANGLE_ADDRESS = /<(https?:\/\/[^\s<>]{1,2000})>/iy;
const BARE_ADDRESS = /https?:\/\/(?:\\[^\s<>"]|[^\s<>"`*\\]){1,2000}/iy;
const MARKERS = /\*+|_+/y;
const SPACE = /\s/;
const WORD = /[\p{L}\p{N}]/u;

function matchAt(pattern: RegExp, text: string, index: number) {
  pattern.lastIndex = index;
  return pattern.exec(text);
}

const unescape = (text: string) => text.replace(EVERY_ESCAPED, "$1");

/**
 * Only web addresses. None with a user name, which can make one site look like another, and none
 * with a backslash, which browsers read as a slash.
 */
function webAddress(address: string): URL | null {
  if (address.includes("\\")) return null;
  try {
    const url = new URL(address);
    const isWeb = url.protocol === "https:" || url.protocol === "http:";
    return isWeb && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

/** Leaves the punctuation of the sentence around an address out of it. */
function trimAddress(address: string): string {
  let open = 0;
  for (const c of address) open += c === "(" ? 1 : c === ")" ? -1 : 0;
  let end = address.length;
  while (end > 0) {
    const last = address[end - 1];
    if (last === ")" && open < 0) open += 1;
    else if (!".,;:!?'’”_]\\".includes(last)) break;
    else if (last === "_" && address[end - 2] === "\\") break;
    end -= 1;
  }
  return address.slice(0, end);
}

/**
 * Always shows which site the link goes to. An address used as its own label already does, unless
 * its letters only look like that site.
 */
function SourceLink({ url, address, label }: { url: URL; address: string; label?: ReactNode }) {
  const showsSite = !label && address.toLowerCase().startsWith(`${url.protocol}//${url.host}`);
  return (
    <a
      href={url.href}
      target="_blank"
      rel="noopener noreferrer"
      className="rounded-sm text-[#e8c4c4] underline decoration-[#e8a8a8]/60 underline-offset-[3px] hover:text-[#f5e0e0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e8a8a8]"
    >
      {/* <bdi> keeps right-to-left characters in a label from reordering the site name */}
      <bdi>{label ?? address}</bdi>
      {!showsSite && <bdi> ({url.host.replace(/^www\./, "")})</bdi>}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

interface InlineOptions {
  /** More text may follow, so finish what is still open instead of showing its raw markers */
  arriving?: boolean;
  /** Off inside a link's label */
  links?: boolean;
}

/** An emphasis that has been opened, and what it holds so far. The first one is the text itself. */
interface Frame {
  marker: string;
  nodes: ReactNode[];
}

function inline(text: string, { arriving = false, links = true }: InlineOptions = {}): ReactNode {
  const stack: Frame[] = [{ marker: "", nodes: [] }];
  let plain = "";

  const add = (node: ReactNode) => {
    const { nodes } = stack[stack.length - 1];
    if (plain) nodes.push(plain);
    plain = "";
    if (node) nodes.push(<Fragment key={nodes.length}>{node}</Fragment>);
  };
  const close = () => {
    add(null);
    const { marker, nodes } = stack.pop()!;
    add(marker.length === 2 ? <strong className="font-semibold">{nodes}</strong> : <em>{nodes}</em>);
  };
  /** Nothing closed it, so its marker was ordinary text */
  const unwrap = () => {
    add(null);
    const { marker, nodes } = stack.pop()!;
    plain = marker;
    add(nodes);
  };

  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const before = text[i - 1] ?? " ";

    if (c === "\\") {
      const escaped = matchAt(ESCAPED, text, i);
      if (escaped) {
        plain += escaped[1];
        i += 2;
        continue;
      }
    }

    if (c === "[" && links) {
      const link = matchAt(LINK, text, i);
      const address = link ? unescape(link[2]) : "";
      const url = link && webAddress(address);
      if (link && url) {
        const label = link[1].trim() ? inline(link[1], { links: false }) : undefined;
        add(<SourceLink url={url} address={address} label={label} />);
        i += link[0].length;
        continue;
      }
      const unfinished = arriving && !link && matchAt(UNFINISHED_LINK, text, i);
      if (unfinished) {
        add(inline(unfinished[1], { arriving, links: false }));
        break;
      }
    }

    if (c === "<" && links) {
      const angle = matchAt(ANGLE_ADDRESS, text, i);
      const address = angle ? unescape(angle[1]) : "";
      const url = angle && webAddress(address);
      if (angle && url) {
        add(<SourceLink url={url} address={address} />);
        i += angle[0].length;
        continue;
      }
    }

    if ((c === "h" || c === "H") && !WORD.test(before)) {
      const bare = matchAt(BARE_ADDRESS, text, i);
      if (bare) {
        const written = trimAddress(bare[0]);
        const address = unescape(written);
        // An address that is still arriving would open the wrong page
        const isWhole = !arriving || i + bare[0].length < text.length;
        const url = links && isWhole ? webAddress(address) : null;
        if (url) add(<SourceLink url={url} address={address} />);
        else plain += address;
        i += written.length;
        continue;
      }
    }

    if (c === "*" || c === "_") {
      const run = matchAt(MARKERS, text, i)![0];
      i += run.length;
      const after = text[i] ?? " ";
      // An underscore inside a word, as in a file name, is not emphasis
      const splitsWord = c === "_" && WORD.test(before) && WORD.test(after);
      let left = run.length;
      if (left <= 3 && !splitsWord) {
        while (left > 0 && !SPACE.test(before)) {
          const at = stack.findLastIndex((f) => f.marker[0] === c && f.marker.length <= left);
          if (at === -1) break;
          while (stack.length - 1 > at) unwrap();
          left -= stack[at].marker.length;
          close();
        }
        while (left > 0 && !SPACE.test(after) && stack.length <= MAX_EMPHASIS_DEPTH) {
          const size = left === 2 ? 2 : 1;
          add(null);
          stack.push({ marker: c.repeat(size), nodes: [] });
          left -= size;
        }
      }
      // The rest of a marker may be about to arrive
      if (!(arriving && i === text.length)) plain += c.repeat(left);
      continue;
    }

    plain += c;
    i += 1;
  }

  while (stack.length > 1) {
    if (arriving) close();
    else unwrap();
  }
  add(null);
  return stack[0].nodes;
}

interface Item {
  text: string;
  lists: List[];
}
interface List {
  type: "list";
  indent: number;
  ordered: boolean;
  start: number;
  items: Item[];
}
type Block = List | { type: "paragraph" | "heading"; text: string } | { type: "rule" };

function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  /** The open list and the lists open inside it, outermost first */
  let lists: List[] = [];
  /** Where a line that starts nothing new goes on */
  let current: { text: string } | null = null;
  let afterBlank = false;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\t/g, "    ");
    if (!line.trim()) {
      afterBlank = true;
      continue;
    }
    const heading = HEADING.exec(line);
    const isRule = RULE.test(line);
    const item = LIST_ITEM.exec(line);

    if (heading || isRule) {
      blocks.push(heading ? { type: "heading", text: heading[1] } : { type: "rule" });
      lists = [];
      current = null;
    } else if (item) {
      const indent = item[1].length;
      const ordered = item[2] !== undefined;
      const next: Item = { text: item[3], lists: [] };
      while (lists.length > 1 && indent < lists[lists.length - 1].indent) lists.pop();

      const open = lists.at(-1);
      const isNested = open && indent >= open.indent + 2 && lists.length < MAX_LIST_DEPTH;
      if (open && !isNested && open.ordered === ordered) {
        open.items.push(next);
      } else {
        if (open && !isNested) lists.pop();
        const parent = lists.at(-1);
        const list: List = {
          type: "list",
          indent,
          ordered,
          start: ordered ? Number(item[2]) : 1,
          items: [next],
        };
        if (parent) parent.items[parent.items.length - 1].lists.push(list);
        else blocks.push(list);
        lists.push(list);
      }
      current = next;
    } else if (current && (!afterBlank || (lists.length > 0 && line.startsWith("  ")))) {
      current.text += `\n${lists.length > 0 ? line.trim() : raw}`;
    } else {
      const paragraph = { type: "paragraph" as const, text: raw };
      blocks.push(paragraph);
      lists = [];
      current = paragraph;
    }
    afterBlank = false;
  }
  return blocks;
}

function ListBlock({ list, arriving }: { list: List; arriving: boolean }) {
  const items = list.items.map((item, i) => {
    const isLast = arriving && i === list.items.length - 1;
    return (
      <li key={i} className="pl-0.5">
        <span className="whitespace-pre-wrap">
          {inline(item.text, { arriving: isLast && item.lists.length === 0 })}
        </span>
        {item.lists.map((inner, j) => (
          <ListBlock key={j} list={inner} arriving={isLast && j === item.lists.length - 1} />
        ))}
      </li>
    );
  });
  const spacing = "mt-1 space-y-1 pl-5 first:mt-0 marker:text-[#a89898]";
  return list.ordered ? (
    <ol start={list.start} className={`list-decimal ${spacing}`}>
      {items}
    </ol>
  ) : (
    <ul className={`list-disc ${spacing}`}>{items}</ul>
  );
}

export const AnswerText = memo(function AnswerText({
  text,
  isArriving,
}: {
  text: string;
  /** The answer is still being written */
  isArriving: boolean;
}) {
  const safe = text.replace(DIRECTION_CONTROLS, "");
  const blocks = parseBlocks(isArriving ? safe.replace(UNFINISHED_LINE_START, "") : safe);
  return (
    <div className="space-y-2 [overflow-wrap:anywhere]">
      {blocks.map((block, i) => {
        const arriving = isArriving && i === blocks.length - 1;
        if (block.type === "list") return <ListBlock key={i} list={block} arriving={arriving} />;
        if (block.type === "rule") return <hr key={i} className="border-white/10" />;
        return (
          <p
            key={i}
            className={`whitespace-pre-wrap${block.type === "heading" ? " font-semibold" : ""}`}
          >
            {inline(block.text, { arriving })}
          </p>
        );
      })}
    </div>
  );
});
