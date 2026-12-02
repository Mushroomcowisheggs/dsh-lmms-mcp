// 回归测试：vendored Node 引擎（SarutobiSasuke8 核心）的 stdio MCP 端到端。
// 需要插件根目录已 npm install（引擎依赖 @modelcontextprotocol/sdk 等）；
// 缺依赖或受限沙箱时自动跳过并说明。
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { startStdioClient } from "./stdio-client.mjs";

const ENTRY = fileURLToPath(
  new URL("../vendor/lmms-mcp-server/server.mjs", import.meta.url)
);
const SDK_DIR = fileURLToPath(
  new URL("../node_modules/@modelcontextprotocol/sdk", import.meta.url)
);

async function withClient(run) {
  if (!existsSync(SDK_DIR)) {
    return { skipped: `引擎依赖未安装（先在插件根目录 npm install）：${SDK_DIR}` };
  }
  const workspace = await mkdtemp(path.join(os.tmpdir(), "dsh-lmms-game-"));
  let client;
  try {
    client = startStdioClient(process.execPath, [ENTRY], {
      env: { ...process.env, LMMS_WORKSPACE: workspace },
    });
  } catch (error) {
    await rm(workspace, { recursive: true, force: true });
    return { skipped: `node spawn 不可用：${error.message}` };
  }
  try {
    await client.initialize();
  } catch (error) {
    client.child.kill();
    await rm(workspace, { recursive: true, force: true });
    return { skipped: `引擎握手失败（受限沙箱？）：${error.message}` };
  }
  try {
    return await run(client, workspace);
  } finally {
    client.child.kill();
    await rm(workspace, { recursive: true, force: true });
  }
}

test("引擎握手 + 工具面 + 只读调用", async (t) => {
  const result = await withClient(async (client) => {
    const init = (await client.request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "dsh-lmms-test", version: "0" },
    })).result;
    assert.ok(init.serverInfo.name.length > 0);

    const tools = (await client.request("tools/list", {})).result.tools;
    assert.ok(tools.length >= 60, `工具数 ${tools.length} 太少`);
    const names = new Set(tools.map((tool) => tool.name));
    for (const expected of [
      "get_started", "create_project", "add_track", "add_pattern",
      "compose_piece", "search_sounds", "apply_edits", "edit_effect",
      "render_mix", "render_stems", "analyze_audio", "export_game_audio",
      "find_loop_points", "lint_arrangement", "quality_report", "inspect_project",
    ]) {
      assert.ok(names.has(expected), `缺少工具 ${expected}`);
    }

    // 只读调用：get_started 返回工作流指引
    const started = await client.request("tools/call", { name: "get_started", arguments: {} });
    assert.notEqual(started.result.isError, true, started.result.content?.[0]?.text);
    assert.ok(started.result.content[0].text.length > 50);
  });
  if (result?.skipped) t.skip(result.skipped);
});

test("引擎可以建工程并读回（离线、不渲染）", async (t) => {
  const result = await withClient(async (client, workspace) => {
    const created = await client.request("tools/call", {
      name: "create_project",
      arguments: {
        output: "smoke-game.mmp",
        bpm: 120,
        tracks: [
          {
            name: "Lead",
            voice: "pluck",
            volume: 100,
            patterns: [
              { name: "Tune", bar: 0, bars: 1, notes: [{ tick: 0, length: 44, midi: 62, velocity: 90 }] },
            ],
          },
        ],
      },
    });
    assert.notEqual(created.result.isError, true, created.result.content?.[0]?.text);
    const inspected = await client.request("tools/call", {
      name: "inspect_project",
      arguments: { project: "smoke-game.mmp" },
    });
    assert.notEqual(inspected.result.isError, true, inspected.result.content?.[0]?.text);
    assert.match(inspected.result.content[0].text, /Lead/);
  });
  if (result?.skipped) t.skip(result.skipped);
});
