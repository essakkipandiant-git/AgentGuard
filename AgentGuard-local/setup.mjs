import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { rename, unlink } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { expected } from "./model.mjs";
const file = new URL("qwen.gguf", import.meta.url),
  tmp = new URL("qwen.gguf.part", import.meta.url);
async function verify(path) {
  const h = createHash("sha256");
  for await (const part of createReadStream(path)) h.update(part);
  return h.digest("hex") === expected;
}
if (!existsSync(file) || !(await verify(file))) {
  console.log("Downloading Qwen3 0.6B Q8_0 (639 MB) from the publisher…");
  const res = await fetch(
    "https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/resolve/main/Qwen3-0.6B-Q8_0.gguf"
  );
  if (!res.ok) throw Error("Download failed: " + res.status);
  await pipeline(res.body, createWriteStream(tmp));
  if (!(await verify(tmp))) {
    await unlink(tmp);
    throw Error("Incorrect model digest");
  }
  await rename(tmp, file);
}
console.log("Qwen weights verified. Start with npm start.");
