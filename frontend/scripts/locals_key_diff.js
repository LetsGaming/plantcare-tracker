import fs from "fs";
import path from "path";
import ts from "typescript";

const srcDir = path.resolve(process.argv[2] ?? "src");
const centralDir = path.join(srcDir, "locales");
const featuresDir = path.join(srcDir, "features");

const featureDirs = fs.existsSync(featuresDir)
  ? fs.readdirSync(featuresDir).map((feature) => path.join(featuresDir, feature, "locales"))
  : [];

function languagesIn(dir) {
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((file) => file.endsWith(".ts")) : [];
}

// Parsed rather than executed: the central files use import.meta.glob.
function keysOf(file) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
  const keys = [];
  const visit = (node) => {
    if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.name)) keys.push(node.name.text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return keys;
}

function diff(a, b) {
  return a.filter((k) => !b.includes(k));
}

const languages = [...new Set([centralDir, ...featureDirs].flatMap(languagesIn))].sort();

if (languages.length < 2) {
  console.error("❌ Need at least two locale files to compare.");
  process.exit(1);
}

let hasErrors = false;
const locales = {};
for (const language of languages) {
  const central = path.join(centralDir, language);
  if (!fs.existsSync(central)) {
    console.error(`❌ Missing central locale file: ${central}`);
    process.exit(1);
  }
  const parts = featureDirs.map((dir) => path.join(dir, language)).filter(fs.existsSync);
  const keys = [central, ...parts].flatMap(keysOf);
  const duplicates = [...new Set(keys.filter((key, index) => keys.indexOf(key) !== index))];
  if (duplicates.length) {
    hasErrors = true;
    console.log(`❌ ${language} defines keys more than once:`);
    duplicates.forEach((key) => console.log("   -", key));
  }
  locales[language] = keys.sort();
}

const referenceName = languages[0];
const referenceKeys = locales[referenceName];

console.log("=== i18n Locale Key Check ===");
console.log(`Directory: ${srcDir}`);
console.log(`Reference: ${referenceName} (${referenceKeys.length} keys)`);
console.log("");

for (const [name, keys] of Object.entries(locales)) {
  if (name === referenceName) continue;

  const missing = diff(referenceKeys, keys);
  const extra = diff(keys, referenceKeys);

  if (missing.length || extra.length) {
    hasErrors = true;
    console.log(`❌ ${name}`);

    if (missing.length) {
      console.log("  Missing keys:");
      missing.forEach((k) => console.log("   -", k));
    }

    if (extra.length) {
      console.log("  Extra keys:");
      extra.forEach((k) => console.log("   +", k));
    }

    console.log("");
  }
}

if (!hasErrors) {
  console.log("✅ All locale files are in sync.");
  process.exit(0);
}

process.exit(2);
