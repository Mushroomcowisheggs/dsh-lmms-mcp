import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import z from "@deepseek-ai/schemastery";
import { defineTool } from "@deepseek-ai/dsh-tools";
import * as mcpClient from "@deepseek-ai/dsh-mcp-client";
import { gestureInvokes } from "./gesture.js";
import { findLmmsExecutable } from "./lmms-path.js";

const execFileAsync = promisify(execFile);

/**
 * dsh-lmms-mcp: DeepSeek Harness 插件——「`/lmms` 指令开启、常态零常驻」的 LMMS 工具面。
 *
 * 常态下本插件不注册任何模型可见工具（skill 本身也是 user-invocable-only，
 * 模型目录里看不到）。当用户在会话里发出 `/lmms` 手势时，插件在**该 Agent 的
 * 作用域内**挂载两个 vendored MCP 服务端，全量工具一次性加入工具清单：
 *
 *   mcp__lmms-game__*  vendor/lmms-mcp-server   （SarutobiSasuke8 核心，MIT）
 *                      作曲 / 游戏音频 / 循环 / LUFS·频谱自测 / 导出，76 工具
 *   mcp__lmms__*       vendor/lmms-mcp-py       （ZipseLu 核心 + 纯 stdlib shim，MIT）
 *                      通用编辑任意 .mmp/.mmpz（LMMS 1.0–1.3），48 工具
 *
 * 挂载点是 Agent.ctx（会话作用域）：随会话结束自动卸载，不存在「忘关」；
 * 新会话回到零工具，直到再次发出 `/lmms`。模型无法自行触发（skill 声明
 * modelInvocable: false，不进模型目录，`skill` 工具也加载不到）。
 *
 * 另注册一个本地诊断工具 lmms_status（同样只在激活后出现）：报告 LMMS 安装、
 * 数据目录、Python 解释器与两个引擎的挂载状态。
 */

const GAME_SERVER_ENTRY = fileURLToPath(
  new URL("../vendor/lmms-mcp-server/server.mjs", import.meta.url)
);
const PY_SERVER_ENTRY = fileURLToPath(
  new URL("../vendor/lmms-mcp-py/lmms_mcp_server.py", import.meta.url)
);
const SKILL_BODY_URL = new URL("../skills/lmms/SKILL.md", import.meta.url);
const SKILL_RESOURCE_BASE = {
  kind: "directory",
  path: fileURLToPath(new URL("../skills/lmms/", import.meta.url)),
};

const PROVIDER_NAME = "dsh-lmms";
/** 对齐 @deepseek-ai/dsh-skill 的 BUNDLED_SKILL_RANK。 */
const BUNDLED_SKILL_RANK = 600;

const SKILL_DESCRIPTION =
  "Compose, edit, mix and export music with the locally installed LMMS. " +
  "在用户发出 /lmms 指令后使用：作曲、游戏/循环音乐、混音、LUFS 自测、导出，" +
  "以及通用编辑任意 .mmp/.mmpz 工程。";

export const name = "lmms-mcp";
/** 需要工具注册服务（挂载 MCP 子客户端 + lmms_status）与 skill 注册表。 */
export const inject = ["tools", "skills"];

export const Config = z.object({
  /** `/` 手势与 skill 的名字。 */
  skillName: z.string().default("lmms"),
  /** ZipseLu 通用编辑引擎的 MCP 命名空间（工具名形如 mcp__lmms__xxx）。 */
  editServerName: z.string().default("lmms"),
  /** SarutobiSasuke8 游戏/测量引擎的 MCP 命名空间（mcp__lmms-game__xxx）。 */
  gameServerName: z.string().default("lmms-game"),
  /**
   * 工程/渲染输出目录。默认 <会话工作目录>/lmms-projects（挂载时创建），
   * 输出随会话工作区可见。显式配置可指向 LMMS 的 ~/Documents/lmms/projects。
   */
  workspace: z.string().default(""),
  /** lmms 可执行文件；留空按 PATH 探测（与 `where lmms` 同语义，不猜任何默认安装位置）。 */
  lmmsExecutable: z.string().default(""),
  /** Python 解释器（通用编辑引擎需要 3.8+）；留空用 PATH 上的 python。 */
  python: z.string().default(""),
  /** 追加给两个引擎子进程的环境变量。 */
  env: z.dict(String).default({}),
  /** 单次 MCP 工具调用超时（毫秒）。渲染可达数分钟，默认 5 分钟。 */
  toolCallTimeoutMs: z.number().min(1).default(300000),
  /** 重连策略（引擎进程崩溃后自动恢复）。 */
  reconnect: z
    .object({
      enabled: z.boolean().default(true),
      initialDelayMs: z.number().min(1).default(1000),
      maxDelayMs: z.number().min(1).default(30000),
      maxAttempts: z.number().min(1).default(10),
    })
    .default({ enabled: true, initialDelayMs: 1000, maxDelayMs: 30000, maxAttempts: 10 }),
});

