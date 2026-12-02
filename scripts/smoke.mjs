#!/usr/bin/env node
// Smoke: 对两个 vendored 引擎发起真实 stdio MCP 握手并列出工具（不需要 DSH）。
//
//   node scripts/smoke.mjs           全量（需要插件根目录已 npm install 引擎依赖）
//   node scripts/smoke.mjs py        只测 Python shim 引擎（需要 python 3.8+）
//   node scripts/smoke.mjs game      只测 Node 游戏引擎
//
// 通过标准：两个引擎都握手成功、工具数达标、各做一次真实调用。

import path from "node:path";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { startStdioClient } from "../test/stdio-client.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PY_ENTRY = path.join(ROOT, "vendor", "lmms-mcp-py", "lmms_mcp_server.py");
const GAME_ENTRY = path.join(ROOT, "vendor", "lmms-mcp-server", "server.mjs");
const target = process.argv[2] ?? "all";

async function smokePython() {
  const client = startStdioClient(process.env.PYTHON ?? "python", [PY_ENTRY]);
  try {
    const init = await client.initialize();
    const tools = (await client.request("tools/list", {})).result.tools;
    const created = await client.request("tools/call", {
      name: "new_project",
      arguments: { name: "smoke", tempo: 120 },
    });
    if (created.result.isError) throw new Error(created.result.content[0].text);
    console.log(
      `✔ py shim: ${init.serverInfo.name} ${init.serverInfo.version}, ${tools.length} tools, new_project ok`
    );
    return tools.length >= 40;
  } finally {
    client.child.kill();
  }
}

async function smokeGame() {
  if (!existsSync(path.join(ROOT, "node_modules", "@modelcontextprotocol", "sdk"))) {
    console.log("﹣ game: 引擎依赖未安装（先在插件根目录 npm install）");
    return false;
  }
  const workspace = await mkdtemp(path.join(os.tmpdir(), "dsh-lmms-smoke-"));
  const client = startStdioClient(process.execPath, [GAME_ENTRY], {
    env: { ...process.env, LMMS_WORKSPACE: workspace },
  });
  try {
    const init = await client.initialize();
    const tools = (await client.request("tools/list", {})).result.tools;
    const started = await client.request("tools/call", { name: "get_started", arguments: {} });
    if (started.result.isError) throw new Error(started.result.content[0].text);
    console.log(
      `✔ game: ${init.serverInfo.name}, ${tools.length} tools, get_started ok`
    );
    return tools.length >= 60;
  } finally {
    client.child.kill();
    await rm(workspace, { recursive: true, force: true });
  }
}

let ok = true;
if (target === "all" || target === "py") ok = (await smokePython()) && ok;
if (target === "all" || target === "game") ok = (await smokeGame()) && ok;
console.log(ok ? "SMOKE PASS" : "SMOKE INCOMPLETE");
process.exit(ok ? 0 : 1);
