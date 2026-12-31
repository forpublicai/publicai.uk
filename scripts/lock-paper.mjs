// Encrypts a PDF for src/app/papers/[key]/route.ts and prints its key, which is the end of its link:
//   node scripts/lock-paper.mjs draft.pdf [key to keep the same link]
// Never commit the PDF or the key.
import { createCipheriv, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const [pdf, given] = process.argv.slice(2);
const key = given ? Buffer.from(given, "base64url") : randomBytes(16);
const iv = randomBytes(12);
const lock = createCipheriv("aes-128-gcm", key, iv);
const body = Buffer.concat([lock.update(readFileSync(pdf)), lock.final()]);
mkdirSync("private", { recursive: true });
writeFileSync("private/paper.bin", Buffer.concat([iv, lock.getAuthTag(), body]));
console.log(key.toString("base64url"));
