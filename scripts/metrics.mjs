// Prints the size and hygiene figures of the app source, so a change can be compared
// before and after. Usage: node scripts/metrics.mjs [--json]
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const MAX_LINES = 300;
const EM_DASH = String.fromCharCode(8212);
const CODE = /\.(ts|vue|mjs|js|css|scss)$/;
const TEST = /\.(test|spec)\.|(^|\/)(tests?|__tests__)\//;
const APP = /^(backend|frontend)\/src\//;
const ESCAPE = /as any|as unknown as|@ts-ignore|@ts-expect-error|eslint-disable/g;
const COMMENT = /^\s*(\/\/|\*|\/\*|<!--)/;
const BANNER = /^ \* (src|modules|core|tools)\/[\w/.]+\.ts$/m;
const TEST_CASE = /^\s*(it|test)(\.each\([^)]*\))?\(/;

const tracked = execFileSync("git", ["ls-files"], { encoding: "utf8" }).trim().split("\n");
const read = (path) => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
};
const lineCount = (text) => (text ? text.split("\n").length - (text.endsWith("\n") ? 1 : 0) : 0);
const count = (text, pattern) => (text.match(pattern) ?? []).length;

const totals = {
  sourceLines: 0,
  frontendLines: 0,
  backendLines: 0,
  filesOverLimit: 0,
  sourceEscapes: 0,
  testEscapes: 0,
  commentLines: 0,
  pathBanners: 0,
  testCases: 0,
  emDashFiles: 0,
  lintSuppressions: 0,
};
const overLimit = [];

for (const path of tracked) {
  const isCode = CODE.test(path);
  const isBinary = /\.(png|jpg|jpeg|webp|ico|onnx|woff2?|lock)$/.test(path);
  if (isBinary) continue;
  const text = read(path);
  if (text.includes(EM_DASH)) totals.emDashFiles += 1;
  if (!isCode || !/^(backend|frontend)\//.test(path)) continue;

  if (TEST.test(path)) {
    totals.testEscapes += count(text, ESCAPE);
    totals.testCases += text.split("\n").filter((line) => TEST_CASE.test(line)).length;
    continue;
  }
  if (!APP.test(path)) continue;

  const lines = lineCount(text);
  totals.sourceLines += lines;
  totals[path.startsWith("frontend/") ? "frontendLines" : "backendLines"] += lines;
  if (lines > MAX_LINES && !path.includes("/locales/")) {
    totals.filesOverLimit += 1;
    overLimit.push(lines + " " + path);
  }
  totals.sourceEscapes += count(text, ESCAPE);
  totals.commentLines += text.split("\n").filter((line) => COMMENT.test(line)).length;
  if (BANNER.test(text)) totals.pathBanners += 1;
}

for (const pkg of ["backend", "frontend"]) {
  const raw = read(pkg + "/eslint-suppressions.json");
  if (!raw) continue;
  for (const rules of Object.values(JSON.parse(raw))) {
    for (const rule of Object.values(rules)) totals.lintSuppressions += rule.count;
  }
}

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ ...totals, overLimit }, null, 2));
} else {
  for (const [name, value] of Object.entries(totals)) console.log(name.padEnd(18), value);
  if (process.argv.includes("--files")) console.log(overLimit.sort((a, b) => parseInt(b) - parseInt(a)).join("\n"));
}
