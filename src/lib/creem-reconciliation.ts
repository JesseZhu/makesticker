import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/admin";
import { getCreemClient } from "@/lib/creem";
import {
  CREEM_PRODUCTS,
  getOneTimeProducts,
  getProductById,
  type CreemProduct,
} from "@/lib/creem-products";
import {
  handleOneTimePurchase,
  handleSubscriptionGrant,
} from "@/lib/entitlements/service";
import { upsertCustomer } from "@/lib/webhook/event-logger";

type DB = SupabaseClient;

type TransactionRecord = {
  id: string;
  amount: number;
  amountPaid?: number | null;
  currency: string;
  type: string;
  status: string;
  order?: string | null;
  subscription?: string | null;
  customer?: string | null;
  periodStart?: number;
  periodEnd?: number;
  createdAt: number;
};

type CustomerRecord = {
  id: string;
  email: string;
  name?: string | null;
  country?: string | null;
};

type SubscriptionRecord = {
  id: string;
  product: string | { id: string };
  customer: string | { id: string };
  status: string;
  currentPeriodStartDate?: Date;
  currentPeriodEndDate?: Date;
};

type ReconcileOutcome = "recovered" | "already_granted" | "skipped" | "failed";

type ReconcileItemResult = {
  outcome: ReconcileOutcome;
  transactionId: string;
  message: string;
};

export type CreemReconciliationSummary = {
  dryRun: boolean;
  lookbackHours: number;
  maxPages: number;
  pageSize: number;
  scanned: number;
  recovered: number;
  alreadyGranted: number;
  skipped: number;
  failed: number;
  results: ReconcileItemResult[];
};

export type CreemReconciliationOptions = {
  dryRun?: boolean;
  lookbackHours?: number;
  maxPages?: number;
  pageSize?: number;
};

