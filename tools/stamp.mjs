// Write the version and download URLs into module.json from a release tag.
import fs from "node:fs";
const [tag, repo] = process.argv.slice(2);
if (!/^v\d+\.\d+\.\d+(-[\w.]+)?$/.test(tag)) throw new Error(`Tag must look like v1.2.3: ${tag}`);
const file = "module/module.json", m = JSON.parse(fs.readFileSync(file, "utf8"));
m.version = tag.slice(1);
m.manifest = `https://github.com/${repo}/releases/latest/download/module.json`;
m.download = `https://github.com/${repo}/releases/download/${tag}/module.zip`;
fs.writeFileSync(file, JSON.stringify(m, null, 2) + "\n");
