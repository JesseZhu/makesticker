/**
 * Creem 产品权益映射配置
 * 维护此文件即可管理所有产品和积分对应关系
 */

export interface Entitlement {
  entitlementKey: string;
  credits: number;
  description: string;
  /** 积分过期天数，null 表示永久有效 */
  expiresInDays: number | null;
}

export type ProductEntitlements = Record<string, Entitlement>;

/**
 * 产品 ID → 权益映射表
 * 新增/修改产品只需在此处维护
 */
export const productEntitlements: ProductEntitlements = {
  // ============================================================
  // 一次性购买
  // ============================================================
  "prod_xxxxxxxxx": {
    entitlementKey: "credits_50",
    credits: 50,
    description: "50 Credits Pack",
    expiresInDays: null, // 永久有效
  },
  "prod_yyyyyyyyy": {
    entitlementKey: "credits_500",
    credits: 500,
    description: "500 Credits Pack",
    expiresInDays: null,
  },

  // ============================================================
  // 订阅
  // ============================================================
  "prod_pro_monthly": {
    entitlementKey: "pro_monthly",
    credits: 300,
    description: "Pro Monthly - 300 Credits/month",
    expiresInDays: 30,
  },
  "prod_pro_yearly": {
    entitlementKey: "pro_yearly",
    credits: 3000,
    description: "Pro Yearly - 3000 Credits/year",
    expiresInDays: 365,
  },
};

/**
 * 根据 entitlementKey 查找权益
 */
export function getEntitlementByKey(
  entitlementKey: string,
): Entitlement | undefined {
  return Object.values(productEntitlements).find(
    (e) => e.entitlementKey === entitlementKey,
  );
}

/**
 * 根据产品 ID 查找权益
 */
export function getEntitlementByProductId(
  productId: string,
): Entitlement | undefined {
  return productEntitlements[productId];
}
