// 回归测试：插件入口 apply() 的核心契约——「/lmms 才挂载、常态零工具、随会话作用域」。
//
// lib/index.js 依赖 DSH 运行时（@deepseek-ai/dsh-*），这里用 test/stubs 的加载器钩子
// 换成最小替身，在无 DSH 的情况下验证：
// - skill 提供方 user-invocable-only（模型目录不可见，模型无法触发）；
// - 无手势 → 不挂载任何 MCP、不注册任何工具（常态零常驻）；
// - /lmms 手势 → 在该 Agent 作用域挂载两个 vendored 引擎 + lmms_status，
//   环境变量（LMMS_WORKSPACE / LMMS_PROJECTS_DIR）随会话工作目录自动设置；
// - 同一 Agent 只挂载一次；不同 Agent 互不泄漏（会话作用域）；
// - 路径 /usr/bin、分数 5/8 等不误触发。
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import { register } from "node:module";

register("./stubs/loader-hook.mjs", import.meta.url);
const { apply, name, inject } = await import("../lib/index.js");

const userMessage = (text) => ({
  source: { kind: "user" },
  content: [{ type: "text", text }],
});

function makeCtx() {
  const calls = { plugins: [], tools: [], providers: [], listeners: [] };
  const ctx = {
    plugin: (plugin, pluginConfig) => {
      calls.plugins.push({ plugin, pluginConfig });
      return Promise.resolve();
    },
    tools: { register: (tool) => calls.tools.push(tool) },
    skills: { registerProvider: (factory) => calls.providers.push(factory) },
    on: (event, listener) => calls.listeners.push({ event, listener }),
  };
  return { ctx, calls };
}

function makeAgent(cwd, headerExtra = {}) {
  const scoped = makeCtx();
  return {
    session: { header: { cwd, ...headerExtra } },
    ctx: scoped.ctx,
    calls: scoped.calls,
  };
}

/** 按 waterfall 语义串起所有 agent/pre-step 监听器并触发一次。 */
async function firePreStep(calls, { agent, messages }) {
  const payload = { agent, messages, signal: { throwIfAborted() {} } };
  let chain = async () => ({ kind: "enter", messages: [] });
  for (const { event, listener } of calls.listeners) {
    if (event !== "agent/pre-step") continue;
    const next = chain;
    chain = () => listener(payload, next);
  }
  return chain();
}

/** 触发 agent/created（serial 监听，逐个 await）。 */
async function fireCreated(calls, agent) {
  for (const { event, listener } of calls.listeners) {
    if (event !== "agent/created") continue;
    await listener({ agent, source: "fresh" });
  }
}

/** 触发 agent/disposed（emit 监听）。 */
function fireDisposed(calls, agent) {
  for (const { event, listener } of calls.listeners) {
    if (event !== "agent/disposed") continue;
    listener({ agent });
  }
}

/** 造一个假 Python 解释器文件（绝对路径只做存在性检查，不 spawn）。 */
async function fakePython(parent) {
  const file = path.join(parent, "python-fake.exe");
  await writeFile(file, "");
  return file;
}

test("导出面不变：name / inject", () => {
  assert.equal(name, "lmms-mcp");
  assert.deepEqual([...inject].sort(), ["skills", "tools"]);
});

test("skill 提供方 user-invocable-only，正文可读", async () => {
  const { ctx, calls } = makeCtx();
  apply(ctx, {});
  assert.equal(calls.providers.length, 1);
  const provider = calls.providers[0]();
  const candidates = await provider.list();
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].name, "lmms");
  assert.equal(candidates[0].invocation.modelInvocable, false);
  assert.equal(candidates[0].invocation.userInvocable, true);
  const skill = await provider.get(candidates[0]);
  assert.match(skill.content, /LMMS/);
  assert.match(skill.content, /mcp__lmms/);
});

test("常态零常驻：无手势不挂载、不注册工具", async () => {
  const { ctx, calls } = makeCtx();
  apply(ctx, {});
  const agent = makeAgent(os.tmpdir());
  await firePreStep(calls, {
    agent,
    messages: [userMessage("帮我看看这个工程"), userMessage("打开 /usr/bin 里的文件 5/8 拍")],
  });
  assert.equal(agent.calls.plugins.length, 0);
  assert.equal(agent.calls.tools.length, 0);
});

