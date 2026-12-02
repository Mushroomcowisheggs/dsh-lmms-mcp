// 回归测试：两个引擎 tools/list 的 inputSchema 必须可移植（JSON Schema 2020-12 元校验）。
// 背景：zod z.tuple 会产出数组形式的 items（draft-07 元组写法），OpenAI 系 function
// calling 按 2020-12 元校验拒绝，且一个工具 schema 非法会炸掉整轮请求（见
// vendor/lmms-mcp-server/PATCHES.md）。升级 vendored 引擎后本测试是第一道防线。
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { startStdioClient } from "./stdio-client.mjs";
import { lintToolSchema } from "./schema-lint.mjs";

const PY_ENTRY = fileURLToPath(
  new URL("../vendor/lmms-mcp-py/lmms_mcp_server.py", import.meta.url)
);
const GAME_ENTRY = fileURLToPath(
  new URL("../vendor/lmms-mcp-server/server.mjs", import.meta.url)
);
const SDK_DIR = fileURLToPath(
  new URL("../node_modules/@modelcontextprotocol/sdk", import.meta.url)
);

async function toolsFrom(client) {
  return (await client.request("tools/list", {})).result.tools;
}

function assertPortable(tools, label) {
  const problems = [];
  for (const tool of tools) problems.push(...lintToolSchema(tool));
  assert.deepEqual(problems, [], `${label} 存在不可移植 schema:\n${problems.join("\n")}`);
}

test("游戏引擎工具 schema 可移植", async (t) => {
  if (!existsSync(SDK_DIR)) {
    t.skip(`引擎依赖未安装：${SDK_DIR}`);
    return;
  }
  const workspace = await mkdtemp(path.join(os.tmpdir(), "dsh-lmms-lint-"));
  let client;
  try {
    client = startStdioClient(process.execPath, [GAME_ENTRY], {
      env: { ...process.env, LMMS_WORKSPACE: workspace },
    });
    await client.initialize();
  } catch (error) {
    client?.child?.kill();
    await rm(workspace, { recursive: true, force: true });
    t.skip(`引擎握手失败（受限沙箱？）：${error.message}`);
    return;
  }
  try {
    const tools = await toolsFrom(client);
    assert.ok(tools.length >= 60);
    assertPortable(tools, "lmms-game");
  } finally {
    client.child.kill();
    await rm(workspace, { recursive: true, force: true });
  }
});

test("通用编辑引擎（shim）工具 schema 可移植", async (t) => {
  let client;
  try {
    client = startStdioClient(process.env.PYTHON ?? "python", [PY_ENTRY]);
    await client.initialize();
  } catch (error) {
    client?.child?.kill();
    t.skip(`python 握手失败：${error.message}`);
    return;
  }
  try {
    const tools = await toolsFrom(client);
    assert.ok(tools.length >= 40);
    assertPortable(tools, "lmms");
  } finally {
    client.child.kill();
  }
});
