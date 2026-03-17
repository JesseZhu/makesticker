import { Creem } from "creem";

const apiKey = process.env.CREEM_API_KEY;

if (!apiKey) {
  throw new Error("CREEM_API_KEY is missing!");
}

const isTest = apiKey.startsWith("creem_test");

// 初始化 Creem SDK
const creem = new Creem({
  apiKey,
  // testMode: isTest, // SDK 根据 apiKey 自动判断
});

export async function fetchCreem(endpoint: string, options: RequestInit = {}) {
  // 基础 fetch 方法 - 用于产品列表等
  const baseUrl = isTest
    ? "https://test-api.creem.io/v1"
    : "https://api.creem.io/v1";

  const response = await fetch(`${baseUrl}${endpoint}`, {
    ...options,
    headers: {
      "x-api-key": apiKey,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!response.ok) {
    let errorDetail = "Creem API error";
    try {
      const errorJson = await response.json();
      errorDetail = errorJson.message || JSON.stringify(errorJson);
    } catch (e) {
      errorDetail = `HTTP ${response.status}: ${response.statusText}`;
    }
    throw new Error(errorDetail);
  }

  return response.json();
}

export async function getProducts() {
  return fetchCreem("/products/search");
}

export async function createCheckout(
  productId: string,
  userId: string,
  email: string,
) {
  // 使用 SDK 创建 checkout
  try {
    const checkout = await creem.checkouts.create({
      productId,
      successUrl: `${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/profile?status=success`,
      cancelUrl: `${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/?status=cancel`,
      requestId: `order_${userId}_${Date.now()}`,
      customer: {
        email,
      },
      metadata: {
        userId,
        userEmail: email,
      },
    });

    return checkout;
  } catch (error: any) {
    console.error("Creem checkout error:", error);
    throw new Error(error.message || "Failed to create checkout");
  }
}
