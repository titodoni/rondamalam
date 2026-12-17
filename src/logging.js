import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { dirname } from "node:path";

let tempSequence = 0;

export function nowIso(date = new Date()) {
  return date.toISOString();
}

export function ensureDir(dir) {
  mkdirSync(dir, { recursive: true });
}

export function atomicWriteText(filePath, text) {
  ensureDir(dirname(filePath));
  tempSequence += 1;
  const tempPath = `${filePath}.${process.pid}.${tempSequence}.tmp`;

  try {
    writeFileSync(tempPath, text, "utf8");
    renameSync(tempPath, filePath);
  } catch (error) {
    rmSync(tempPath, { force: true });
    throw error;
  }
}

export function atomicWriteJson(filePath, value) {
  atomicWriteText(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

export function appendJsonLine(filePath, record) {
  ensureDir(dirname(filePath));
  appendFileSync(filePath, `${JSON.stringify(record)}\n`, "utf8");
}

export function readJsonFile(filePath) {
  if (!existsSync(filePath)) {
    return undefined;
  }

  return JSON.parse(readFileSync(filePath, "utf8"));
}

export function readJsonLines(filePath) {
  if (!existsSync(filePath)) {
    return [];
  }

  return readFileSync(filePath, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line));
}
