// 生成結果の JSON スキーマ（eval/batch.mjs と generator Lambda で共通）
export const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "title_ja", "description_ja", "technique", "renderer", "palette", "interaction_ja", "params", "code"],
  properties: {
    title: { type: "string" },
    title_ja: { type: "string" },
    description_ja: { type: "string" },
    technique: { type: "string" },
    renderer: { type: "string", enum: ["p5", "three"] },
    palette: { type: "array", items: { type: "string" } },
    interaction_ja: { type: "string" },
    params: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "label", "type", "min", "max", "step", "default"],
        properties: {
          key: { type: "string" },
          label: { type: "string" },
          type: { type: "string", enum: ["number", "color", "boolean"] },
          min: { type: "number" },
          max: { type: "number" },
          step: { type: "number" },
          default: { type: "string" },
        },
      },
    },
    code: { type: "string" },
  },
};
