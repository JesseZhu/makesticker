# Creem Reconciliation 执行流程图

本文描述 `src/lib/creem-reconciliation.ts` 的执行流程，方便理解定时补偿任务如何扫描 Creem 已支付交易并补发本地权益。

## 总流程

```mermaid
flowchart TD
    A[定时任务调用 /api/cron/reconcile-creem] --> B[route.ts 校验 CRON_SECRET]
    B -->|鉴权失败| B1[返回 401]
    B -->|鉴权成功| C[读取 dryRun / lookbackHours / maxPages / pageSize]
    C --> D[调用 reconcileCreemEntitlements]
    D --> E[创建 Supabase Admin Client]
    E --> F[获取 Creem Client]
    F --> G[计算回溯时间 cutoffMs]
    G --> H[分页拉取最近 paid 交易]
    H --> I{遍历每条交易}
    I -->|invoice 或有 subscription| J[处理订阅交易]
    I -->|payment| K[处理一次性交易]
    J --> L[汇总结果到 summary]
    K --> L
    L --> M{还有下一条交易?}
    M -->|是| I
    M -->|否| N[返回 summary]
    N --> O[route.ts 返回 JSON 结果]
```

## 交易扫描流程

```mermaid
flowchart TD
    A[fetchRecentPaidTransactions] --> B[从第 1 页开始]
    B --> C[调用 creem.transactions.search]
    C --> D{当前页有数据?}
    D -->|否| E[结束扫描]
    D -->|是| F[筛选 status = paid 的交易]
    F --> G[只保留 createdAt >= cutoffMs]
    G --> H[加入待处理列表]
    H --> I{存在 nextPage 且最后一条交易仍在时间窗口内?}
    I -->|是| J[继续下一页]
    J --> C
    I -->|否| E
```

## 一次性购买补偿流程

```mermaid
flowchart TD
    A[reconcileOneTimeTransaction] --> B{交易里有 customer 吗?}
    B -->|否| B1[skipped: 缺少 customer]
    B -->|是| C[resolveUserForCustomer]
    C --> D{找到本地 userId 吗?}
    D -->|否| D1[skipped: 无法映射用户]
    D -->|是| E[按 amount/currency 匹配 one-time 产品]
    E --> F{唯一匹配到产品吗?}
    F -->|否| F1[skipped: 无法唯一匹配产品]
    F -->|是| G[检查 creem_orders 是否已 completed]
    G -->|已完成| G1[already_granted]
    G -->|未完成| H{dryRun ?}
    H -->|是| H1[recovered: 仅报告将补发]
    H -->|否| I[调用 handleOneTimePurchase]
    I --> J[写入订单并发放积分]
    J --> K[recovered]
```

## 订阅补偿流程

```mermaid
flowchart TD
    A[reconcileSubscriptionTransaction] --> B{交易里有 subscription 吗?}
    B -->|否| B1[skipped: 缺少 subscription]
    B -->|是| C[调用 creem.subscriptions.get]
    C --> D[取 subscription.customer / product]
    D --> E{customerId 和 productId 都存在吗?}
    E -->|否| E1[skipped: 订阅数据不完整]
    E -->|是| F[resolveUserForCustomer]
    F --> G{找到本地 userId 吗?}
    G -->|否| G1[skipped: 无法映射用户]
    G -->|是| H[getProductById 查本地 recurring 产品]
    H --> I{找到订阅产品配置吗?}
    I -->|否| I1[skipped: 无订阅产品配置]
    I -->|是| J[生成 uni = txn_交易ID_subscription_paid]
    J --> K[检查 creem_subscriptions 是否已存在该 uni]
    K -->|已存在| K1[already_granted]
    K -->|不存在| L[计算 currentPeriodStart / currentPeriodEnd]
    L --> M{dryRun ?}
    M -->|是| M1[recovered: 仅报告将补发]
    M -->|否| N[调用 handleSubscriptionGrant]
    N --> O[写入订阅记录并补发订阅权益]
    O --> P[recovered]
```

## 用户映射流程

```mermaid
flowchart TD
    A[resolveUserForCustomer] --> B[查 creem_customers.user_id]
    B --> C{已有 user_id ?}
    C -->|是| C1[直接返回 userId]
    C -->|否| D[调用 creem.customers.retrieve]
    D --> E[读取 customer.email]
    E --> F{email 存在吗?}
    F -->|否| F1[返回 null]
    F -->|是| G[按 email 查 profiles.id]
    G --> H{找到 profile 吗?}
    H -->|否| H1[返回 null]
    H -->|是| I{dryRun ?}
    I -->|是| I1[直接返回 profile.id]
    I -->|否| J[upsertCustomer 回填 creem_customers.user_id]
    J --> K[返回 profile.id]
```

## 结果分类

- `recovered`
  - 找到漏单，已经补发成功，或在 `dryRun` 下确认“本来会补发”。
- `already_granted`
  - 本地已经处理过，不需要重复补发。
- `skipped`
  - 数据不完整或无法安全映射，不做任何补发。
- `failed`
  - 调用 Creem / Supabase / 发权益逻辑时发生异常。

## 涉及的关键函数

- 入口：`src/lib/creem-reconciliation.ts`
- Cron 路由：`src/app/api/cron/reconcile-creem/route.ts`
- 一次性发权益：`handleOneTimePurchase`
- 订阅发权益：`handleSubscriptionGrant`
- 用户回填：`upsertCustomer`

