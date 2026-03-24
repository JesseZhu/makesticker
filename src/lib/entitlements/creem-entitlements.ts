/**
 * Creem 产品权益映射配置
 * 数据来源: src/lib/creem-products.ts
 * 新增/修改产品只需在 creem-products.ts 维护
 */

import { CREEM_PRODUCTS } from "@/lib/creem-products";

export interface Entitlement {
  entitlementKey: string;
  credits: number;
  description: string;
  type: "one_time" | "pro";
  /** 积分过期天数，null 表示永久有效 */
}

export type ProductEntitlements = Record<string, Entitlement>;

/**
 * 产品 ID → 权益映射表
 * 从 creem-products.ts 自动生成，保持一致
 */
export const productEntitlements: ProductEntitlements = Object.fromEntries(
  CREEM_PRODUCTS.map((p) => [
    p.id,
    {
      entitlementKey:
        p.billingType === "recurring"
          ? p.interval === "year"
            ? "pro_yearly"
            : "pro_monthly"
          : `credits_${p.credits}`,
      credits: p.credits,
      description: p.name,
      type: p.billingType === "recurring" ? "pro" : "one_time",
    },
  ])
);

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
