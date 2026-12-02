// Shared raw MCP stdio client for tests and smoke runs: newline-delimited
// JSON-RPC 2.0 over a spawned child process, no SDK required.

import { spawn } from "node:child_process";

export function startStdioClient(command, args, options = {}) {
  const child = spawn(command, args, {
    stdio: ["pipe", "pipe", "inherit"],
    ...options,
  });
  const pending = new Map();
  let spawnError = null;
  child.on("error", (error) => {
    spawnError = error;
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  });
  let buffer = "";
  child.stdout.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    let index;
    while ((index = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 1);
      if (!line.trim()) continue;
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        continue;
      }
      const entry = pending.get(message.id);
      if (entry) {
        pending.delete(message.id);
        entry.resolve(message);
      }
    }
  });

  let nextId = 0;
  function request(method, params = {}, timeoutMs = 30000) {
    if (spawnError) return Promise.reject(spawnError);
    const id = nextId + 1;
    nextId = id;
    try {
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    } catch (error) {
      return Promise.reject(error);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`timeout waiting for ${method}`)),
        timeoutMs
      );
      pending.set(id, {
        resolve: (message) => {
          clearTimeout(timer);
          resolve(message);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
    });
  }

  function notify(method, params = {}) {
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
  }

  async function initialize() {
    const response = await request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "dsh-lmms-test", version: "0" },
    });
    notify("notifications/initialized");
    return response.result;
  }

  return { child, request, notify, initialize };
}