/**
 * @param ctx - cordis 上下文。
 * @param config - 经 Config schema 校验/补全后的配置（测试里可能只有部分字段）。
 */
export function apply(ctx, config = {}) {
  const skillName = config.skillName ?? "lmms";
  const editServerName = config.editServerName ?? "lmms";
  const gameServerName = config.gameServerName ?? "lmms-game";
  const toolCallTimeoutMs = config.toolCallTimeoutMs ?? 300000;
  const reconnect = {
    enabled: true,
    initialDelayMs: 1000,
    maxDelayMs: 30000,
    maxAttempts: 10,
    ...(config.reconnect ?? {}),
  };

  // ---- 1. skill 提供方：user-invocable-only，模型目录/`skill` 工具不可见 -------
  const candidate = {
    name: skillName,
    description: SKILL_DESCRIPTION,
    invocation: { modelInvocable: false, userInvocable: true },
    provider: PROVIDER_NAME,
    source: "bundled",
    resourceBase: SKILL_RESOURCE_BASE,
    rank: BUNDLED_SKILL_RANK,
    locator: SKILL_BODY_URL,
  };
  const provider = {
    name: PROVIDER_NAME,
    list: () => Promise.resolve([candidate]),
    async get() {
      return {
        name: candidate.name,
        description: candidate.description,
        invocation: candidate.invocation,
        provider: candidate.provider,
        source: candidate.source,
        resourceBase: candidate.resourceBase,
        content: await readFile(SKILL_BODY_URL, "utf8"),
      };
    },
  };
  ctx.skills.registerProvider(() => provider);

  // ---- 2. /lmms 手势 → 在 Agent 作用域挂载两个引擎 + lmms_status -------------
  // ---- 2. /lmms 手势 → 在 Agent 作用域挂载两个引擎 + lmms_status -------------
  // 触发权只在人：手势只认用户直接输入的 /name token（与 dsh-tool-skill 同一规则，
  // 委派 prompt 等非 user 来源无法伪造）。挂载完成才放行，工具必然同拍可见。
  const mounted = new WeakSet();
  /** sessionId → 已挂载 Agent：供子 Agent（subagent/fork）继承判定。 */
  const mountedSessions = new Map();

  function trackMounted(agent) {
    mounted.add(agent);
    const id = agent.session?.header?.id;
    if (id !== undefined && id !== null) mountedSessions.set(String(id), agent);
  }

  ctx.on("agent/pre-step", async ({ agent, messages, signal }, next) => {
    const decision = await next();
    if (decision?.kind === "reject") return decision;
    if (mounted.has(agent)) return decision;
    if (!gestureInvokes(messages, skillName)) return decision;
    trackMounted(agent);
    signal?.throwIfAborted?.();
    try {
      await activate(agent);
    } catch {
      // 激活失败不阻断回合；lmms_status 会向模型报告具体原因。
    }
    return decision;
  });

  // 子 Agent 继承（subagent / fork）：仅当**直接父会话已挂载**才挂载。
  // 触发权仍在人——父的挂载只可能来自用户的 /lmms 手势，委派 prompt 无法开启。
  // agent/created 是 serial 监听且创建解析前完成：子 Agent 首个工作步即带全量工具。
  ctx.on("agent/created", async ({ agent }) => {
    const parentId = agent.session?.header?.parentSession;
    if (parentId === undefined || parentId === null) return undefined;
    if (!mountedSessions.has(String(parentId))) return undefined;
    if (mounted.has(agent)) return undefined;
    trackMounted(agent);
    try {
      await activate(agent);
    } catch {
      // 同上：lmms_status 会向模型报告具体原因。
    }
    return undefined;
  });

  // 挂载簿记随 Agent 销毁清理，避免陈旧 sessionId 造成误继承。
  ctx.on("agent/disposed", ({ agent }) => {
    const id = agent.session?.header?.id;
    if (id !== undefined && id !== null && mountedSessions.get(String(id)) === agent) {
      mountedSessions.delete(String(id));
    }
  });

  async function activate(agent) {
    const cwd = agent.session?.header?.cwd;
    if (!cwd) {
      throw new Error("会话缺少 cwd，无法确定输出目录（可在插件配置 workspace 显式指定）");
    }
    const workspace = config.workspace
      ? path.resolve(config.workspace)
      : path.join(cwd, "lmms-projects");
    await mkdir(workspace, { recursive: true });

    const env = { ...(config.env ?? {}) };
    // 兜底：宿主若运行在 Electron 内，标记子进程为纯 Node 模式。
    if (process.versions.electron !== undefined) {
      env.ELECTRON_RUN_AS_NODE = "1";
    }
    // LMMS 发现只认「显式配置 + PATH」，绝不猜默认安装位置（见 lib/lmms-path.js）。
    const lmms = findLmmsExecutable({
      configured: config.lmmsExecutable || config.env?.LMMS_EXECUTABLE || "",
    });
    const state = {
      workspace,
      lmmsExecutable: lmms.path,
      lmmsFound: lmms.found,
      python: config.python || "python",
      gameEngine: "mounting",
      editEngine: "mounting",
      editServerName,
      gameServerName,
    };

    // 诊断工具先注册：即使引擎挂载失败，模型也能查到原因。
    agent.ctx.tools.register(defineTool(statusToolDefinition(state)));

    const gameMount = (async () => {
      try {
        // 确定性：挂载完成才放行本步，工具必然出现在手势当拍（fixed，无超时兜底）。
        await agent.ctx.plugin(mcpClient, {
          transport: "stdio",
          serverName: gameServerName,
          command: process.execPath,
          args: [GAME_SERVER_ENTRY],
          env: {
            ...env,
            LMMS_WORKSPACE: workspace,
            // 确定值：找到给真实路径；未找到给空串——渲染类工具明确失败，绝不猜路径。
            LMMS_EXECUTABLE: state.lmmsExecutable,
          },
          cwd: "",
          toolCallTimeoutMs,
          failOnStartupError: false,
          reconnect,
        });
        state.gameEngine = "ready";
      } catch (error) {
        state.gameEngine = `failed: ${error?.message ?? error}`;
      }
    })();

    const editMount = (async () => {
      try {
        const python = await resolvePython(config.python);
        state.python = python.command;
        await agent.ctx.plugin(mcpClient, {
          transport: "stdio",
          serverName: editServerName,
          command: python.command,
          args: [...python.prefixArgs, PY_SERVER_ENTRY],
          env: {
            ...env,
            LMMS_PROJECTS_DIR: workspace,
            LMMS_EXECUTABLE: state.lmmsExecutable,
          },
          cwd: "",
          toolCallTimeoutMs,
          failOnStartupError: false,
          reconnect,
        });
        state.editEngine = "ready";
      } catch (error) {
        state.editEngine = `failed: ${error?.message ?? error}`;
      }
    })();

    await Promise.all([gameMount, editMount]);
  }
}

