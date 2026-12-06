import { execFileSync } from "child_process";
import { existsSync, readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

// Usage: pnpm run bump-version:<patch|minor|major>
// Write the CHANGELOG.md section for the new version first. The script stops before it
// changes anything when that section is missing. Pushing the vX.Y.Z tag starts release.yml.

const VERSION_TYPES = ["patch", "minor", "major"];
const frontendDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(frontendDir, "..");
const packageFile = join(frontendDir, "package.json");
const changelogFile = join(repoRoot, "CHANGELOG.md");

function git(...args) {
  try {
    return execFileSync("git", args, { cwd: repoRoot, stdio: "pipe" }).toString().trim();
  } catch (error) {
    console.error(`git ${args.join(" ")} failed: ${error.message}`);
    process.exit(1);
  }
}

function nextVersion(current, type) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(current);
  if (!match) {
    console.error(`Cannot bump version "${current}": expected MAJOR.MINOR.PATCH.`);
    process.exit(1);
  }
  const [major, minor, patch] = match.slice(1).map(Number);
  if (type === "major") return `${major + 1}.0.0`;
  if (type === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

function main() {
  const type = process.argv[2];
  if (!VERSION_TYPES.includes(type)) {
    console.error(`Invalid version type: "${type}". Allowed types: ${VERSION_TYPES.join(", ")}`);
    process.exit(1);
  }

  const pkg = JSON.parse(readFileSync(packageFile, "utf8"));
  const version = nextVersion(pkg.version, type);
  const tag = `v${version}`;

  const changelog = existsSync(changelogFile) ? readFileSync(changelogFile, "utf8") : "";
  if (!changelog.includes(`## [${version}]`)) {
    console.error(
      `CHANGELOG.md has no section "## [${version}]". Add it, then run this script again.`,
    );
    process.exit(1);
  }
  if (git("status", "--porcelain", "--untracked-files=no")) {
    console.error("The working tree has uncommitted changes. Commit or discard them first.");
    process.exit(1);
  }
  if (git("tag", "--list", tag)) {
    console.error(`Tag ${tag} already exists.`);
    process.exit(1);
  }

  pkg.version = version;
  writeFileSync(packageFile, `${JSON.stringify(pkg, null, 2)}\n`);
  console.log(`New version set: ${version}`);

  git("add", "frontend/package.json");
  git("commit", "-m", `chore: bump ${type} version to ${version}`);
  git("tag", tag);
  console.log(`Commit and tag ${tag} created. Pushing...`);

  git("push");
  git("push", "origin", tag);
  console.log(`Pushed ${tag}. The release workflow publishes the release.`);
}

main();
