"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { buildXlsxWorkbook } = require("./xlsx_writer");

const PRO_BUY_URL = "https://payhip.com/b/v6hQY";

function fnv1a32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).toUpperCase().padStart(8, "0");
}

function generateProKey(seed) {
  const s = String(seed || "0001").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4).padEnd(4, "0");
  const sig = fnv1a32(`PERRYZ_PROMPTPACK_V1::${s}`);
  return `PPPRO-${s}-${sig.slice(0, 4)}-${sig.slice(4, 8)}`;
}

function verifyProKey(rawKey) {
  if (!rawKey || typeof rawKey !== "string") return false;
  const k = rawKey.trim().toUpperCase();
  const m = /^PPPRO-([A-Z0-9]{4})-([A-F0-9]{4})-([A-F0-9]{4})$/.exec(k);
  if (!m) return false;
  return generateProKey(m[1]) === k;
}

function resolveProActive(explicitKey) {
  return verifyProKey(explicitKey || process.env.PROMPTPACK_PRO_KEY || "");
}

function proRequiredResult(toolName) {
  return {
    ok: false,
    proRequired: true,
    tool: toolName,
    message: `The '${toolName}' tool requires an optional one-time offline Pro key ($19, zero subscription — unlocks MCP Server, VS Code, Cursor/Windsurf, and Obsidian). Set environment variable PROMPTPACK_PRO_KEY=PPPRO-XXXX-XXXX-XXXX. Get your lifetime key here: ${PRO_BUY_URL}`,
    purchaseUrl: PRO_BUY_URL
  };
}

function estimateTokens(text) {
  return Math.ceil(String(text || "").length / 4);
}