/**
 * Python 解释器解析：显式配置优先（支持带前缀的命令，如 pyw -3.8），
 * 否则用 PATH 上的 python。解释器只需 3.8+ 标准库。
 */
async function resolvePython(configured) {
  const raw = (configured ?? "").trim() || "python";
  const parts = raw.split(/\s+/);
  const command = parts[0];
  const prefixArgs = parts.slice(1);
  if (path.isAbsolute(command)) {
    if (!existsSync(command)) {
      throw new Error(`python not found: ${command}`);
    }
    return { command, prefixArgs };
  }
  try {
    await execFileAsync(command, [...prefixArgs, "--version"], {
      windowsHide: true,
      timeout: 5000,
    });
    return { command, prefixArgs };
  } catch (error) {
    throw new Error(`python "${raw}" is not runnable: ${error?.message ?? error}`);
  }
}

function statusToolDefinition(state) {
  return {
    name: "lmms_status",
    description:
      "诊断 LMMS 集成状态：报告 LMMS 安装与数据目录、Python 解释器、两个引擎的挂载状态与输出目录。" +
      "调用任何 mcp__lmms__* / mcp__lmms-game__* 工具之前先调用本工具确认就绪；" +
      "引擎状态不是 ready 时不要反复调用其他 LMMS 工具（只会报错）。",
    parameters: {},
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          workspace: { type: "string", required: true },
          lmmsExecutable: { type: "string", required: true },
          lmmsFound: { type: "boolean", required: true },
          presetsFound: { type: "boolean", required: true },
          samplesFound: { type: "boolean", required: true },
          python: { type: "string", required: true },
          gameEngine: { type: "string", required: true },
          editEngine: { type: "string", required: true },
          editServerName: { type: "string", required: true },
          gameServerName: { type: "string", required: true },
        },
      },
      render: (_args, value) => [{ type: "text", text: renderStatus(value) }],
    },
    timeoutMs: 10000,
    isConcurrencySafe: () => true,
    async execute() {
      const dataDirectory = state.lmmsExecutable
        ? path.join(path.dirname(state.lmmsExecutable), "data")
        : "";
      // 工具结果必须整体是 lossless JSON：可选字段仅在真有值时写入。
      return {
        workspace: state.workspace,
        lmmsExecutable: state.lmmsExecutable,
        lmmsFound: Boolean(state.lmmsExecutable) && existsSync(state.lmmsExecutable),
        presetsFound: Boolean(dataDirectory) && existsSync(path.join(dataDirectory, "presets")),
        samplesFound: Boolean(dataDirectory) && existsSync(path.join(dataDirectory, "samples")),
        python: state.python,
        gameEngine: state.gameEngine,
        editEngine: state.editEngine,
        editServerName: state.editServerName,
        gameServerName: state.gameServerName,
      };
    },
  };
}

