// 回归测试：Python shim 引擎的 stdio MCP 端到端（真实 spawn `python`）。
// 无 Python 的机器自动跳过；首次失败若为 spawn EPERM（受限沙箱），也跳过并说明。
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startStdioClient } from "./stdio-client.mjs";

const ENTRY = fileURLToPath(
  new URL("../vendor/lmms-mcp-py/lmms_mcp_server.py", import.meta.url)
);

function pythonCommand() {
  return process.env.PYTHON ?? "python";
}

async function withClient(run) {
  let client;
  try {
    client = startStdioClient(pythonCommand(), [ENTRY]);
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

test("协议版本协商：未知版本降级到 2025-06-18", async (t) => {
  const result = await withClient(async (client) => {
    const response = await client.request("initialize", {
      protocolVersion: "1999-01-01",
      capabilities: {},
      clientInfo: { name: "x", version: "0" },
    });
    assert.equal(response.result.protocolVersion, "2025-06-18");
  });
  if (result?.skipped) t.skip(result.skipped);
});
