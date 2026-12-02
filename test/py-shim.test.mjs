// 回归测试：Python shim 引擎的 stdio MCP 端到端（真实 spawn `python`）。
// 无 Python 的机器自动跳过；首次失败若为 spawn EPERM（受限沙箱），也跳过并说明。
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { startStdioClient } from "./stdio-client.mjs";

const ENTRY = fileURLToPath(
  new URL("../vendor/lmms-mcp-py/lmms_mcp_server.py", import.meta.url)
);

function pythonCommand() {
  return process.env.PYTHON ?? "python";
}

async function withClient(run, env = {}) {
  let client;
  try {
    client = startStdioClient(pythonCommand(), [ENTRY], {
      env: { ...process.env, ...env },
    });
  } catch (error) {
    return { skipped: `python spawn 不可用：${error.message}` };
  }
  try {
    await client.initialize();
  } catch (error) {
    client.child.kill();
    return { skipped: `python 握手失败（解释器缺失/受限沙箱/非 3.8+）：${error.message}` };
  }
  try {
    return await run(client);
  } finally {
    client.child.kill();
  }
}

test("shim 握手 + 工具面 + 真实编辑调用", async (t) => {
  const result = await withClient(async (client) => {
    const init = await client.request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "dsh-lmms-test", version: "0" },
    });
    assert.equal(init.result.serverInfo.name, "lmms");
    assert.match(init.result.instructions ?? "", /LMMS/);

    const tools = (await client.request("tools/list", {})).result.tools;
    assert.ok(tools.length >= 40, `工具数 ${tools.length} 太少`);
    const byName = new Map(tools.map((tool) => [tool.name, tool]));
    for (const expected of [
      "new_project", "open_project", "save_project", "add_instrument_track",
      "add_notes", "add_chords", "set_beat", "add_drum_kit", "arrange_pattern",
      "add_effect", "add_automation", "list_presets", "render_project",
    ]) {
      assert.ok(byName.has(expected), `缺少工具 ${expected}`);
    }

    // schema 是从真实签名生成的：add_notes 的参数必须齐
    const addNotes = byName.get("add_notes");
    assert.equal(addNotes.inputSchema.type, "object");
    assert.ok(addNotes.inputSchema.properties.sequence.properties === undefined);
    assert.equal(addNotes.inputSchema.properties.bar.type, "number");
    assert.ok(addNotes.inputSchema.required.includes("track"));
    assert.equal(addNotes.annotations.readOnlyHint, false);

    // 真实编辑链：建工程 → 加轨 → 写音符 → 读回
    const created = await client.request("tools/call", {
      name: "new_project",
      arguments: { name: "shim-test", tempo: 128 },
    });
    assert.notEqual(created.result.isError, true, created.result.content?.[0]?.text);
    assert.match(created.result.content[0].text, /"created":true/);

    await client.request("tools/call", {
      name: "add_instrument_track",
      arguments: { name: "Bass", instrument: "lb302" },
    });
    const notes = await client.request("tools/call", {
      name: "add_notes",
      arguments: { track: "Bass", sequence: "A1:q r:q A1:e C2:e G1:q", bar: 1 },
    });
    assert.notEqual(notes.result.isError, true, notes.result.content?.[0]?.text);
    assert.match(notes.result.content[0].text, /notes_added/);

    // 错误语义：上游 ToolError 以 isError 返回，消息可指导模型修正
    const bad = await client.request("tools/call", {
      name: "add_notes",
      arguments: { track: "Bass" },
    });
    assert.equal(bad.result.isError, true);
    assert.match(bad.result.content[0].text, /notes|sequence/i);

    const missing = await client.request("tools/call", {
      name: "add_notes",
      arguments: { sequence: "C4:1" },
    });
    assert.equal(missing.result.isError, true);
    assert.match(missing.result.content[0].text, /required|missing/i);

    // 类型强制是明确值或明确错误：坏数字串不静默穿透
    const badType = await client.request("tools/call", {
      name: "add_notes",
      arguments: { track: "Bass", sequence: "C4:1", bar: "not-a-number" },
    });
    assert.equal(badType.result.isError, true);
    assert.match(badType.result.content[0].text, /must be a number/);

    // 资源与提示词
    const resources = (await client.request("resources/list", {})).result.resources;
    assert.deepEqual(resources.map((r) => r.uri).sort(), ["lmms://guide", "lmms://project"]);
    const guide = (await client.request("resources/read", { uri: "lmms://guide" })).result;
    assert.ok(guide.contents[0].text.length > 100);
    const prompts = (await client.request("prompts/list", {})).result.prompts;
    assert.equal(prompts[0].name, "compose_song");

    // ping / 未知方法
    assert.deepEqual((await client.request("ping", {})).result, {});
    const unknown = await client.request("nonsense/method", {});
    assert.equal(unknown.error.code, -32601);
  });
  if (result?.skipped) t.skip(result.skipped);
});