function renderStatus(value) {
  const lines = [];
  if (value.lmmsFound) {
    lines.push(`LMMS 可执行文件就绪：${value.lmmsExecutable}`);
  } else if (value.lmmsExecutable) {
    lines.push(
      `LMMS 可执行文件不存在：${value.lmmsExecutable}。` +
        "请检查该路径，或在插件配置 lmmsExecutable 指向 lmms.exe。"
    );
  } else {
    lines.push(
      "未配置 lmmsExecutable，且 PATH 上找不到 lmms（发现只认显式配置与 PATH，不猜默认安装位置）。" +
        "请安装 LMMS（https://lmms.io/download）并加入 PATH，或在插件配置 lmmsExecutable。"
    );
  }
  lines.push(
    `预置库：${value.presetsFound ? "已找到" : "未找到"}，采样库：${value.samplesFound ? "已找到" : "未找到"}` +
      "（未找到时 list_presets/list_samples 为空，但工程编辑不受影响）。"
  );
  lines.push(`输出目录：${value.workspace}`);
  lines.push(`Python：${value.python}`);
  lines.push(
    `游戏/测量引擎（mcp__${value.gameServerName}__*）：${value.gameEngine}`,
    `通用编辑引擎（mcp__${value.editServerName}__*）：${value.editEngine}`
  );
  if (value.gameEngine !== "ready" || value.editEngine !== "ready") {
    lines.push("有引擎未就绪；就绪前不要调用对应命名空间的工具。重发 /lmms 无效（每个会话只挂载一次），请重启会话或检查上述原因。");
  }
  return lines.join("\n");
}
