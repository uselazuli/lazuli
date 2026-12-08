import fs from "node:fs/promises";
import path from "node:path";
import { removeBlindFolder } from "../project/blind.mjs";
import { RecordError, appendRecord, recordFilePath, writeFileAtomic } from "../project/records.mjs";
import { KIT_RULES_DIR, loadKit } from "../rules/load.mjs";

const oneLine = (s) => String(s).replace(/\s+/g, " ").trim();

export async function readAnswerFile(cwd, file) {
  let text;
  try {
    text = await fs.readFile(path.resolve(cwd, file), "utf8");
  } catch (err) {
    throw new RecordError([`Cannot read ${file}: ${err?.code ?? oneLine(err?.message)}.`]);
  }
  try {
    return JSON.parse(text.replace(/^﻿/, ""));
  } catch (err) {
    throw new RecordError([`${file} is not valid JSON: ${oneLine(err?.message)}`]);
  }
}

// Stores the first look, writes it next to the capture for the reviewer, then deletes that capture's blind folder.
export async function recordFirstLook({ cwd = process.cwd(), file }) {
  const data = await readAnswerFile(cwd, file);
  let manifest;
  // first-look.json is written before the record is, so a record never exists without it.
  await appendRecord({
    cwd,
    kind: "first-look",
    data,
    beforeWrite: async (record, found) => {
      manifest = found;
      await writeFileAtomic(path.join(found.dir, "first-look.json"), JSON.stringify(record.data, null, 2));
    },
  });
  await removeBlindFolder(manifest.blind);
  return recordFilePath(cwd, manifest.key);
}

// Rule ids of the norms that fail in the report copied into the capture folder. No report, or one that cannot be read, names none.
async function failedNorms(cwd, manifest) {
  if (typeof manifest.report !== "string" || manifest.report === "") {
    return [];
  }
  let report;
  try {
    report = JSON.parse((await fs.readFile(path.join(manifest.dir, manifest.report), "utf8")).replace(/^﻿/, ""));
  } catch {
    return [];
  }
  const failed = new Set((Array.isArray(report?.findings) ? report.findings : []).filter((f) => f?.level === "fail").map((f) => String(f.ruleId ?? "").trim().toLowerCase()));
  if (failed.size === 0) {
    return [];
  }
  const kit = await loadKit({ dirs: [process.env.LAZULI_RULES_DIR ?? KIT_RULES_DIR], projectDir: path.join(path.resolve(cwd), ".lazuli", "rules") });
  return kit.rules.filter((r) => r.origin === "norm" && failed.has(r.id.toLowerCase())).map((r) => r.id);
}

export async function recordReview({ cwd = process.cwd(), file }) {
  const data = await readAnswerFile(cwd, file);
  let manifest;
  await appendRecord({
    cwd,
    kind: "review",
    data,
    beforeWrite: async (record, found) => {
      manifest = found;
      // A norm is never waived, so a page that fails one is not approved.
      if (record.data.verdict === "approve") {
        const norms = await failedNorms(cwd, found);
        if (norms.length > 0) {
          throw new RecordError([`approve with a failing norm: ${norms.join(", ")} fail${norms.length === 1 ? "s" : ""} in the report of this capture. A norm is never waived: the verdict is fix or redo, with each norm fail in fixes.`]);
        }
      }
    },
  });
  return recordFilePath(cwd, manifest.key);
}