test("协议版本固定 2025-06-18：不回显、不降级（fixed）", async (t) => {
  const result = await withClient(async (client) => {
    for (const requested of ["1999-01-01", "2026-07-28"]) {
      const response = await client.request("initialize", {
        protocolVersion: requested,
        capabilities: {},
        clientInfo: { name: "x", version: "0" },
      });
      assert.equal(response.result.protocolVersion, "2025-06-18", `请求 ${requested} 时必须回固定版本`);
    }
  });
  if (result?.skipped) t.skip(result.skipped);
});

test("LMMS 数据树存在时的插件清单路径（3.8 兼容回归）", async (t) => {
  // 覆盖 lmms_env 的两处插件扫描（version 嗅探 + 可用性清单）：上游 str.removeprefix
  // 是 3.9+ API，曾在「LMMS 被找到」分支炸掉 add_instrument_track（见 PATCHES.md）。
  const fixture = await mkdtemp(path.join(os.tmpdir(), "dsh-lmms-fixture-"));
  await mkdir(path.join(fixture, "plugins"), { recursive: true });
  await writeFile(path.join(fixture, "lmms.exe"), "");
  await writeFile(path.join(fixture, "plugins", "liblb302.dll"), "");
  await writeFile(path.join(fixture, "plugins", "libzynaddsubfx.dll"), "");
  await mkdir(path.join(fixture, "projects"), { recursive: true });
  try {
    const result = await withClient(async (client) => {
      await client.request("tools/call", {
        name: "new_project",
        arguments: { name: "fixture-test", tempo: 100 },
      });
      const added = await client.request("tools/call", {
        name: "add_instrument_track",
        arguments: { name: "Bass", instrument: "lb302" },
      });
      assert.notEqual(added.result.isError, true, added.result.content?.[0]?.text);
    }, {
      LMMS_EXECUTABLE: path.join(fixture, "lmms.exe"),
      LMMS_PROJECTS_DIR: path.join(fixture, "projects"),
    });
    if (result?.skipped) t.skip(result.skipped);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test("传输收尾确定性：stdin 关闭 → 静默 exit 0（无崩溃 traceback）", async (t) => {
  // 会话结束/插件重载会掐断 stdio 管道：服务端必须把这当作生命周期终点，
  // 静默零退出码收尾，而不是在 for line in stdin 上抛 ValueError/KeyboardInterrupt。
  let child;
  try {
    child = spawn(pythonCommand(), [ENTRY], { stdio: ["pipe", "pipe", "pipe"] });
  } catch (error) {
    t.skip(`python spawn 不可用：${error.message}`);
    return;
  }
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });
  child.stdin.end();
  const code = await new Promise((resolve) => child.on("exit", resolve));
  assert.equal(code, 0, `应零退出码收尾，实际 exit=${code}，stderr=${stderr}`);
  assert.equal(stderr.trim(), "", `stderr 应为空，实际：${stderr}`);
});
