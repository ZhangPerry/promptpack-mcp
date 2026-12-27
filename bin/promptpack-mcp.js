#!/usr/bin/env node
"use strict";

const {
  packContext,
  redactSecrets,
  auditCsvSkus,
  batchPackWorkspace,
  exportLosslessXlsx
} = require("../lib/engine");

const SERVER_INFO = {
  name: "promptpack-mcp",
  version: "1.0.0"
};

const TOOLS = [
  {
    name: "pack_context",
    description: "Bundle selected local files into a clean Markdown LLM prompt with automatic token estimation (Free).",
    inputSchema: {
      type: "object",
      properties: {
        files: { type: "array", items: { type: "string" }, description: "Local file paths to bundle." },
        promptPreset: { type: "string", description: "Optional system prompt header." },
        redact: { type: "boolean", description: "Optionally redact secrets and PII before returning." }
      },
      required: ["files"]
    }
  },
  {
    name: "redact_secrets",
    description: "Locally redact API keys (OpenAI/Anthropic/AWS/GitHub/Stripe), Bearer tokens, JWTs, PEM private keys, .env secrets, emails, and phone numbers (Free).",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", description: "Raw text to redact locally." },
        redactPii: { type: "boolean", description: "Also redact email addresses and phone numbers (default true)." }
      },
      required: ["text"]
    }
  },
  {
    name: "audit_csv_skus",
    description: "Audit CSV/TSV content or file for leading-zero SKUs (00127), 12+ digit numeric IDs, scientific-notation traps (1E04), and formula injection risks (Free).",
    inputSchema: {
      type: "object",
      properties: {
        csvText: { type: "string", description: "Raw CSV or TSV string." },
        filePath: { type: "string", description: "Optional local CSV/TSV file path." },
        delimiter: { type: "string", description: "Optional delimiter override (',' or '\\t')." }
      }
    }
  },
  {
    name: "batch_pack_workspace",
    description: "Recursively bundle a local directory with .promptignore filtering, token-budget trimming, and local secret/PII redaction (Pro via PROMPTPACK_PRO_KEY).",
    inputSchema: {
      type: "object",
      properties: {
        rootDir: { type: "string", description: "Directory path to scan and bundle." },
        tokenBudget: { type: "number", description: "Maximum estimated token budget (default 16000)." },
        ignorePatterns: { type: "array", items: { type: "string" }, description: "Extra ignore glob/folder rules." },
        redactSecrets: { type: "boolean", description: "Redact secrets locally (default true)." },
        redactPii: { type: "boolean", description: "Redact emails and phone numbers (default true)." },
        maxFiles: { type: "number", description: "Maximum file count (default 200)." },
        promptPreset: { type: "string", description: "Optional system prompt header." }
      },
      required: ["rootDir"]
    }
  },
  {
    name: "export_lossless_xlsx",
    description: "Export CSV or JSON rows into a native OOXML inlineStr .xlsx workbook that locks leading-zero SKUs and 16-digit IDs as text (Pro via PROMPTPACK_PRO_KEY).",
    inputSchema: {
      type: "object",
      properties: {
        outputPath: { type: "string", description: "Target .xlsx file path." },
        csvText: { type: "string", description: "Raw CSV/TSV text to convert." },
        rows: { type: "array", items: { type: "array", items: { type: "string" } }, description: "2D array of rows." },
        records: { type: "array", items: { type: "object" }, description: "Array of JSON objects." },
        sheetName: { type: "string", description: "Worksheet name (default Sheet1)." }
      },
      required: ["outputPath"]
    }
  }
];

function sendMessage(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

function handleRequest(req) {
  if (!req || typeof req !== "object") return;
  const { id, method, params } = req;

  if (method === "notifications/initialized" || id === undefined || id === null) {
    return;
  }

  try {
    if (method === "initialize") {
      sendMessage({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: (params && params.protocolVersion) || "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO
        }
      });
      return;
    }

    if (method === "ping") {
      sendMessage({ jsonrpc: "2.0", id, result: {} });
      return;
    }

    if (method === "tools/list") {
      sendMessage({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
      return;
    }

    if (method === "tools/call") {
      const name = params && params.name;
      const args = (params && params.arguments) || {};
      let data;
      if (name === "pack_context") data = packContext(args);
      else if (name === "redact_secrets") data = redactSecrets(args.text, { redactPii: args.redactPii !== false });
      else if (name === "audit_csv_skus") data = auditCsvSkus(args);
      else if (name === "batch_pack_workspace") data = batchPackWorkspace(args);
      else if (name === "export_lossless_xlsx") data = exportLosslessXlsx(args);
      else {
        sendMessage({
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Unknown tool: ${name}` }
        });
        return;
      }

      sendMessage({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
          isError: data && data.ok === false && !data.proRequired ? true : false
        }
      });
      return;
    }

    sendMessage({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` }
    });
  } catch (err) {
    sendMessage({
      jsonrpc: "2.0",
      id,
      result: {
        content: [{ type: "text", text: JSON.stringify({ ok: false, error: err.message || String(err) }) }],
        isError: true
      }
    });
  }
}

let buffer = "";
process.stdin.setEncoding("utf-8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  while (true) {
    const trimmed = buffer.trimStart();
    if (trimmed.startsWith("Content-Length:")) {
      const sepIdx = buffer.indexOf("\r\n\r\n");
      if (sepIdx === -1) break;
      const header = buffer.slice(0, sepIdx);
      const m = /Content-Length:\s*(\d+)/i.exec(header);
      if (!m) { buffer = buffer.slice(sepIdx + 4); continue; }
      const len = Number(m[1]);
      const bodyStart = sepIdx + 4;
      if (Buffer.byteLength(buffer.slice(bodyStart), "utf-8") < len) break;
      const body = buffer.slice(bodyStart, bodyStart + len);
      buffer = buffer.slice(bodyStart + len);
      try { handleRequest(JSON.parse(body)); } catch {}
    } else {
      const nl = buffer.indexOf("\n");
      if (nl === -1) break;
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      try { handleRequest(JSON.parse(line)); } catch {}
    }
  }
});
