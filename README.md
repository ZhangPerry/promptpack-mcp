# PromptPack & SKU Guard MCP (`promptpack-mcp`)

[![Listed on mcpservers.org](https://mcpservers.org/badge.svg)](https://mcpservers.org/servers/zhangperry/promptpack-mcp)

A zero-dependency, **100% offline** Model Context Protocol (MCP) stdio server for **VS Code, Cursor, Windsurf, and Claude Desktop**. Bundle local files into clean LLM prompts, redact API keys and PII before they leave your machine, audit CSV/TSV files for Excel SKU corruption traps, and export lossless `.xlsx` workbooks.

## Quick Setup (VS Code / Cursor / Claude Desktop)

### Option A — Instant Run Directly from GitHub (No npm Wait)

```json
{
  "mcpServers": {
    "promptpack": {
      "command": "npx",
      "args": ["-y", "github:ZhangPerry/promptpack-mcp"],
      "env": {
        "PROMPTPACK_PRO_KEY": ""
      }
    }
  }
}
```

### Option B — Standard npm Package (`npx -y promptpack-mcp`)

```json
{
  "mcpServers": {
    "promptpack": {
      "command": "npx",
      "args": ["-y", "promptpack-mcp"],
      "env": {
        "PROMPTPACK_PRO_KEY": ""
      }
    }
  }
}
```

## Included MCP Tools

### Free Forever Core
1. **`pack_context`** — Bundle selected local files into a clean Markdown prompt with automatic token estimation (and optional local secret redaction).
2. **`redact_secrets`** — Mask OpenAI/Anthropic/Stripe keys (`sk-...`), AWS keys (`AKIA...`), GitHub PATs (`ghp_...` / `github_pat_...`), Bearer tokens, JWTs, PEM private keys, `.env` secrets, emails, and phone numbers locally.
3. **`audit_csv_skus`** — Scan CSV/TSV data for leading-zero SKUs (`00127`), 12+ digit numeric IDs (`4901234567890123`), scientific-notation traps (`1E04`), and spreadsheet formula injection risks.

### Optional Lifetime Pro (`$19` One-Time Offline Key — 1 Key Unlocks 4 Apps)
Set `PROMPTPACK_PRO_KEY` to unlock:
4. **`batch_pack_workspace`** — Recursively bundle an entire directory with `.promptignore` filtering, automatic token-budget trimming, and local secret/PII redaction.
5. **`export_lossless_xlsx`** — Generate native OOXML `inlineStr` `.xlsx` workbooks from CSV or JSON rows so Excel never strips leading zeros or corrupts 16-digit IDs.

One `$19` one-time offline key (`PPPRO-XXXX-XXXX-XXXX`, zero subscription) unlocks Pro across **MCP Server + VS Code + Cursor/Windsurf + Obsidian**:
[Get Lifetime Offline Pro Key on Payhip ($19)](https://payhip.com/b/v6hQY)

## Privacy & Architecture
- **Zero Dependencies**: Pure Node.js (`>= 18`), zero third-party packages.
- **100% Local & Offline**: Zero network requests, zero telemetry, zero external servers.


## Glama MCP Directory & Online Inspector
Browse `promptpack-mcp` tools, quality score, and test online via [Glama MCP Servers](https://glama.ai/mcp/servers) and [MCP Inspector](https://glama.ai/mcp/inspector).

## Support
Contact **PerryZ Studio** at `perryzhang6006@gmail.com`.