export async function reconcileCreemEntitlements(
  options: CreemReconciliationOptions = {},
): Promise<CreemReconciliationSummary> {
  const dryRun = options.dryRun ?? false;
  const lookbackHours = options.lookbackHours ?? 72;
  const maxPages = options.maxPages ?? 5;
  const pageSize = options.pageSize ?? 50;
  const db = createAdminClient();
  const creem = getCreemClient();
  const cutoffMs = Date.now() - lookbackHours * 60 * 60 * 1000;

  const transactions = await fetchRecentPaidTransactions(
    cutoffMs,
    maxPages,
    pageSize,
  );

  const summary: CreemReconciliationSummary = {
    dryRun,
    lookbackHours,
    maxPages,
    pageSize,
    scanned: 0,
    recovered: 0,
    alreadyGranted: 0,
    skipped: 0,
    failed: 0,
    results: [],
  };

  for (const transaction of transactions) {
    summary.scanned += 1;

    let result: ReconcileItemResult;

    try {
      if (transaction.subscription || transaction.type === "invoice") {
        result = await reconcileSubscriptionTransaction(db, transaction, dryRun);
      } else {
        result = await reconcileOneTimeTransaction(db, transaction, dryRun);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      result = {
        outcome: "failed",
        transactionId: transaction.id,
        message,
      };
    }

    summary.results.push(result);

    if (result.outcome === "recovered") {
      summary.recovered += 1;
    } else if (result.outcome === "already_granted") {
      summary.alreadyGranted += 1;
    } else if (result.outcome === "skipped") {
      summary.skipped += 1;
    } else {
      summary.failed += 1;
    }
  }

  return summary;

  async function fetchRecentPaidTransactions(
    cutoff: number,
    maxScanPages: number,
    pageLimit: number,
  ): Promise<TransactionRecord[]> {
    const items: TransactionRecord[] = [];

    for (let page = 1; page <= maxScanPages; page += 1) {
      const response = await creem.transactions.search(
        undefined,
        undefined,
        undefined,
        page,
        pageLimit,
      );
      const pageItems = (response.items ?? []) as TransactionRecord[];

      if (pageItems.length === 0) {
        break;
      }

      items.push(
        ...pageItems.filter(
          (item) =>
            item.status === "paid" && normalizeEpochMs(item.createdAt) >= cutoff,
        ),
      );

      const lastItem = pageItems[pageItems.length - 1];
      if (
        !response.pagination?.nextPage ||
        (lastItem && normalizeEpochMs(lastItem.createdAt) < cutoff)
      ) {
        break;
      }
    }

    return items;
  }
}

async function reconcileOneTimeTransaction(
  db: DB,
  transaction: TransactionRecord,
  dryRun: boolean,
): Promise<ReconcileItemResult> {
  const customerId = transaction.customer ?? null;

  if (!customerId) {
    return skipped(transaction.id, "Missing customer id on paid one-time transaction");
  }

  const user = await resolveUserForCustomer(db, customerId, dryRun);
  if (!user.userId) {
    return skipped(
      transaction.id,
      `Unable to map Creem customer ${customerId} to a local user`,
    );
  }

  const product = findMatchingOneTimeProduct(transaction);
  if (!product) {
    return skipped(
      transaction.id,
      `No unique one-time product match for amount ${transaction.amountPaid ?? transaction.amount} ${transaction.currency}`,
    );
  }

  const creemOrderId = transaction.order || transaction.id;
  const { data: existingOrder } = await db
    .from("creem_orders")
    .select("id, status")
    .eq("creem_order_id", creemOrderId)
    .maybeSingle();

  if (existingOrder?.status === "completed") {
    return alreadyGranted(
      transaction.id,
      `Order ${creemOrderId} is already marked completed`,
    );
  }

  if (dryRun) {
    return recovered(
      transaction.id,
      `Would grant ${product.credits} credits to user ${user.userId} for order ${creemOrderId}`,
    );
  }

  await handleOneTimePurchase(db, {
    eventId: `reconcile_${transaction.id}`,
    creemOrderId,
    creemCustomerId: customerId,
    userId: user.userId,
    productId: product.id,
    productName: product.name,
    amount: transaction.amountPaid ?? transaction.amount,
    currency: transaction.currency,
    metadata: {
      source: "reconciliation",
      transactionId: transaction.id,
    },
  });

  return recovered(
    transaction.id,
    `Granted ${product.credits} credits to user ${user.userId} for order ${creemOrderId}`,
  );
}

async function reconcileSubscriptionTransaction(
  db: DB,
  transaction: TransactionRecord,
  dryRun: boolean,
): Promise<ReconcileItemResult> {
  const subscriptionId = transaction.subscription ?? null;

  if (!subscriptionId) {
    return skipped(
      transaction.id,
      "Missing subscription id on paid subscription transaction",
    );
  }

  const subscription = (await getCreemClient().subscriptions.get(
    subscriptionId,
  )) as SubscriptionRecord;
  const customerId = extractEntityId(subscription.customer);
  const productId = extractEntityId(subscription.product);

  if (!customerId || !productId) {
    return skipped(
      transaction.id,
      `Subscription ${subscriptionId} is missing customer or product data`,
    );
  }

  const user = await resolveUserForCustomer(db, customerId, dryRun);
  if (!user.userId) {
    return skipped(
      transaction.id,
      `Unable to map Creem customer ${customerId} to a local user`,
    );
  }

  const product = getProductById(productId);
  if (!product || product.billingType !== "recurring") {
    return skipped(
      transaction.id,
      `No recurring product config found for product ${productId}`,
    );
  }

  const uni = buildSubscriptionGrantKey(transaction.id);
  const { data: existingGrant } = await db
    .from("creem_subscriptions")
    .select("id")
    .eq("uni", uni)
    .maybeSingle();

  if (existingGrant) {
    return alreadyGranted(
      transaction.id,
      `Subscription payment ${transaction.id} already reconciled`,
    );
  }

  const currentPeriodStart = transaction.periodStart
    ? new Date(normalizeEpochMs(transaction.periodStart))
    : subscription.currentPeriodStartDate;
  const currentPeriodEnd = transaction.periodEnd
    ? new Date(normalizeEpochMs(transaction.periodEnd))
    : subscription.currentPeriodEndDate;

  if (dryRun) {
    return recovered(
      transaction.id,
      `Would grant ${product.credits} subscription credits to user ${user.userId} for subscription ${subscriptionId}`,
    );
  }

  await handleSubscriptionGrant(db, {
    creemSubscriptionId: subscriptionId,
    creemCustomerId: customerId,
    userId: user.userId,
    productId: product.id,
    productName: product.name,
    status: subscription.status,
    billingPeriod: product.interval,
    currentPeriodStart,
    currentPeriodEnd,
    metadata: {
      source: "reconciliation",
      transactionId: transaction.id,
    },
    reason: "subscription_paid",
    uni,
  });

  return recovered(
    transaction.id,
    `Granted ${product.credits} subscription credits to user ${user.userId} for subscription ${subscriptionId}`,
  );
}

async function resolveUserForCustomer(
  db: DB,
  customerId: string,
  dryRun: boolean,
): Promise<{ userId: string | null }> {
  const { data: customerRow } = await db
    .from("creem_customers")
    .select("user_id")
    .eq("creem_customer_id", customerId)
    .maybeSingle();

  if (customerRow?.user_id) {
    return { userId: customerRow.user_id };
  }

  const customer = (await getCreemClient().customers.retrieve(customerId)) as CustomerRecord;
  const email = customer.email?.trim();

  if (!email) {
    return { userId: null };
  }

  const { data: profile } = await db
    .from("profiles")
    .select("id")
    .ilike("email", email)
    .maybeSingle();

  if (!profile?.id) {
    return { userId: null };
  }

  if (!dryRun) {
    await upsertCustomer(db, {
      creemCustomerId: customer.id,
      email: customer.email,
      name: customer.name ?? undefined,
      country: customer.country ?? undefined,
      userId: profile.id,
    });
  }

  return { userId: profile.id };
}

function findMatchingOneTimeProduct(
  transaction: TransactionRecord,
): CreemProduct | null {
  const amounts = [transaction.amountPaid, transaction.amount].filter(
    (value): value is number => typeof value === "number",
  );
  const currency = transaction.currency.toUpperCase();

  for (const amount of amounts) {
    const matches = getOneTimeProducts().filter(
      (product) => product.price === amount && product.currency.toUpperCase() === currency,
    );

    if (matches.length === 1) {
      return matches[0];
    }
  }

  return null;
}

function extractEntityId(value: string | { id: string } | undefined): string | null {
  if (!value) {
    return null;
  }

  return typeof value === "string" ? value : value.id;
}

function buildSubscriptionGrantKey(transactionId: string) {
  return ["txn", transactionId, "subscription_paid"].join("_");
}

function normalizeEpochMs(value: number) {
  return value < 1_000_000_000_000 ? value * 1000 : value;
}

function recovered(transactionId: string, message: string): ReconcileItemResult {
  return { outcome: "recovered", transactionId, message };
}

function alreadyGranted(
  transactionId: string,
  message: string,
): ReconcileItemResult {
  return { outcome: "already_granted", transactionId, message };
}

function skipped(transactionId: string, message: string): ReconcileItemResult {
  return { outcome: "skipped", transactionId, message };
}

export function getCreemReconciliationConfig() {
  return {
    defaultLookbackHours: 72,
    defaultMaxPages: 5,
    defaultPageSize: 50,
    supportedProducts: CREEM_PRODUCTS.map((product) => ({
      id: product.id,
      name: product.name,
      billingType: product.billingType,
      price: product.price,
      currency: product.currency,
      credits: product.credits,
    })),
  };
}