const SECRET_RULES = [
  { name: "PEM_PRIVATE_KEY", re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g },
  { name: "AWS_ACCESS_KEY", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { name: "GITHUB_TOKEN", re: /\b(?:ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/g },
  { name: "SLACK_TOKEN", re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { name: "API_SK_KEY", re: /\b(?:sk-(?:ant-|proj-|live-|test-)?[A-Za-z0-9_-]{20,}|pk_(?:live|test)_[A-Za-z0-9]{20,})\b/g },
  { name: "BEARER_TOKEN", re: /\bBearer\s+[A-Za-z0-9._-]{16,}\b/gi },
  { name: "JWT_TOKEN", re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  { name: "ENV_SECRET", re: /(\b[A-Z0-9_]*(?:API_KEY|SECRET|TOKEN|PASSWORD|PRIVATE_KEY)\b\s*[:=]\s*["']?)([^\s"'`#]{8,})(["']?)/gi }
];

const PII_RULES = [
  { name: "EMAIL", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { name: "PHONE", re: /(?<!\d)(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}(?!\d)/g }
];

function redactSecrets(text, { redactPii = true } = {}) {
  let out = String(text || "");
  let redactedCount = 0;
  const matchedRules = new Set();

  for (const rule of SECRET_RULES) {
    if (rule.name === "ENV_SECRET") {
      out = out.replace(rule.re, (full, prefix, val, suffix) => {
        if (/^\[REDACTED|^example|^placeholder/i.test(val)) return full;
        redactedCount += 1;
        matchedRules.add(rule.name);
        return `${prefix}[REDACTED_SECRET]${suffix}`;
      });
    } else {
      out = out.replace(rule.re, () => {
        redactedCount += 1;
        matchedRules.add(rule.name);
        return "[REDACTED_SECRET]";
      });
    }
  }

  if (redactPii) {
    for (const rule of PII_RULES) {
      out = out.replace(rule.re, () => {
        redactedCount += 1;
        matchedRules.add(rule.name);
        return `[REDACTED_${rule.name}]`;
      });
    }
  }

  return {
    redactedText: out,
    redactedCount,
    matchedRules: Array.from(matchedRules)
  };
}

function guessFence(filePath) {
  const ext = path.extname(String(filePath || "")).toLowerCase().replace(/^\./, "");
  const map = {
    js: "javascript", mjs: "javascript", cjs: "javascript", ts: "typescript", tsx: "tsx",
    py: "python", json: "json", md: "markdown", yml: "yaml", yaml: "yaml",
    html: "html", css: "css", sql: "sql", sh: "bash", csv: "csv"
  };
  return map[ext] || "";
}

function packContext({ files = [], promptPreset = "", redact = false } = {}) {
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error("files must be a non-empty array of local file paths");
  }
  const parts = [];
  if (promptPreset && String(promptPreset).trim()) {
    parts.push(`# System Prompt\n\n${String(promptPreset).trim()}`);
  }
  const included = [];
  let totalRedacted = 0;

  for (const fp of files) {
    const abs = path.resolve(String(fp));
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      throw new Error(`File not found: ${fp}`);
    }
    let content = fs.readFileSync(abs, "utf-8");
    if (redact) {
      const r = redactSecrets(content, { redactPii: true });
      content = r.redactedText;
      totalRedacted += r.redactedCount;
    }
    const fence = guessFence(abs);
    parts.push(`## File: ${fp}\n\n\`\`\`${fence}\n${content}\n\`\`\``);
    included.push(fp);
  }

  const markdown = parts.join("\n\n");
  return {
    ok: true,
    fileCount: included.length,
    charCount: markdown.length,
    estimatedTokens: estimateTokens(markdown),
    redactedCount: totalRedacted,
    markdown
  };
}

function parseDelimitedText(raw, delimiter) {
  const src = String(raw || "").replace(/^\uFEFF/, "");
  const sep = delimiter || (src.split(/\r?\n/)[0].includes("\t") ? "\t" : ",");
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && src[i + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c !== ""));
}

function auditCsvSkus({ csvText, filePath, delimiter } = {}) {
  let raw = csvText;
  if (!raw && filePath) {
    const abs = path.resolve(String(filePath));
    if (!fs.existsSync(abs)) throw new Error(`CSV file not found: ${filePath}`);
    raw = fs.readFileSync(abs, "utf-8");
  }
  if (!raw || !String(raw).trim()) {
    throw new Error("Provide either csvText or filePath");
  }

  const rows = parseDelimitedText(raw, delimiter);
  const headers = rows[0] || [];
  const issues = [];
  const summaryByType = {
    LEADING_ZERO_SKU: 0,
    LONG_NUMERIC_ID: 0,
    SCIENTIFIC_NOTATION_TRAP: 0,
    FORMULA_INJECTION: 0
  };

  for (let r = 1; r < rows.length; r += 1) {
    const row = rows[r];
    for (let c = 0; c < row.length; c += 1) {
      const val = String(row[c] ?? "").trim();
      if (!val) continue;
      const header = headers[c] || `col_${c + 1}`;
      if (/^0\d+$/.test(val)) {
        summaryByType.LEADING_ZERO_SKU += 1;
        issues.push({ row: r + 1, col: c + 1, header, value: val, riskType: "LEADING_ZERO_SKU" });
      } else if (/^\d{12,}$/.test(val)) {
        summaryByType.LONG_NUMERIC_ID += 1;
        issues.push({ row: r + 1, col: c + 1, header, value: val, riskType: "LONG_NUMERIC_ID" });
      } else if (/^\d+(?:\.\d+)?[eE][+-]?\d+$/.test(val)) {
        summaryByType.SCIENTIFIC_NOTATION_TRAP += 1;
        issues.push({ row: r + 1, col: c + 1, header, value: val, riskType: "SCIENTIFIC_NOTATION_TRAP" });
      } else if (/^[=+\-@]/.test(val) && !/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(val)) {
        summaryByType.FORMULA_INJECTION += 1;
        issues.push({ row: r + 1, col: c + 1, header, value: val, riskType: "FORMULA_INJECTION" });
      }
    }
  }

  return {
    ok: true,
    rowCount: rows.length,
    colCount: headers.length,
    issueCount: issues.length,
    summaryByType,
    issues
  };
}

const DEFAULT_IGNORES = [".git", "node_modules", "dist", "build", ".next", "package-lock.json", "*.png", "*.jpg", "*.jpeg", "*.gif", "*.webp", "*.zip", "*.xlsx", "*.pdf", "*.exe"];

function matchesIgnore(relPath, patterns) {
  const norm = String(relPath || "").replace(/\\/g, "/");
  const base = path.posix.basename(norm);
  for (const raw of patterns) {
    const p = String(raw || "").trim().replace(/^\.?\//, "").replace(/\/+$/, "");
    if (!p || p.startsWith("#")) continue;
    if (p.startsWith("*.")) {
      if (norm.toLowerCase().endsWith(p.slice(1).toLowerCase())) return true;
    } else if (norm === p || base === p || norm.startsWith(p + "/") || norm.includes("/" + p + "/")) {
      return true;
    }
  }
  return false;
}

function batchPackWorkspace({
  rootDir,
  tokenBudget = 16000,
  ignorePatterns = [],
  redactSecrets: doRedact = true,
  redactPii = true,
  maxFiles = 200,
  promptPreset = "",
  proKey
} = {}) {
  if (!resolveProActive(proKey)) return proRequiredResult("batch_pack_workspace");
  if (!rootDir) throw new Error("rootDir is required");
  const absRoot = path.resolve(String(rootDir));
  if (!fs.existsSync(absRoot) || !fs.statSync(absRoot).isDirectory()) {
    throw new Error(`Directory not found: ${rootDir}`);
  }

  const patterns = [...DEFAULT_IGNORES, ...(Array.isArray(ignorePatterns) ? ignorePatterns : [])];
  const promptIgnorePath = path.join(absRoot, ".promptignore");
  if (fs.existsSync(promptIgnorePath)) {
    fs.readFileSync(promptIgnorePath, "utf-8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"))
      .forEach((l) => patterns.push(l));
  }

  const collected = [];
  let skippedFiles = 0;

  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      const rel = path.relative(absRoot, full).replace(/\\/g, "/");
      if (matchesIgnore(rel, patterns)) {
        skippedFiles += 1;
        continue;
      }
      if (ent.isDirectory()) {
        walk(full);
      } else if (ent.isFile()) {
        if (collected.length < maxFiles) collected.push({ full, rel });
        else skippedFiles += 1;
      }
    }
  }
  walk(absRoot);

  const parts = [];
  if (promptPreset && String(promptPreset).trim()) {
    parts.push(`# System Prompt\n\n${String(promptPreset).trim()}`);
  }
  let usedTokens = estimateTokens(parts.join("\n\n"));
  let totalRedacted = 0;
  let truncated = false;
  const includedFiles = [];

  for (const item of collected) {
    let raw = fs.readFileSync(item.full, "utf-8");
    if (raw.includes("\u0000")) {
      skippedFiles += 1;
      continue;
    }
    if (doRedact) {
      const r = redactSecrets(raw, { redactPii });
      raw = r.redactedText;
      totalRedacted += r.redactedCount;
    }
    const fence = guessFence(item.rel);
    const block = `## File: ${item.rel}\n\n\`\`\`${fence}\n${raw}\n\`\`\``;
    const blockTokens = estimateTokens(block);
    if (tokenBudget > 0 && usedTokens + blockTokens > tokenBudget) {
      const remainingChars = Math.max(0, (tokenBudget - usedTokens) * 4);
      if (remainingChars > 80) {
        parts.push(block.slice(0, remainingChars) + "\n... [TRUNCATED TO TOKEN BUDGET]");
        includedFiles.push(item.rel);
      }
      truncated = true;
      break;
    }
    parts.push(block);
    usedTokens += blockTokens;
    includedFiles.push(item.rel);
  }

  const markdown = parts.join("\n\n");
  return {
    ok: true,
    rootDir: absRoot,
    includedFiles,
    includedCount: includedFiles.length,
    skippedFiles,
    truncated,
    redactedCount: totalRedacted,
    estimatedTokens: estimateTokens(markdown),
    markdown
  };
}

function exportLosslessXlsx({ outputPath, csvText, rows, records, sheetName = "Sheet1", proKey } = {}) {
  if (!resolveProActive(proKey)) return proRequiredResult("export_lossless_xlsx");
  if (!outputPath) throw new Error("outputPath is required");

  let tableRows = null;
  if (Array.isArray(rows) && rows.length > 0) {
    tableRows = rows;
  } else if (Array.isArray(records) && records.length > 0) {
    const headers = Array.from(new Set(records.flatMap((obj) => Object.keys(obj || {}))));
    tableRows = [headers, ...records.map((obj) => headers.map((h) => (obj && obj[h] != null ? String(obj[h]) : "")))];
  } else if (csvText && String(csvText).trim()) {
    tableRows = parseDelimitedText(csvText);
  } else {
    throw new Error("Provide one of csvText, rows, or records");
  }

  const absOut = path.resolve(String(outputPath));
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  const built = buildXlsxWorkbook([{ name: sheetName, rows: tableRows }], { protectText: true });
  fs.writeFileSync(absOut, built.buffer);

  return {
    ok: true,
    outputPath: absOut,
    bytes: built.buffer.length,
    rowCount: tableRows.length,
    protectedCells: built.protectedCells,
    sheetName: built.sheetNames[0]
  };
}

module.exports = {
  PRO_BUY_URL,
  generateProKey,
  verifyProKey,
  estimateTokens,
  redactSecrets,
  packContext,
  auditCsvSkus,
  batchPackWorkspace,
  exportLosslessXlsx
};
