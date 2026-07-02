import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(new URL("..", import.meta.url).pathname);
const sourcePackageDir = join(root, "package");
const buildPackageDir = join(root, "build", "tutti-app", "package");
const checkOnly = process.argv.includes("--check");

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

function assertPackageShape(packageDir) {
  const required = [
    "tutti.app.json",
    "bootstrap.sh",
    "AGENTS.md",
    "icon.svg",
    "server.js",
    "public/index.html",
    "public/app.js",
    "public/styles.css"
  ];
  for (const relativePath of required) {
    const filePath = join(packageDir, relativePath);
    if (!existsSync(filePath)) {
      throw new Error(`Missing package file: ${relativePath}`);
    }
  }

  const rootManifest = readJson(join(root, "tutti.app.json"));
  const packageManifest = readJson(join(packageDir, "tutti.app.json"));
  if (rootManifest.appId !== packageManifest.appId) {
    throw new Error("Root manifest appId must match package manifest appId.");
  }
  if (rootManifest.version !== packageManifest.version) {
    throw new Error("Root manifest version must match package manifest version.");
  }
}

assertPackageShape(sourcePackageDir);

if (!checkOnly) {
  rmSync(buildPackageDir, { force: true, recursive: true });
  mkdirSync(buildPackageDir, { recursive: true });
  cpSync(sourcePackageDir, buildPackageDir, {
    dereference: true,
    recursive: true
  });
  assertPackageShape(buildPackageDir);
  console.log(`Built Tutti app package: ${buildPackageDir}`);
}