test("/lmms 手势 → 挂载双引擎 + lmms_status，环境随会话工作区", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "dsh-lmms-entry-"));
  const python = await fakePython(tmp);
  try {
    const { ctx, calls } = makeCtx();
    apply(ctx, { python, toolCallTimeoutMs: 123456 });
    const agent = makeAgent(tmp);
    await firePreStep(calls, { agent, messages: [userMessage("/lmms 做个 8 小节的 loop")] });

    // 两个 MCP 子插件 + 一个诊断工具
    assert.equal(agent.calls.plugins.length, 2);
    assert.equal(agent.calls.tools.length, 1);
    assert.equal(agent.calls.tools[0].name, "lmms_status");

    const workspace = path.join(tmp, "lmms-projects");
    const [game, edit] = agent.calls.plugins.map((entry) => entry.pluginConfig);
    assert.equal(game.serverName, "lmms-game");
    assert.equal(game.transport, "stdio");
    assert.equal(game.command, process.execPath);
    assert.ok(game.args[0].endsWith(path.join("vendor", "lmms-mcp-server", "server.mjs")));
    assert.equal(game.env.LMMS_WORKSPACE, workspace);
    assert.equal(game.toolCallTimeoutMs, 123456);
    assert.equal(game.failOnStartupError, false);
    assert.equal(game.reconnect.enabled, true);

    assert.equal(edit.serverName, "lmms");
    assert.equal(edit.command, python);
    assert.ok(edit.args[0].endsWith(path.join("vendor", "lmms-mcp-py", "lmms_mcp_server.py")));
    assert.equal(edit.env.LMMS_PROJECTS_DIR, workspace);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("同一 Agent 只挂载一次；不同 Agent 各自挂载（会话作用域）", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "dsh-lmms-scope-"));
  const python = await fakePython(tmp);
  try {
    const { ctx, calls } = makeCtx();
    apply(ctx, { python });
    const first = makeAgent(tmp);
    await firePreStep(calls, { agent: first, messages: [userMessage("/lmms")] });
    await firePreStep(calls, { agent: first, messages: [userMessage("/lmms 再来一段")] });
    assert.equal(first.calls.plugins.length, 2, "同一 Agent 不重复挂载");

    const second = makeAgent(tmp);
    await firePreStep(calls, { agent: second, messages: [userMessage("/lmms")] });
    assert.equal(second.calls.plugins.length, 2, "新 Agent 重新挂载");
    assert.equal(second.calls.plugins[0].pluginConfig.serverName, "lmms-game");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("reject 的回合与非用户消息不触发挂载", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "dsh-lmms-reject-"));
  const python = await fakePython(tmp);
  try {
    const { ctx, calls } = makeCtx();
    apply(ctx, { python });
    const agent = makeAgent(tmp);

    // 让 next() 返回 reject 决策
    let chain = async () => ({ kind: "reject", reason: "test" });
    const payload = {
      agent,
      messages: [userMessage("/lmms")],
      signal: { throwIfAborted() {} },
    };
    for (const { event, listener } of calls.listeners) {
      if (event !== "agent/pre-step") continue;
      const next = chain;
      chain = () => listener(payload, next);
    }
    const decision = await chain();
    assert.equal(decision.kind, "reject");
    assert.equal(agent.calls.plugins.length, 0);

    await firePreStep(calls, {
      agent,
      messages: [{ source: { kind: "assistant" }, content: [{ type: "text", text: "/lmms" }] }],
    });
    assert.equal(agent.calls.plugins.length, 0);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("lmms_status 结果是 lossless JSON 且带就绪判定", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "dsh-lmms-status-"));
  const python = await fakePython(tmp);
  try {
    const { ctx, calls } = makeCtx();
    apply(ctx, { python });
    const agent = makeAgent(tmp);
    await firePreStep(calls, { agent, messages: [userMessage("/lmms")] });
    const status = agent.calls.tools[0];
    const value = await status.execute({}, {});
    for (const [key, entry] of Object.entries(status.output.schema.properties)) {
      assert.ok(entry.required ? key in value : true, `missing ${key}`);
      assert.notEqual(value[key], undefined, `${key} must not be undefined`);
    }
    assert.equal(value.gameEngine, "ready");
    assert.equal(value.editEngine, "ready");
    assert.equal(value.workspace, path.join(tmp, "lmms-projects"));
    const text = status.output.render({}, value)[0].text;
    assert.match(text, /mcp__lmms-game__\*/);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("子 Agent 继承：父挂载 → subagent/fork 孙链全挂载", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "dsh-lmms-inherit-"));
  const python = await fakePython(tmp);
  try {
    const { ctx, calls } = makeCtx();
    apply(ctx, { python });
    const parent = makeAgent(tmp, { id: "s-parent" });
    await firePreStep(calls, { agent: parent, messages: [userMessage("/lmms 做音乐")] });
    assert.equal(parent.calls.plugins.length, 2);

    const child = makeAgent(tmp, { id: "s-child", parentSession: "s-parent", origin: "subagent" });
    await fireCreated(calls, child);
    assert.equal(child.calls.plugins.length, 2, "子 Agent 应继承挂载");
    assert.equal(child.calls.tools[0]?.name, "lmms_status");

    const grand = makeAgent(tmp, { id: "s-grand", parentSession: "s-child", origin: "subagent" });
    await fireCreated(calls, grand);
    assert.equal(grand.calls.plugins.length, 2, "孙 Agent 应沿血缘链继承");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("父未挂载/根 Agent → 不继承、不挂载（委派 prompt 无法伪造触发）", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "dsh-lmms-noinherit-"));
  const python = await fakePython(tmp);
  try {
    const { ctx, calls } = makeCtx();
    apply(ctx, { python });

    const orphan = makeAgent(tmp, { id: "s-orphan", parentSession: "s-unknown", origin: "subagent" });
    await fireCreated(calls, orphan);
    assert.equal(orphan.calls.plugins.length, 0, "父未挂载的子 Agent 不得挂载");

    const root = makeAgent(tmp, { id: "s-root" });
    await fireCreated(calls, root);
    assert.equal(root.calls.plugins.length, 0, "根 Agent 不因 created 事件挂载");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("agent/disposed 清理簿记：同 id 复用不误继承", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "dsh-lmms-dispose-"));
  const python = await fakePython(tmp);
  try {
    const { ctx, calls } = makeCtx();
    apply(ctx, { python });
    const parent = makeAgent(tmp, { id: "s-recycled" });
    await firePreStep(calls, { agent: parent, messages: [userMessage("/lmms")] });
    assert.equal(parent.calls.plugins.length, 2);
    fireDisposed(calls, parent);

    const child = makeAgent(tmp, { id: "s-late", parentSession: "s-recycled", origin: "subagent" });
    await fireCreated(calls, child);
    assert.equal(child.calls.plugins.length, 0, "父销毁后不得再有继承");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
