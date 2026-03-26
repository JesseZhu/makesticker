import { Creem } from "creem";

let creem: Creem | null = null;

function getCreemClient(): Creem {
  if (!creem) {
    const apiKey = process.env.CREEM_API_KEY;
    if (!apiKey) {
      throw new Error("CREEM_API_KEY is missing!");
    }
    const isTest = apiKey.startsWith("creem_test");
    const serverUrl = isTest
      ? "https://test-api.creem.io"
      : "https://api.creem.io";
    creem = new Creem({ apiKey, serverURL: serverUrl });
  }
  return creem;
}

export { getCreemClient };

export async function fetchCreem(endpoint: string, options: RequestInit = {}) {
  const apiKey = process.env.CREEM_API_KEY;
  if (!apiKey) throw new Error("CREEM_API_KEY is missing!");
  const isTest = apiKey.startsWith("creem_test");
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
    } catch {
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
    console.log("[Creem] Creating checkout for product:", productId);
    const checkout = await getCreemClient().checkouts.create({
      productId,
      successUrl: `${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/profile?status=success`,
      requestId: `order_${userId}_${Date.now()}`,
      customer: {
        email,
      },
      metadata: {
        userId,
        referenceId: userId,  // Webhook 需要这个字段
        userEmail: email,
      },
    });

    console.log("[Creem] Checkout created:", checkout);
    return checkout;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create checkout";
    console.error("[Creem] Checkout error:", message);
    throw new Error(message);
  }
}
