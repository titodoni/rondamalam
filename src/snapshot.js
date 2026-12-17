import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { atomicWriteJson, nowIso, readJsonFile } from "./logging.js";

export const IGNORED_SNAPSHOT_DIRS = new Set([
  "node_modules",
  ".git",
  "runs",
  ".omega-state",
  "coverage",
  "dist",
  "build"
]);

export function safeIssueKey(value) {
  const cleaned = String(value ?? "issue").replace(/[^A-Za-z0-9._-]/g, "_");
  if (!cleaned || cleaned === "." || cleaned === ".." || cleaned.includes("..")) {
    return "issue";
  }
  return cleaned.slice(0, 120);
}

export function collectWorkspaceFiles(workspaceRoot) {
  const root = resolve(workspaceRoot);
  const files = [];
  const stack = [root];

  while (stack.length > 0) {
    const current = stack.pop();
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((left, right) => left.name.localeCompare(right.name));

    for (const entry of entries) {
      if (entry.isSymbolicLink()) {
        continue;
      }
      const fullPath = join(current, entry.name);
      if (entry.isDirectory()) {
        if (!IGNORED_SNAPSHOT_DIRS.has(entry.name)) {
          stack.push(fullPath);
        }
      } else if (entry.isFile()) {
        files.push(relative(root, fullPath).split(sep).join("/"));
      }
    }
  }

  return files.sort((left, right) => left.localeCompare(right));
}

function hashBuffer(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

export function createSnapshot({ workspaceRoot, backupDir }) {
  const root = resolve(workspaceRoot);
  const backupRoot = resolve(backupDir);
  rmSync(backupRoot, { recursive: true, force: true });
  mkdirSync(join(backupRoot, "files"), { recursive: true });

  const entries = [];
  for (const relativePath of collectWorkspaceFiles(root)) {
    const sourcePath = join(root, relativePath);
    const buffer = readFileSync(sourcePath);
    const targetPath = join(backupRoot, "files", relativePath);
    mkdirSync(dirname(targetPath), { recursive: true });
    writeFileSync(targetPath, buffer);
    entries.push({ path: relativePath, sha256: hashBuffer(buffer), size: buffer.length });
  }

  const manifest = {
    createdAt: nowIso(),
    workspaceRoot: root,
    files: entries
  };
  atomicWriteJson(join(backupRoot, "manifest.json"), manifest);
  return { backupDir: backupRoot, manifest };
}

export function restoreSnapshot({ workspaceRoot, backupDir }) {
  const root = resolve(workspaceRoot);
  const backupRoot = resolve(backupDir);
  const manifestPath = join(backupRoot, "manifest.json");
  if (!existsSync(manifestPath)) {
    throw new Error(`Snapshot manifest not found: ${manifestPath}`);
  }
  const manifest = readJsonFile(manifestPath);
  const savedPaths = new Set(manifest.files.map((entry) => entry.path));

  let removed = 0;
  for (const relativePath of collectWorkspaceFiles(root)) {
    if (!savedPaths.has(relativePath)) {
      unlinkSync(join(root, relativePath));
      removed += 1;
    }
  }

  let restored = 0;
  for (const entry of manifest.files) {
    const sourcePath = join(backupRoot, "files", entry.path);
    const targetPath = join(root, entry.path);
    mkdirSync(dirname(targetPath), { recursive: true });
    copyFileSync(sourcePath, targetPath);
    restored += 1;
  }

  return { restored, removed, restoredAt: nowIso() };
}
