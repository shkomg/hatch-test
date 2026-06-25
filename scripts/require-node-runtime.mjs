import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function readPinnedMajor() {
  const nvmrcPath = resolve(process.cwd(), ".nvmrc");
  const raw = readFileSync(nvmrcPath, "utf8").trim();
  const major = Number.parseInt(raw, 10);

  if (!Number.isInteger(major) || major <= 0) {
    throw new Error(`Invalid .nvmrc value: "${raw}"`);
  }

  return major;
}

const expectedMajor = readPinnedMajor();
const currentMajor = Number.parseInt(process.versions.node.split(".")[0] ?? "0", 10);

if (currentMajor !== expectedMajor) {
  throw new Error(
    `Node ${expectedMajor} is required by .nvmrc. Current runtime is ${process.versions.node}. Run "nvm use" before running project commands.`,
  );
}