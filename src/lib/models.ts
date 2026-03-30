/**
 * AI 模型配置
 * 可在 此处添加/修改/删除 模型选项
 */

export interface ModelConfig {
  /** 前端选择器的 value */
  id: string;
  /** 下拉框显示名称 */
  name: string;
  /** 消耗积分数量 */
  credits: number;
  /** 是否启用 */
  enabled: boolean;
  /** 对应 Gemini API 模型 ID */
  apiModelId: string;
}

export const MODELS: ModelConfig[] = [
  {
    id: "gemini-2.5-flash-image",
    name: "Nano Banana (2 Credits)",
    credits: 2,
    enabled: true,
    apiModelId: "gemini-2.5-flash-image",
  },
  {
    id: "gemini-3.1-flash-image-preview",
    name: "Nano Banana 2 (3 Credits)",
    credits: 3,
    enabled: true,
    apiModelId: "gemini-3.1-flash-image-preview",
  },
  {
    id: "gemini-3-pro-image-preview",
    name: "Nano Banana Pro (4 Credits)",
    credits: 4,
    enabled: true,
    apiModelId: "gemini-3-pro-image-preview",
  },
];

/** 根据 ID 查找模型配置 */
export function getModelById(id: string): ModelConfig | undefined {
  return MODELS.find((m) => m.id === id);
}

/** 获取已启用的模型列表 */
export function getEnabledModels(): ModelConfig[] {
  return MODELS.filter((m) => m.enabled);
}
