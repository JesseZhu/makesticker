"use client";

import React, { useState, useEffect } from "react";
import {
  Sparkles,
  ImageIcon,
  Download,
  Trash2,
  Calendar,
  LayoutGrid,
  Clock,
  ReceiptText,
  ArrowUpRight,
  Plus,
  Timer,
  Loader2,
  Zap,
} from "lucide-react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useI18n } from "@/components/i18n-provider";
import { createClient } from "@/lib/supabase";
import { getTransactionsAction } from "@/app/actions/user-actions";
import { verifyAndGrantCredits } from "@/app/actions/compensation-actions";
import { getCreemProductsAction } from "@/app/actions/creem-actions";
import { toast } from "sonner";
import Link from "next/link";
import { CreemCheckout } from "@creem_io/nextjs";

// 统一的日期格式化函数，避免 hydration 不匹配
const formatDate = (dateStr: string | null | undefined) => {
  if (!dateStr) return "";
  const date = new Date(dateStr);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatExpiresIn = (dateStr: string | null | undefined) => {
  if (!dateStr) return "";
  const diff = new Date(dateStr).getTime() - Date.now();
  if (diff <= 0) return "Expired";
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  return days === 1 ? `Expires in 1 day` : `Expires in ${days} days`;
};

const formatRelativeTime = (dateStr: string | null | undefined) => {
  if (!dateStr) return "";
  const diff = Date.now() - new Date(dateStr).getTime();
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60)
    return seconds === 1 ? `1 second ago` : `${seconds} seconds ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60)
    return minutes === 1 ? `1 minute ago` : `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24)
    return hours === 1 ? `about 1 hour ago` : `about ${hours} hours ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? `1 day ago` : `${days} days ago`;
};

export default function ProfilePage() {
  const { t } = useI18n();
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [memes, setMemes] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [txPage, setTxPage] = useState(0);
  const [hasMoreTx, setHasMoreTx] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [creemProducts, setCreemProducts] = useState<any[]>([]);
  const [isPaying, setIsPaying] = useState<string | null>(null);
  const supabase = createClient();

  useEffect(() => {
    const fetchData = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        window.location.href = "/login";
        return;
      }
      setUser(user);

      // Check URL for payment return (user returned from Creem)
      const urlParams = new URLSearchParams(window.location.search);
      const paymentStatus = urlParams.get("status");
      if (paymentStatus === "success") {
        // Clean URL immediately
        window.history.replaceState({}, "", "/profile");
        // Attempt compensation check if checkout_id is available
        const checkoutId = urlParams.get("checkout_id");
        if (checkoutId && user.id) {
          verifyAndGrantCredits(checkoutId, user.id, 50)
            .then(async (result) => {
              if (result?.success && !result.alreadyProcessed) {
                toast.success(`+${result.credits} credits added!`);
              }
            })
            .catch(() => {});
        }
      }

      // Profile, Memes, Transactions & Products
      const [{ data: mData }, initialTx, productsRes] =
        await Promise.all([
          supabase
            .from("memes")
            .select("*")
            .eq("user_id", user.id)
            .order("created_at", { ascending: false }),
          getTransactionsAction(0, 10),
          getCreemProductsAction(),
        ]);

      // Refresh credits from transactions, then fetch corrected profile
      await supabase.rpc('refresh_user_credits', { user_uuid: user.id });
      const { data: pData } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();

      if (productsRes.success) {
        setCreemProducts(productsRes.products);
      }

      setProfile(pData);
      setMemes(mData || []);
      setTransactions(initialTx || []);
      setHasMoreTx((initialTx?.length || 0) === 10);
      setIsLoading(false);
    };
    fetchData();
  }, []);

  const loadMoreTransactions = async () => {
    setIsLoadingMore(true);
    const nextPage = txPage + 1;
    const newTx = await getTransactionsAction(nextPage, 10);
    if (newTx.length < 10) setHasMoreTx(false);
    setTransactions((prev) => [...prev, ...newTx]);
    setTxPage(nextPage);
    setIsLoadingMore(false);
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from("memes").delete().eq("id", id);
    if (!error) {
      setMemes(memes.filter((m) => m.id !== id));
      toast.success("Meme deleted");
    }
  };

  const getTxIcon = (status: string) => {
    switch (status) {
      case "signup_bonus":
        return <Sparkles className="w-4 h-4 text-yellow-500" />;
      case "check_in":
        return <Calendar className="w-4 h-4 text-green-500" />;
      case "generation":
        return <ArrowUpRight className="w-4 h-4 text-red-500" />;
      case "expired":
        return <Timer className="w-4 h-4 text-zinc-400" />;
      default:
        return <Plus className="w-4 h-4 text-primary" />;
    }
  };

  if (isLoading)
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );

  return (
    <div className="min-h-screen bg-slate-50/50 dark:bg-zinc-950 transition-colors">
      <nav className="border-b bg-background/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 group">
            <div className="bg-primary p-1.5 rounded-lg group-hover:scale-110 transition-transform">
              <Sparkles className="w-5 h-5 text-primary-foreground" />
            </div>
            <span className="font-bold text-xl tracking-tight">MakeMeme</span>
          </Link>
          <div className="flex items-center gap-4">
            <div className="bg-primary/10 px-4 py-1.5 rounded-full border border-primary/20 flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-primary" />
              <span className="text-xs font-black text-yellow-500">
                {(profile?.plan || "basic").charAt(0).toUpperCase() +
                  (profile?.plan || "basic").slice(1)}
              </span>
              <span className="text-xs font-black text-yellow-500">
                {profile?.credits}
              </span>
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 py-8 md:py-12 space-y-12 md:space-y-16">
        {/* Profile Card */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 md:gap-8">
          <div className="lg:col-span-2 bg-card p-6 md:p-8 rounded-[2rem] border shadow-sm flex flex-col sm:flex-row items-center gap-6 md:gap-8 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full -mr-16 -mt-16 blur-3xl" />
            <div className="w-20 h-16 sm:w-28 sm:h-24 rounded-2xl sm:rounded-3xl bg-gradient-to-br from-primary to-primary/60 flex items-center justify-center text-primary-foreground text-3xl sm:text-4xl font-black shadow-2xl rotate-3 shrink-0">
              {user?.email?.[0].toUpperCase()}
            </div>
            <div className="text-center sm:text-left flex-1 z-10 min-w-0">
              <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-3 mb-1">
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight truncate max-w-[200px] sm:max-w-none">
                  {user?.email?.split("@")[0]}
                </h1>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-widest shrink-0 ${profile?.plan === "pro" ? "bg-primary text-primary-foreground shadow-lg" : "bg-muted text-muted-foreground"}`}
                >
                  {(profile?.plan || "basic").charAt(0).toUpperCase() +
                    (profile?.plan || "basic").slice(1)}
                </span>
              </div>
              <p className="text-muted-foreground font-medium text-sm break-all">
                {user?.email}
              </p>
              <div className="mt-4 sm:mt-6 flex flex-wrap justify-center sm:justify-start gap-3">
                <div className="flex items-center gap-2 text-xs font-bold bg-muted/50 border px-4 py-2 rounded-2xl">
                  <Clock className="w-4 h-4 text-primary shrink-0" /> Joined{" "}
                  {formatDate(profile?.created_at)}
                </div>
                <div className="flex items-center gap-2 text-xs font-bold bg-primary/5 text-primary border border-primary/10 px-4 py-2 rounded-2xl">
                  <LayoutGrid className="w-4 h-4 shrink-0" /> {memes.length}{" "}
                  Generations
                </div>
              </div>
            </div>
            <Button
              variant="ghost"
              className="rounded-2xl font-bold text-muted-foreground hover:text-destructive hover:bg-destructive/5 shrink-0"
              onClick={() =>
                supabase.auth.signOut().then(() => (window.location.href = "/"))
              }
            >
              Sign Out
            </Button>
          </div>

          <div className="bg-card border rounded-[2rem] p-6 md:p-8 shadow-sm flex flex-col justify-between relative overflow-hidden">
            <div className="absolute top-0 right-0 w-40 h-40 bg-primary/5 rounded-full -mr-20 -mt-20 blur-3xl" />
            <div className="flex items-center justify-between mb-4 z-10">
              <Zap className="w-8 h-8 text-yellow-500" />
              <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                Plan
              </span>
            </div>
            <div className="z-10">
              <div className="flex items-baseline gap-3">
                <p className="text-5xl font-black tracking-tighter text-yellow-500">
                  {(profile?.plan || "basic").charAt(0).toUpperCase() +
                    (profile?.plan || "basic").slice(1)}
                </p>
                {profile?.plan !== "pro" && (
                  <span className="text-xs font-bold text-muted-foreground bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded-full">
                    Free
                  </span>
                )}
              </div>
              {profile?.plan === "pro" ? (
                <p className="text-sm font-bold text-muted-foreground mt-1">
                  Pro Member
                </p>
              ) : (
                <p className="text-sm font-bold text-muted-foreground mt-1">
                  Unlock all styles & unlimited generations
                </p>
              )}
            </div>
            {profile?.plan !== "pro" ? (
              creemProducts.length > 0 ? (
                <div className="mt-6 z-10">
                  {(() => {
                    const proProduct = creemProducts.find(
                      (p) =>
                        p.billingType === "subscription" ||
                        p.name?.toLowerCase().includes("pro"),
                    );
                    if (!proProduct) return null;
                    return (
                      <CreemCheckout
                        productId={proProduct.id}
                        referenceId={user?.id}
                        customer={{ email: user?.email || "" }}
                        metadata={{
                          userId: user?.id,
                          userEmail: user?.email || "",
                        }}
                        checkoutPath="/api/checkout"
                      >
                        <Button
                          disabled={isPaying === "pro"}
                          className="w-full h-12 rounded-2xl font-black uppercase tracking-wider bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-400 text-black hover:from-yellow-300 hover:via-amber-300 hover:to-orange-300 shadow-2xl shadow-amber-500/30 transition-all"
                        >
                          {isPaying === "pro" ? (
                            <Loader2 className="w-5 h-5 animate-spin" />
                          ) : (
                            <Zap className="w-4 h-4 mr-2" />
                          )}
                          {isPaying === "pro"
                            ? "Processing..."
                            : "Upgrade to Pro"}
                        </Button>
                      </CreemCheckout>
                    );
                  })()}
                </div>
              ) : (
                <Button
                  disabled
                  className="w-full mt-6 h-12 rounded-2xl font-black uppercase tracking-wider bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-400 text-black opacity-50 cursor-not-allowed"
                >
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Loading...
                </Button>
              )
            ) : (
              <div className="mt-6 bg-gradient-to-r from-yellow-400/10 to-orange-400/10 border border-yellow-400/20 rounded-2xl p-4 text-center z-10">
                <p className="text-xs font-bold text-yellow-600">
                  Pro subscription active
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 md:gap-12">
          {/* Main Content */}
          <div className="lg:col-span-7 xl:col-span-8 space-y-8">
            <h2 className="text-2xl font-black tracking-tight flex items-center gap-3">
              <LayoutGrid className="w-7 h-7 text-primary" />
              My Creations
            </h2>
            {memes.length === 0 ? (
              <Card className="border-dashed border-2 rounded-[2rem] py-20 md:py-32 text-center bg-transparent">
                <CardContent className="space-y-6">
                  <div className="w-20 h-20 bg-muted rounded-full flex items-center justify-center mx-auto">
                    <ImageIcon className="w-10 h-10 text-muted-foreground/30" />
                  </div>
                  <p className="text-xl font-bold">No memes yet</p>
                  <Link href="/">
                    <Button
                      size="lg"
                      className="font-black uppercase tracking-widest rounded-2xl px-8 h-14"
                    >
                      Start Creating
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {memes.map((meme) => (
                  <motion.div
                    key={meme.id}
                    layout
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                  >
                    <Card className="overflow-hidden border-2 border-border/50 hover:border-primary/40 transition-all bg-card shadow-lg rounded-[1.5rem] group">
                      <div className="aspect-[4/5] relative bg-zinc-100 dark:bg-zinc-900 overflow-hidden">
                        <img
                          src={meme.generated_url}
                          className="w-full h-full object-cover transition-transform group-hover:scale-105 duration-700"
                        />
                        <div className="absolute top-3 inset-x-3 text-center pointer-events-none">
                          <p className="text-white font-black text-xs uppercase drop-shadow-lg [text-stroke:0.5px_black]">
                            {meme.captions?.top}
                          </p>
                        </div>
                        <div className="absolute bottom-3 inset-x-3 text-center pointer-events-none">
                          <p className="text-white font-black text-xs uppercase drop-shadow-lg [text-stroke:0.5px_black]">
                            {meme.captions?.bottom}
                          </p>
                        </div>
                      </div>
                      <CardContent className="p-4 flex items-center justify-between bg-card/50">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-[10px] font-black text-primary uppercase tracking-tighter">
                            {meme.style}
                          </span>
                          <span className="text-[9px] font-bold text-muted-foreground opacity-60">
                            {formatDate(meme.created_at)}
                          </span>
                        </div>
                        <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Button
                            size="icon"
                            variant="secondary"
                            className="h-9 w-9 rounded-xl"
                            onClick={() => window.open(meme.generated_url)}
                          >
                            <Download className="w-4 h-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-9 w-9 rounded-xl text-destructive hover:bg-destructive/5"
                            onClick={() => handleDelete(meme.id)}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  </motion.div>
                ))}
              </div>
            )}
          </div>

          {/* Activity Sidebar */}
          <div className="lg:col-span-5 xl:col-span-4 space-y-8">
            <h2 className="text-2xl font-black tracking-tight flex items-center gap-3 text-muted-foreground/80">
              <ReceiptText className="w-7 h-7 text-primary/60" />
              Activity
            </h2>
            <div className="space-y-4">
              {transactions.map((tx) => (
                <motion.div
                  key={tx.id}
                  initial={{ x: 20, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                >
                  <div className="bg-card border rounded-2xl p-4 shadow-sm hover:shadow-md transition-all">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center">
                          {getTxIcon(tx.status)}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <p className="text-xs font-black uppercase tracking-tight">
                              {tx.source_type.replace("_", " ")}
                            </p>
                            {tx.expires_at && tx.credit_change > 0 && (
                              <span className="bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-md text-[9px] font-black">
                                {formatExpiresIn(tx.expires_at)}
                              </span>
                            )}
                          </div>
                          <p className="text-[9px] font-bold text-muted-foreground opacity-60">
                            {formatRelativeTime(tx.created_at)}
                          </p>
                        </div>
                      </div>
                      <div
                        className={`font-black text-sm ${tx.credit_change > 0 ? "text-green-500" : "text-red-500"}`}
                      >
                        {tx.credit_change > 0 ? "+" : ""}
                        {tx.credit_change}
                      </div>
                    </div>
                  </div>
                </motion.div>
              ))}

              {hasMoreTx && (
                <Button
                  variant="outline"
                  className="w-full rounded-2xl font-bold h-12"
                  onClick={loadMoreTransactions}
                  disabled={isLoadingMore}
                >
                  {isLoadingMore ? (
                    <div className="w-4 h-4 border-2 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    "Load older activity"
                  )}
                </Button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
