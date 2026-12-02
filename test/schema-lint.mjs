// 工具 schema 可移植性 lint：模型 API（OpenAI 系 function calling）按 JSON Schema
// 2020-12 元校验工具 schema，一个工具非法会炸掉整轮请求。这里检查已知的不可移植写法。
// 供 schema-portability.test.mjs 与开发期 dump 校验共用。

/**
 * 递归检查一个 JSON Schema 节点。
 * @param {unknown} node schema 节点。
 * @param {string} path JSON 指针风格路径（诊断用）。
 * @param {string[]} problems 收集问题的数组。
 */
export function lintSchema(node, path, problems) {
  if (Array.isArray(node)) {
    // schema 位置出现数组 = draft-07 元组写法（items: [{...}, {...}]），2020-12 非法。
    problems.push(`${path}: schema 是数组（元组写法），2020-12 元校验会拒绝`);
    return;
  }
  if (node === null || typeof node !== "object") return;

  if ("items" in node) {
    const items = node.items;
    if (Array.isArray(items)) {
      problems.push(`${path}/items: 数组形式的 items（元组写法）非法`);
    } else if (items !== null && typeof items !== "object" && typeof items !== "boolean") {
      problems.push(`${path}/items: 非法类型 ${typeof items}`);
    }
  }
  if ("additionalItems" in node) {
    problems.push(`${path}/additionalItems: draft-07 残留关键字（2020-12 用 prefixItems）`);
  }
  if ("type" in node) {
    const type = node.type;
    const valid = typeof type === "string"
      ? ["object", "array", "string", "number", "integer", "boolean", "null"].includes(type)
      : Array.isArray(type) && type.every((t) => typeof t === "string");
    if (!valid) problems.push(`${path}/type: 非法取值 ${JSON.stringify(type)}`);
  }
  if ("required" in node && !(Array.isArray(node.required) && node.required.every((r) => typeof r === "string"))) {
    problems.push(`${path}/required: 必须是字符串数组`);
  }
  for (const key of ["exclusiveMinimum", "exclusiveMaximum"]) {
    if (key in node && typeof node[key] !== "number") {
      problems.push(`${path}/${key}: draft-04 布尔写法非法，必须是数字`);
    }
  }

  for (const [key, value] of Object.entries(node)) {
    if (key === "properties" || key === "$defs" || key === "definitions" || key === "patternProperties") {
      if (value && typeof value === "object") {
        for (const [name, child] of Object.entries(value)) {
          lintSchema(child, `${path}/${key}/${name}`, problems);
        }
      }
    } else if (["items", "additionalProperties", "additionalItems", "not", "if", "then", "else", "contains", "propertyNames", "unevaluatedProperties", "unevaluatedItems"].includes(key)) {
      if (key !== "additionalItems") lintSchema(value, `${path}/${key}`, problems);
    } else if (["allOf", "anyOf", "oneOf", "prefixItems"].includes(key)) {
      if (Array.isArray(value)) {
        value.forEach((child, index) => lintSchema(child, `${path}/${key}/${index}`, problems));
      }
    }
  }
}

/**
 * lint 一个工具的 inputSchema。
 * @param {{name: string, inputSchema: unknown}} tool tools/list 的条目。
 * @returns {string[]} 问题列表（空数组即通过）。
 */
export function lintToolSchema(tool) {
  const problems = [];
  lintSchema(tool.inputSchema, tool.name, problems);
  return problems;
}
