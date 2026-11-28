import { readdirSync, readFileSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";

function assets(dir, prefix = "") {
  return Object.fromEntries(readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const relative = prefix + "/" + entry.name;
    const file = join(dir, entry.name);
    return entry.isDirectory() ? Object.entries(assets(file, relative)) : [[relative, readFileSync(file).toString("base64")]];
  }));
}

mkdirSync("dist/server", { recursive: true });
mkdirSync("dist/.openai", { recursive: true });
const catalog = JSON.parse(readFileSync("worker/catalogo.json", "utf8"));
const source = readFileSync("worker/index.js", "utf8");
writeFileSync("dist/server/index.js", `const FILES = ${JSON.stringify(assets("public"))};\nconst BASE = ${JSON.stringify(catalog)};\n${source}`);
copyFileSync(".openai/hosting.json", "dist/.openai/hosting.json");
