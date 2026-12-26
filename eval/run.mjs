// Asks a running copy of the site each evaluation question and saves the answers for score.mjs.
// No dependencies. Run: node eval/run.mjs --site http://localhost:3000
// The site answers with its real model, so a run costs whatever that model costs.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { loadBank, normaliseUrl } from "./score.mjs";

const USAGE = `Usage: node eval/run.mjs [options]
  --site <address>    the copy of the site to ask (default http://localhost:3000)
  --model <name>      the model that copy uses, to record in the file
  --out <file>        where to save (default eval/runs/<date and time>.json). Never overwrites
  --wait <seconds>    pause between questions (default 5)
  --timeout <seconds> longest wait for one answer (default 120)
  --live              allow the live site's address`;

/** The live site, and the addresses Vercel gives the same copy. */
export function isLive(site) {
  const host = new URL(site).hostname.replace(/\.$/, "");
  return /(^|\.)publicai\.uk$/.test(host) || /^publicai-uk(-git-main)?(-public-ai-co)?\.vercel\.app$/.test(host);
}

/**
 * Reads the site's reply: one part a line, a code, a colon and JSON. Text of separate steps is
 * kept in separate paragraphs, as the page shows it.
 */
export function readReply(body) {
  const steps = [""];
  const searches = new Map();
  let finish = null;
  let error = null;
  for (const line of body.split("\n").filter(Boolean)) {
    const code = line.slice(0, line.indexOf(":"));
    let value;
    try {
      value = JSON.parse(line.slice(code.length + 1));
    } catch {
      error ??= "The reply has a line that could not be read";
      continue;
    }
    if (code === "0") steps[steps.length - 1] += value;
    if (code === "3") error ??= `The site reported an error partway${value ? `: ${value}` : ""}`; // Usually without a reason
    if (code === "9") searches.set(value.toolCallId, { tool: value.toolName, query: value.args?.query ?? null, pages: [] });
    if (code === "a") {
      const search = searches.get(value.toolCallId);
      if (!search) continue;
      search.pages = (value.result?.results ?? []).map(({ title, url }) => ({ title, url }));
      if (value.result?.error) search.error = value.result.error;
    }
    if (code === "e") steps.push("");
    if (code === "d") finish = value.finishReason;
  }
  const answer = steps.map((s) => s.trim()).filter(Boolean).join("\n\n");
  if (finish === null) error ??= "The reply broke off";
  else if (!answer) error ??= `The reply has no text (finish reason: ${finish})`;
  return { answer, searches: [...searches.values()], finish, error };
}

/** The returned pages that the answer gives the address of, with or without "https://www.". */
export function citedPages(answer, searches) {
  const text = answer.toLowerCase();
  const urls = [...new Set(searches.flatMap((s) => s.pages.map((p) => p.url)))];
  return urls.filter((url) => {
    const page = normaliseUrl(url).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return page && new RegExp(`(?<![\\w.-])(?:www\\.)?${page}(?![\\w-]|/\\w|\\.\\w)`).test(text);
  });
}

async function ask(site, { mode, question }, timeout) {
  const res = await fetch(new URL("/api/chat", site), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode, messages: [{ role: "user", content: question }] }),
    // Not followed, because it could lead to the live site or to a sign-in page.
    redirect: "manual",
    signal: AbortSignal.timeout(timeout * 1000),
  });
  if (res.status !== 200) {
    const reason = await res.json().then((body) => body?.error, () => null);
    throw new Error(`The site answered with status ${res.status}${typeof reason === "string" ? `: ${reason}` : ""}`);
  }
  return readReply(await res.text());
}

/** Asks one question at a time and calls `save` after each, so that a stopped run keeps its answers. */
export async function run({ questions, site, model = null, wait, timeout, save, log = () => {} }) {
  const started = new Date().toISOString();
  const set = { label: `${model ?? "Unknown model"}, ${started.slice(0, 10)}`, started, site: new URL(site).origin, model, answers: [] };
  save(set);
  for (const [i, question] of questions.entries()) {
    if (i > 0) await sleep(wait * 1000);
    let reply;
    try {
      reply = await ask(site, question, timeout);
    } catch (err) {
      const cause = err.cause?.code ?? err.cause?.message;
      reply = { answer: "", searches: [], error: `${err.message}${cause ? ` (${cause})` : ""}` };
    }
    const { answer, searches, finish, error } = reply;
    set.answers.push(error
      // Half an answer is kept, but not where the scorer would read it as a whole one.
      ? { id: question.id, answer: "", error, ...(answer && { partial: answer }), searches }
      : { id: question.id, answer, sources: citedPages(answer, searches), ...(finish !== "stop" && { finish }), searches });
    save(set);
    log(`${i + 1}/${questions.length} ${question.id}: ${error ?? "saved"}`);
  }
  return set;
}

function options() {
  const text = { type: "string" };
  const { values } = parseArgs({
    options: { site: text, model: text, out: text, wait: text, timeout: text, live: { type: "boolean" } },
  });
  const site = values.site ?? "http://localhost:3000";
  if (!URL.canParse(site) || !/^https?:$/.test(new URL(site).protocol)) throw new Error("--site has to start with http:// or https://");
  // The request would fail with the whole address, password included, in the error that is saved.
  if (new URL(site).username || new URL(site).password) throw new Error("--site can't have a user name or password in it");
  if (isLive(site) && !values.live) throw new Error("That is the live site. Ask a copy on this machine, or add --live if you mean it.");
  const seconds = (name, fallback, least) => {
    const value = Number(values[name]?.trim() || (values[name] === undefined ? fallback : NaN));
    if (!(value >= least && value <= 3600)) throw new Error(`--${name} has to be a number of seconds from ${least} to 3600`);
    return value;
  };
  const name = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
  return {
    site,
    model: values.model?.trim() || null,
    out: resolve(values.out ?? fileURLToPath(new URL(`./runs/${name}.json`, import.meta.url))),
    wait: seconds("wait", 5, 0),
    timeout: seconds("timeout", 120, 1),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--help")) {
    console.log(USAGE);
    process.exit(0);
  }
  let chosen;
  try {
    chosen = options();
    mkdirSync(dirname(chosen.out), { recursive: true });
    writeFileSync(chosen.out, "", { flag: "wx" });
  } catch (err) {
    console.error(`${err.code === "EEXIST" ? "That file already exists. Choose another --out." : err.message}\n\n${USAGE}`);
    process.exit(2);
  }
  const { out, ...rest } = chosen;
  const { answers } = await run({
    ...rest,
    questions: loadBank().questions,
    save: (set) => writeFileSync(out, `${JSON.stringify(set, null, 2)}\n`),
    log: console.log,
  });
  const failed = answers.filter((a) => a.error).length;
  console.log(`\nSaved ${out}\n${answers.length - failed} answered, ${failed} failed. Next: node eval/score.mjs ${out}`);
  if (failed) process.exitCode = 1;
}
