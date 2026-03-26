import { NextRequest, NextResponse } from "next/server";
import {
  getCreemReconciliationConfig,
  reconcileCreemEntitlements,
} from "@/lib/creem-reconciliation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return runReconciliation(request);
}

export async function POST(request: NextRequest) {
  return runReconciliation(request);
}

async function runReconciliation(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured" },
      { status: 500 },
    );
  }

  const providedSecret = getProvidedSecret(request);
  if (providedSecret !== cronSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const searchParams = request.nextUrl.searchParams;
  const dryRun = searchParams.get("dryRun") === "1";
  const lookbackHours = parsePositiveInt(searchParams.get("lookbackHours"));
  const maxPages = parsePositiveInt(searchParams.get("maxPages"));
  const pageSize = parsePositiveInt(searchParams.get("pageSize"));

  try {
    const summary = await reconcileCreemEntitlements({
      dryRun,
      lookbackHours,
      maxPages,
      pageSize,
    });

    return NextResponse.json({
      ok: true,
      config: getCreemReconciliationConfig(),
      summary,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    return NextResponse.json(
      {
        ok: false,
        error: message,
      },
      { status: 500 },
    );
  }
}

function getProvidedSecret(request: NextRequest) {
  const authorization = request.headers.get("authorization");

  if (authorization?.startsWith("Bearer ")) {
    return authorization.slice(7);
  }

  return request.headers.get("x-cron-secret");
}

function parsePositiveInt(value: string | null) {
  if (!value) {
    return undefined;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}
