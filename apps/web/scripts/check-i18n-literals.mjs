import fs from "node:fs";
import path from "node:path";

const WEB_ROOT = path.resolve(import.meta.dirname, "..");
const SRC_ROOT = path.join(WEB_ROOT, "src");

const JSX_TEXT_RE = />\s*([A-Za-z][a-z]+(?:\s+[A-Za-z&/][\w&/]*)+)\s*</g;
const MULTILINE_TEXT_RE = /^\s+([A-Za-z][a-z]+(?:\s+[A-Za-z&/.,-][\w&/.,-]*){1,})\s*$/;
const ATTR_RE =
  /\b(placeholder|aria-label|title|label|description|data-label|emptyMessage)="([A-Za-z][^"]*\s[^"]*)"/g;

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else if (entry.isFile() && full.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

function shouldSkipFile(relPath) {
  return (
    relPath.startsWith("features/design-system/") ||
    relPath.includes(".spec.") ||
    relPath.includes(".test.")
  );
}

function isCommentOrImportLine(line) {
  const trimmed = line.trim();
  return (
    trimmed.startsWith("//") ||
    trimmed.startsWith("/*") ||
    trimmed.startsWith("*") ||
    trimmed.startsWith("import ") ||
    trimmed.startsWith("export ")
  );
}

const files = walk(SRC_ROOT);
const findings = [];

for (const file of files) {
  const relPath = path.relative(SRC_ROOT, file).replace(/\\/g, "/");
  if (shouldSkipFile(relPath)) {
    continue;
  }

  const content = fs.readFileSync(file, "utf8");
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const prevLine = i > 0 ? lines[i - 1] : "";
    if (prevLine.includes("i18n-ignore") || line.includes("i18n-ignore")) {
      continue;
    }
    if (isCommentOrImportLine(line)) {
      continue;
    }

    let match;
    JSX_TEXT_RE.lastIndex = 0;
    while ((match = JSX_TEXT_RE.exec(line)) !== null) {
      findings.push(`${relPath}:${i + 1}: JSX text "${match[1].trim()}"`);
    }

    ATTR_RE.lastIndex = 0;
    while ((match = ATTR_RE.exec(line)) !== null) {
      findings.push(`${relPath}:${i + 1}: ${match[1]}="${match[2].trim()}"`);
    }

    const multiMatch = MULTILINE_TEXT_RE.exec(line);
    if (multiMatch) {
      const trimmed = line.trim();
      // Only flag pure JSX text lines (not JS expressions, types, objects, or attributes)
      if (
        !trimmed.includes("=") &&
        !trimmed.includes(":") &&
        !trimmed.includes("(") &&
        !trimmed.includes(")") &&
        !trimmed.includes("{") &&
        !trimmed.includes("}") &&
        !trimmed.includes("<") &&
        !trimmed.includes(">") &&
        !trimmed.startsWith("return ") &&
        !trimmed.startsWith("const ") &&
        !trimmed.startsWith("let ") &&
        !trimmed.startsWith("type ") &&
        !trimmed.startsWith("interface ") &&
        !trimmed.includes(" instanceof ") &&
        !trimmed.startsWith("typeof ") &&
        !trimmed.startsWith("await ") &&
        !trimmed.startsWith("void ") &&
        !trimmed.endsWith("&&") &&
        !trimmed.endsWith("||") &&
        !trimmed.endsWith(";")
      ) {
        findings.push(`${relPath}:${i + 1}: Text node "${multiMatch[1].trim()}"`);
      }
    }
  }
}

if (findings.length > 0) {
  for (const item of findings) {
    console.log(item);
  }
  console.error(`\nFound ${findings.length} potential hardcoded English UI literal(s).`);
  process.exit(1);
}

console.log("i18n:check passed — 0 hardcoded English UI literals found.");
