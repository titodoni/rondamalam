import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";

const IGNORED_DIRS = new Set(["node_modules", ".git", "runs", ".omega-state", "coverage", "dist", "build"]);
const TEXT_EXTENSIONS = new Set([
  ".js",
  ".mjs",
  ".cjs",
  ".jsx",
  ".ts",
  ".tsx",
  ".json",
  ".md",
  ".yml",
  ".yaml",
  ".txt",
  ".properties",
  ".toml",
  ".sh"
]);
const TODO_PATTERN = /\b(TODO|FIXME|HACK|XXX)\b:?\s*(.*)/i;
const MAX_FILES = 2000;
const MAX_SCAN_BYTES = 200_000;
const MAX_TODOS = 50;
const MAX_LARGEST_FILES = 5;
const CHECK_PASS = "pass";
const CHECK_WARN = "warn";
const CHECK_FAIL = "fail";

function isTextFile(fileName) {
  return TEXT_EXTENSIONS.has(extname(fileName).toLowerCase()) || fileName.startsWith(".env") || fileName === "Dockerfile";
}

function collectFiles(root) {
  const files = [];
  const stack = [root];

  while (stack.length > 0 && files.length < MAX_FILES) {
    const current = stack.pop();
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((left, right) => left.name.localeCompare(right.name));

    for (const entry of entries) {
      if (files.length >= MAX_FILES) {
        break;
      }
      const fullPath = join(current, entry.name);
      if (entry.isDirectory() && !IGNORED_DIRS.has(entry.name)) {
        stack.push(fullPath);
      } else if (entry.isFile()) {
        let size = 0;
        try {
          size = statSync(fullPath).size;
        } catch {
          size = 0;
        }
        files.push({ relativePath: relative(root, fullPath), name: entry.name, size });
      }
    }
  }

  return files;
}

function scanTodos(files, root) {
  const todos = [];

  for (const file of files) {
    if (todos.length >= MAX_TODOS) {
      break;
    }
    if (!isTextFile(file.name) || file.size > MAX_SCAN_BYTES) {
      continue;
    }
    let content;
    try {
      content = readFileSync(join(root, file.relativePath), "utf8");
    } catch {
      continue;
    }
    const lines = content.split("\n");
    for (let index = 0; index < lines.length && todos.length < MAX_TODOS; index += 1) {
      const match = TODO_PATTERN.exec(lines[index]);
      if (match) {
        todos.push({ file: file.relativePath, line: index + 1, kind: match[1].toUpperCase(), text: match[2].trim() });
      }
    }
  }

  return todos;
}

function readPackageFacts(root) {
  const packageFile = join(root, "package.json");
  if (!existsSync(packageFile)) {
    return null;
  }
  try {
    const parsed = JSON.parse(readFileSync(packageFile, "utf8"));
    return {
      name: typeof parsed.name === "string" ? parsed.name : null,
      scripts: Object.keys(parsed.scripts ?? {}),
      dependencyCount: Object.keys(parsed.dependencies ?? {}).length
    };
  } catch {
    return { invalid: true, scripts: [], dependencyCount: 0 };
  }
}

function buildFacts(root) {
  const files = collectFiles(root);
  const relativePaths = files.map((file) => file.relativePath);
  const todoItems = scanTodos(files, root);
  const testFiles = relativePaths.filter(
    (path) => /(^|\/)(test|tests|__tests__)\//.test(path) || /\.(test|spec)\.[^.]+$/.test(path)
  );
  const largestFiles = [...files]
    .sort((left, right) => right.size - left.size)
    .slice(0, MAX_LARGEST_FILES)
    .map((file) => ({ path: file.relativePath, bytes: file.size }));

  return {
    workspaceRoot: root,
    scannedAt: new Date().toISOString(),
    totalFiles: files.length,
    scanLimitReached: files.length >= MAX_FILES,
    topLevelEntries: readdirSync(root).sort(),
    docs: {
      readme: relativePaths.some((path) => /^readme\.md$/i.test(path)),
      envExample: relativePaths.includes(".env.example"),
      license: relativePaths.some((path) => /^license(\.|$)/i.test(path))
    },
    packageJson: readPackageFacts(root),
    tests: { testFiles: testFiles.length, sampleFiles: testFiles.slice(0, 5) },
    todos: { count: todoItems.length, items: todoItems, truncated: todoItems.length >= MAX_TODOS },
    largestFiles
  };
}

export function collectWorkspaceFacts(workspaceRoot) {
  const root = resolve(workspaceRoot);
  const stats = statSync(root);
  if (!stats.isDirectory()) {
    throw new Error(`Workspace root is not a directory: ${root}`);
  }
  return buildFacts(root);
}

function addCheck(checks, id, status, detail) {
  checks.push({ id, status, detail });
}

export function verifyWorkspace(workspaceRoot) {
  const facts = collectWorkspaceFacts(workspaceRoot);
  const checks = [];

  addCheck(checks, "package-json", facts.packageJson && !facts.packageJson.invalid ? CHECK_PASS : CHECK_FAIL, facts.packageJson && !facts.packageJson.invalid ? "package.json is present and valid." : "package.json is missing or invalid.");
  addCheck(checks, "readme", facts.docs.readme ? CHECK_PASS : CHECK_WARN, facts.docs.readme ? "README.md is present." : "README.md is missing.");
  addCheck(checks, "env-example", facts.docs.envExample ? CHECK_PASS : CHECK_WARN, facts.docs.envExample ? ".env.example is present." : ".env.example is missing.");
  addCheck(checks, "tests", facts.tests.testFiles > 0 ? CHECK_PASS : CHECK_WARN, facts.tests.testFiles > 0 ? `${facts.tests.testFiles} test file(s) found.` : "No test files found.");
  addCheck(checks, "todo-markers", facts.todos.count === 0 ? CHECK_PASS : CHECK_WARN, facts.todos.count === 0 ? "No TODO/FIXME markers found." : `${facts.todos.count} TODO/FIXME marker(s) found.`);
  addCheck(checks, "scripts", facts.packageJson?.scripts?.length > 0 ? CHECK_PASS : CHECK_WARN, facts.packageJson?.scripts?.length > 0 ? `Package scripts: ${facts.packageJson.scripts.join(", ")}.` : "No package scripts found.");

  const failed = checks.filter((check) => check.status === CHECK_FAIL).length;
  const warnings = checks.filter((check) => check.status === CHECK_WARN).length;

  return {
    checkedAt: new Date().toISOString(),
    workspaceRoot: facts.workspaceRoot,
    checks,
    summary: {
      passed: checks.length - failed - warnings,
      warnings,
      failed,
      totalFiles: facts.totalFiles,
      todoCount: facts.todos.count
    },
    facts
  };
}
