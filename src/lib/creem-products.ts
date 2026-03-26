/**
 * Creem 产品本地配置
 * 所有在售产品的 ID、名称、价格、积分等信息在此维护
 * 不再从 Creem API 实时拉取
 */

export type BillingType = "onetime" | "recurring";
export type PlanInterval = "month" | "year";

export interface CreemProduct {
  id: string;
  name: string;
  /** 显示价格，如 "$9.99" */
  displayPrice: string;
  /** Creem API 原始价格（分），用于 checkout */
  price: number;
  currency: string;
  /** 发放积分数 */
  credits: number;
  /** 计费类型：onetime | recurring */
  billingType: BillingType;
  /** 订阅周期：month | year（仅 recurring 时有效） */
  interval?: PlanInterval;
  /** 描述文字 */
  description: string;
  /** 特性列表 */
  features: string[];
  /** 是否推荐（高亮显示） */
  recommended?: boolean;
}

/**
 * 在售产品列表
 * 产品 ID 对应 Creem Dashboard 中的 Product ID
 */
export const CREEM_PRODUCTS: CreemProduct[] = [
  {
    id: "prod_hCYOaOALsue1XQCYjauud",
    name: "50 Credits",
    displayPrice: "$5.00",
    price: 500,
    currency: "USD",
    credits: 50,
    billingType: "onetime",
    description: "One-time purchase, permanent credits",
    features: [
      "50 credits forever",
      "No expiration",
      "Works with all sticker styles",
    ],
    recommended: false,
  },
  {
    id: "prod_yyyyyyyyy",
    name: "500 Credits",
    displayPrice: "$39.99",
    price: 3999,
    currency: "USD",
    credits: 500,
    billingType: "onetime",
    description: "Best value one-time purchase",
    features: [
      "500 credits forever",
      "No expiration",
      "Works with all sticker styles",
    ],
    recommended: true,
  },
  {
    id: "prod_2O99IQ5tAbSe7QKS5UEbao",
    name: "Pro Monthly",
    displayPrice: "$9.99/mo",
    price: 999,
    currency: "USD",
    credits: 300,
    billingType: "recurring",
    interval: "month",
    description: "Monthly subscription",
    features: [
      "300 credits per month",
      "Cancel anytime",
      "Access to all sticker styles",
      "Priority generation",
    ],
    recommended: false,
  },
  {
    id: "prod_pro_yearly",
    name: "Pro Yearly",
    displayPrice: "$99.99/yr",
    price: 9999,
    currency: "USD",
    credits: 3000,
    billingType: "recurring",
    interval: "year",
    description: "Yearly subscription, best value",
    features: [
      "3000 credits per year",
      "Cancel anytime",
      "Access to all sticker styles",
      "Priority generation",
    ],
    recommended: true,
  },
];

/** 根据 ID 查找产品 */
export function getProductById(id: string): CreemProduct | undefined {
  return CREEM_PRODUCTS.find((p) => p.id === id);
}

/** 一次性购买产品 */
export function getOneTimeProducts(): CreemProduct[] {
  return CREEM_PRODUCTS.filter((p) => p.billingType === "onetime");
}

/** 订阅产品 */
export function getRecurringProducts(): CreemProduct[] {
  return CREEM_PRODUCTS.filter((p) => p.billingType === "recurring");
}
