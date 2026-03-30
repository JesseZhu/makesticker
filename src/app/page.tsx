"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Upload,
  ImageIcon,
  Sparkles,
  Wand2,
  Download,
  Share2,
  LogIn,
  User,
  CalendarCheck,
  Check,
  Zap,
  Rocket,
  Loader2,
  LogOut,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { checkInAction, getCheckInStatus } from "./actions/user-actions";
import { createCheckoutAction } from "./actions/creem-actions";
import { CreemCheckout } from "@creem_io/nextjs";
import { createClient } from "@/lib/supabase";
import { ModeToggle } from "@/components/mode-toggle";
import { LanguageToggle } from "@/components/language-toggle";
import { useI18n } from "@/components/i18n-provider";
import { CREEM_PRODUCTS } from "@/lib/creem-products";
import Link from "next/link";
import { STYLES } from "@/lib/styles";
import { MODELS, getModelById } from "@/lib/models";
import { deductCreditsAction, refundCreditsAction } from "@/app/actions/deduct-credits";
import {
  downloadAsZip,
  downloadAsFile,
} from "@/lib/image-processing";

export default function HomePage() {
  const { t } = useI18n();
  const featuresRef = useRef<HTMLElement>(null);
  const faqRef = useRef<HTMLElement>(null);
  const pricingRef = useRef<HTMLElement>(null);
  const [selectedStyle, setSelectedStyle] = useState("ghibli");
  const [showCaptions] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const features = (t("features.items", { returnObjects: true }) ?? []) as unknown as {title: string; desc: string}[];
  const faqItems = (t("faq.items", { returnObjects: true }) ?? []) as unknown as {q: string; a: string}[];
  const basicFeatures = (t("pricing.basic.features", { returnObjects: true }) ?? []) as unknown as string[];
  const proFeatures = (t("pricing.pro.features", { returnObjects: true }) ?? []) as unknown as string[];
  const oneTimeFeatures = (t("pricing.oneTime.features", { returnObjects: true }) ?? []) as unknown as string[];
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [captions, setCaptions] = useState({ top: "", bottom: "" });
  const [user, setUser] = useState<any>(null);
  const [credits, setCredits] = useState<number | null>(null);
  const [plan, setPlan] = useState<string>("Basic");
  const [hasCheckedIn, setHasCheckedIn] = useState<boolean | null>(null); // null = loading
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  const [isPaying, setIsPaying] = useState<string | null>(null);
  // 生成流程状态：idle | generating | processing | done
  const [genPhase, setGenPhase] = useState<"idle" | "generating" | "processing" | "done">("idle");
  const [rawImageUrl, setRawImageUrl] = useState<string | null>(null);
  const [transparentUrl, setTransparentUrl] = useState<string | null>(null);
  const [splitUrls, setSplitUrls] = useState<string[]>([]);
  const [selectedModel, setSelectedModel] = useState(MODELS[0].id);
  const [isDragging, setIsDragging] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabaseRef = useRef<any>(null);
  const getSupabase = () => {
    if (!supabaseRef.current) supabaseRef.current = createClient();
    return supabaseRef.current;
  };

  useEffect(() => {
    const init = async () => {
      const {
        data: { user },
      } = await getSupabase().auth.getUser();
      setUser(user);
      if (user) {
        const { data: profile } = await getSupabase()
          .from("profiles")
          .select("credits, plan")
          .eq("id", user.id)
          .single();
        setCredits(profile?.credits || 0);
        setPlan((profile?.plan || "basic").charAt(0).toUpperCase() + (profile?.plan || "basic").slice(1));
        const status = await getCheckInStatus();
        setHasCheckedIn(status);
      }
    };
    init();
  }, []);

  const scrollToFeatures = () =>
    featuresRef.current?.scrollIntoView({ behavior: "smooth" });
  const scrollToFaq = () =>
    faqRef.current?.scrollIntoView({ behavior: "smooth" });
  const scrollToPricing = () =>
    pricingRef.current?.scrollIntoView({ behavior: "smooth" });

  const handlePayment = async (type: "pro" | "oneTime") => {
    if (!user) {
      toast.error(t("nav.signIn"));
      return;
    }

    setIsPaying(type);

    // 匹配逻辑：优先匹配 billing_type，辅助匹配名称
    const product = CREEM_PRODUCTS.find((p) => {
      if (type === "pro") {
        return (
          p.billingType === "recurring" || p.name.toLowerCase().includes("pro")
        );
      }
      if (type === "oneTime") {
        return (
          p.billingType === "onetime" ||
          p.name.toLowerCase().includes("purchase") ||
          p.name.toLowerCase().includes("one")
        );
      }
      return false;
    });

    if (!product) {
      const names =
        CREEM_PRODUCTS.map((p) => `${p.name} (${p.billingType})`).join(", ") ||
        "None";
      toast.error("Product configuration error", {
        description: `Could not find a ${type} product. Available: [${names}]`,
      });
      setIsPaying(null);
      return;
    }

    // 必须调用 Checkout API 创建 session，才能在 metadata 中透传用户信息
    try {
      const res = await createCheckoutAction(
        product.id,
        user.id,
        user.email || "",
      );
      if (res.success && res.checkoutUrl) {
        window.location.href = res.checkoutUrl;
      } else {
        toast.error("Payment failed");
        setIsPaying(null);
      }
    } catch (error) {
      toast.error("Payment error", {
        description: "Failed to create checkout session",
      });
      setIsPaying(null);
    }
  };

  const handleGenerate = async () => {
    if (!user) {
      toast.error(t("nav.signIn"));
      return;
    }
    if (!file) {
      toast.error(t("steps.upload"));
      return;
    }

    // 重置状态
    setGenPhase("generating");
    setRawImageUrl(null);
    setTransparentUrl(null);
    setSplitUrls([]);

    // 先扣积分（原子操作，防止并发超扣）
    const modelConfig = getModelById(selectedModel);
    const deductResult = await deductCreditsAction(modelConfig?.credits || 2);
    if (!deductResult.success) {
      toast.error(deductResult.error || "积分不足");
      setGenPhase("idle");
      return;
    }
    if (deductResult.remainingCredits !== undefined) {
      setCredits(deductResult.remainingCredits);
    }

    try {
      // 将图片转为 base64
      const arrayBuffer = await file.arrayBuffer();
      const imageBase64 = Buffer.from(arrayBuffer).toString("base64");
      const mimeType = file.type || "image/png";

      // 1. 调用后端生成接口，后端根据 styleId + modelId 调用大模型
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ styleId: selectedStyle, modelId: selectedModel, imageBase64, mimeType }),
      });
      const data = await res.json();

      if (!data.success) throw new Error(data.error);

      // 生成完成，进入图片处理阶段
      setRawImageUrl(data.imageUrl);

      // 2. 处理阶段：去背景 + 9 宫格裁剪
      setGenPhase("processing");

      // 2a. 调用 ClipDrop AI 移除背景
      const removeRes = await fetch("/api/remove-background", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: data.imageUrl }),
      });
      const removeData = await removeRes.json();
      if (!removeData.success) throw new Error(removeData.error);
      const tUrl = removeData.transparentDataUrl;
      setTransparentUrl(tUrl);

      // 2b. 调用服务端智能裁切
      const cropRes = await fetch("/api/crop-grid", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: tUrl }),
      });
      const cropData = await cropRes.json();
      if (!cropData.success) throw new Error(cropData.error);
      // 按 index 排序后提取 imageData
      const tiles = cropData.cells
        .sort((a: any, b: any) => a.index - b.index)
        .map((c: any) => c.imageData);
      setSplitUrls(tiles);

      setGenPhase("done");
      toast.success("Sticker created!");

    } catch (err: any) {
      toast.error(err.message || "Generation failed");
      // 生成失败，回滚已扣积分并刷新积分显示
      await refundCreditsAction(modelConfig?.credits || 2);
      const refreshSupabase = createClient();
      const { data: profile } = await refreshSupabase
        .from("profiles")
        .select("credits")
        .single();
      if (profile) setCredits(profile.credits);
      setGenPhase("idle");
    }
  };

  const handleResetGeneration = () => {
    setFile(null);
    setPreviewUrl(null);
    setRawImageUrl(null);
    setTransparentUrl(null);
    setSplitUrls([]);
    setGenPhase("idle");
  };

  // 生成完成后自动重置上传区域，允许用户继续上传新图片
  useEffect(() => {
    if (genPhase === "done") {
      // 清理上传区状态，允许继续上传新图片
      setFile(null);
      setPreviewUrl(null);
    }
  }, [genPhase]);

  // 辅助函数：将分转换为显示价格
  const formatPrice = (cents: number, currency: string = "USD") => {
    const amount = cents / 100;
    if (currency === "USD") {
      return `$${amount.toFixed(2)}`;
    }
    return `${currency} ${amount.toFixed(2)}`;
  };

  // 从 Creem 产品中提取 Pro 订阅和一次性购买产品
  const proProduct = CREEM_PRODUCTS.find((p) => p.billingType === "recurring");
  const oneTimeProduct = CREEM_PRODUCTS.find(
    (p) => p.billingType === "onetime",
  );

  return (
    <div className="min-h-screen bg-background">
      {/* Navbar */}
      <nav className="border-b bg-background/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-8">
            <div className="flex items-center gap-2">
              <div className="bg-primary p-1.5 rounded-lg">
                <Sparkles className="w-5 h-5 text-primary-foreground" />
              </div>
              <span className="font-bold text-xl tracking-tight">MakeSticker</span>
            </div>
            <div className="hidden md:flex items-center gap-6">
              <button
                onClick={scrollToFeatures}
                className="text-sm font-bold text-muted-foreground hover:text-primary transition-colors uppercase tracking-widest"
              >
                {t("nav.features")}
              </button>
              <button
                onClick={scrollToPricing}
                className="text-sm font-bold text-muted-foreground hover:text-primary transition-colors uppercase tracking-widest"
              >
                {t("nav.pricing")}
              </button>
              <button
                onClick={scrollToFaq}
                className="text-sm font-bold text-muted-foreground hover:text-primary transition-colors uppercase tracking-widest"
              >
                {t("nav.faq")}
              </button>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {user && hasCheckedIn === false && (
              <Button
                variant="outline"
                size="sm"
                disabled={isCheckingIn}
                className="rounded-full gap-2 bg-primary/5 border-primary/20 text-primary font-bold transition-all"
                onClick={async () => {
                  setIsCheckingIn(true);
                  const r = await checkInAction();
                  setIsCheckingIn(false);
                  if (r.success) {
                    setHasCheckedIn(true);
                    setCredits((prev) => (prev !== null ? prev + 1 : prev));
                    toast.success("+1 Credit!");
                  }
                }}
              >
                {isCheckingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CalendarCheck className="w-4 h-4" />
                )}
                <span>{isCheckingIn ? "Checking in..." : "Check-in"}</span>
              </Button>
            )}
            <LanguageToggle />
            <ModeToggle />
            {user ? (
              <div className="flex items-center gap-3">
                <div className="bg-primary/10 px-3 py-1 rounded-full border border-primary/20 flex items-center gap-2">
                  <Sparkles className="w-3 h-3 text-primary animate-pulse" />
                  <span className="text-xs font-black text-yellow-500">{plan}</span>
                  <span className="text-xs font-black text-yellow-500">{credits}</span>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="bg-muted w-10 h-10 rounded-full flex items-center justify-center hover:ring-2 ring-primary/20 transition-all cursor-pointer font-bold text-primary uppercase text-sm">
                      {user.email?.[0]}
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-64">
                    <DropdownMenuLabel className="font-normal">
                      <div className="flex flex-col space-y-1">
                        <p className="text-sm font-medium leading-none">
                          {user.email?.split("@")[0]}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {user.email}
                        </p>
                      </div>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link
                        href="/profile"
                        className="cursor-pointer flex items-center gap-2"
                      >
                        <User className="w-4 h-4" />
                        Profile
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive cursor-pointer flex items-center gap-2"
                      onClick={() =>
                        getSupabase().auth
                          .signOut()
                          .then(() => (window.location.href = "/"))
                      }
                    >
                      <LogOut className="w-4 h-4" />
                      Sign Out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ) : (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="gap-2 font-bold rounded-full"
              >
                <Link href="/login">
                  <LogIn className="w-4 h-4" /> {t("nav.signIn")}
                </Link>
              </Button>
            )}
          </div>
        </div>
      </nav>

      <main className="max-w-4xl mx-auto px-4 py-12 md:py-20 space-y-16">
        {/* Generator */}
        <section>
          <div className="flex items-center gap-3 mb-6">
            <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold shadow-lg shadow-primary/20 text-xs">
              1
            </div>
            <h3 className="text-xl font-bold tracking-tight">
              {t("steps.upload")}
            </h3>
          </div>
          <div className="relative">
            {previewUrl ? (
              <div className="space-y-4">
                <div className="relative rounded-2xl overflow-hidden border border-border max-w-md mx-auto">
                  <img
                    src={previewUrl}
                    className="w-full object-contain block"
                    style={{ maxHeight: "400px" }}
                  />
                  {showCaptions && captions.top && (
                    <div className="absolute top-3 inset-x-3 text-center pointer-events-none">
                      <p className="text-white font-black text-xl uppercase leading-[0.9] drop-shadow-[0_2px_2px_rgba(0,0,0,1)] [text-stroke:1px_black] px-1">
                        {captions.top}
                      </p>
                    </div>
                  )}
                  {showCaptions && captions.bottom && (
                    <div className="absolute bottom-3 inset-x-3 text-center pointer-events-none">
                      <p className="text-white font-black text-xl uppercase leading-[0.9] drop-shadow-[0_2px_2px_rgba(0,0,0,1)] [text-stroke:1px_black] px-1">
                        {captions.bottom}
                      </p>
                    </div>
                  )}
                </div>
                <div className="flex justify-center">
                  <label className="cursor-pointer">
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-full gap-2 font-bold border-border"
                      onClick={(e) => {
                        e.preventDefault();
                        const input = document.getElementById("file-input") as HTMLInputElement;
                        input?.click();
                      }}
                    >
                      <Upload className="w-4 h-4" />
                      Replace Image
                    </Button>
                    <input
                      id="file-input"
                      type="file"
                      className="hidden"
                      accept="image/*"
                      onChange={(e) => {
                        const s = e.target.files?.[0];
                        if (s) {
                          setFile(s);
                          setPreviewUrl(URL.createObjectURL(s));
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
            ) : (
              <div
                className={`border-2 border-dashed rounded-3xl p-12 flex flex-col items-center justify-center gap-4 bg-card/50 cursor-pointer transition-all ${isDragging ? "border-primary bg-primary/5 scale-[1.02]" : "border-border hover:border-primary/50"}`}
                onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(true); }}
                onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(false); }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file && file.type.startsWith("image/")) {
                    setFile(file);
                    setPreviewUrl(URL.createObjectURL(file));
                  }
                }}
                onClick={() => document.getElementById("file-input")?.click()}
              >
                <div className="p-5 rounded-full bg-primary/10 group-hover:bg-primary/20 transition-all">
                  <Upload className="w-8 h-8 text-primary" />
                </div>
                <div className="text-center">
                  <p className="font-bold text-lg">
                    {isDragging ? t("steps.uploadDrop") : t("steps.uploadHint")}
                  </p>
                  <p className="text-sm text-muted-foreground mt-1">
                    {t("steps.uploadFormats")}
                  </p>
                </div>
                <input
                  id="file-input"
                  type="file"
                  className="hidden"
                  accept="image/*"
                  onChange={(e) => {
                    const s = e.target.files?.[0];
                    if (s) {
                      setFile(s);
                      setPreviewUrl(URL.createObjectURL(s));
                    }
                  }}
                />
              </div>
            )}
          </div>
          </section>

        <section>
              <div className="flex items-center gap-3 mb-6">
                <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold shadow-lg shadow-primary/20 text-xs">
                  2
                </div>
                <h3 className="text-xl font-bold tracking-tight">
                  {t("steps.pickStyle")}
                </h3>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {STYLES.map((style) => (
                  <button
                    key={style.id}
                    onClick={() => setSelectedStyle(style.id)}
                    className={`relative aspect-square rounded-2xl overflow-hidden border-2 transition-all ${selectedStyle === style.id ? "border-primary ring-4 ring-primary/10 scale-95" : "border-border hover:border-primary/40 bg-card"}`}
                  >
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent z-10 opacity-60" />
                    <img
                      src={style.image}
                      className="w-full h-full object-cover transition-transform duration-500 hover:scale-110"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src =
                          `https://api.dicebear.com/7.x/shapes/svg?seed=${style.id}`;
                      }}
                    />
                    <span className="absolute bottom-3 left-3 right-3 text-[10px] font-bold text-white z-20 truncate uppercase drop-shadow-md">
                      {style.name}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section>
              <div className="flex items-center gap-3 mb-6">
                <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold shadow-lg shadow-primary/20 text-xs">
                  3
                </div>
                <h3 className="text-xl font-bold tracking-tight">
                  {t("steps.generate")}
                </h3>
              </div>
              <Card className="bg-card/50 shadow-lg p-8 space-y-8 rounded-[2rem]">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="space-y-2.5">
                    <Label className="text-sm font-bold opacity-80">
                      {t("steps.aiModel")}
                    </Label>
                    <Select value={selectedModel} onValueChange={setSelectedModel}>
                      <SelectTrigger className="bg-background/50 h-11">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {MODELS.filter(m => m.enabled).map(m => (
                          <SelectItem key={m.id} value={m.id}>
                            {m.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <Button
                  size="lg"
                  className="w-full h-16 text-lg font-black uppercase gap-3 shadow-2xl rounded-2xl"
                  onClick={handleGenerate}
                  disabled={!file || (genPhase !== "idle" && genPhase !== "done")}
                >
                  <Wand2
                    className={
                      genPhase === "generating" || genPhase === "processing"
                        ? "animate-spin"
                        : ""
                    }
                  />
                  {genPhase === "generating" || genPhase === "processing"
                    ? t("steps.btnGenerating")
                    : t("steps.btnGenerate")}
                </Button>
              </Card>
            </section>

        {/* 生成结果区：进度条 + 贴纸展示 */}
        {(genPhase === "generating" || genPhase === "processing" || genPhase === "done") && (
          <section className="space-y-6">
            {/* 进度条 */}
            {(genPhase === "generating" || genPhase === "processing") && (
              <div className="flex flex-col items-center justify-center rounded-3xl border border-border bg-card/50 p-12 gap-6">
                <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
                  <Wand2 className="w-8 h-8 text-primary animate-spin" />
                </div>
                <div className="space-y-2 text-center">
                  <p className="font-bold text-lg">
                    {genPhase === "generating"
                      ? "正在生成中，请稍后"
                      : "正在处理中，请稍后"}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {genPhase === "generating"
                      ? "AI 正在为您创作精彩内容..."
                      : "AI 正在移除背景 + 裁剪九宫格..."}
                  </p>
                </div>
                <div className="w-full max-w-xs h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-500"
                    style={{
                      width: genPhase === "generating" ? "60%" : "90%",
                    }}
                  />
                </div>
              </div>
            )}

            {/* 生成完成 */}
            {genPhase === "done" && (
              <div className="bg-card rounded-3xl border border-border p-8 space-y-8">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold shadow-lg text-xs">
                    ✨
                  </div>
                  <h3 className="text-xl font-bold tracking-tight">生成的表情包</h3>
                </div>

                {/* 透明底原图 */}
                {transparentUrl && (
                  <div className="text-center">
                    <p className="text-sm font-bold text-muted-foreground mb-3 uppercase tracking-widest">
                      透明底原图
                    </p>
                    <div className="relative inline-block rounded-2xl overflow-hidden border border-border"
                      style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10'%3E%3Crect width='10' height='10' fill='%23f6f6f6'/%3E%3Cpath d='M0 0h10v10H0z' fill='%23eee'/%3E%3Cpath d='M0 0h5v5H0zM5 5h5v5H5z' fill='%23fff'/%3E%3C/svg%3E\")", backgroundRepeat: "repeat" }}
                    >
                      <img
                        src={transparentUrl}
                        className="w-full max-w-md mx-auto block"
                        style={{ maxHeight: "300px" }}
                      />
                    </div>
                    <div className="flex justify-center mt-3">
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-full gap-2 font-bold"
                        onClick={() => downloadAsFile(transparentUrl!, "sticker_transparent.png")}
                      >
                        <Download className="w-4 h-4" />
                        下载透明底图片
                      </Button>
                    </div>
                  </div>
                )}

                {/* 九宫格裁剪结果 */}
                {splitUrls.length > 0 && (
                  <div className="text-center">
                    <p className="text-sm font-bold text-muted-foreground mb-3 uppercase tracking-widest">
                      九宫格贴纸（点击单独保存 / 打包下载）
                    </p>
                    <div className="grid grid-cols-3 gap-3 max-w-sm mx-auto mb-4">
                      {splitUrls.map((url, i) => (
                        <button
                          key={i}
                          className="relative aspect-square rounded-xl overflow-hidden border border-border hover:border-primary/50 hover:scale-105 transition-all cursor-pointer"
                          style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10'%3E%3Crect width='10' height='10' fill='%23f6f6f6'/%3E%3Cpath d='M0 0h10v10H0z' fill='%23eee'/%3E%3Cpath d='M0 0h5v5H0zM5 5h5v5H5z' fill='%23fff'/%3E%3C/svg%3E\")", backgroundRepeat: "repeat" }}
                          onClick={() => downloadAsFile(url, `sticker_${i + 1}.png`)}
                        >
                          <img
                            src={url}
                            className="w-full h-full object-contain"
                            alt={`Sticker ${i + 1}`}
                          />
                        </button>
                      ))}
                    </div>
                    <Button
                      className="gap-2 font-bold rounded-full"
                      onClick={() => downloadAsZip(splitUrls, "stickers.zip")}
                    >
                      <Download className="w-4 h-4" />
                      打包下载全部（ZIP）
                    </Button>
                  </div>
                )}

                {/* 重新生成 */}
                <div className="flex justify-center">
                  <Button
                    variant="outline"
                    className="rounded-full gap-2 font-bold"
                    onClick={() => {
                      setGenPhase("idle");
                      setRawImageUrl(null);
                      setTransparentUrl(null);
                      setSplitUrls([]);
                    }}
                  >
                    <Upload className="w-4 h-4" />
                    重新生成
                  </Button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Features Section */}
        <section ref={featuresRef} className="py-20 scroll-mt-20">
          <div className="text-center mb-16 space-y-4">
            <h2 className="text-4xl md:text-5xl font-black tracking-tight">
              {t("nav.features")}
            </h2>
            <p className="text-muted-foreground text-lg">
              {t("features.subtitle")}
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {features.map((f, i) => (
              <Card
                key={i}
                className="rounded-2xl border border-border p-6 text-center hover:border-primary/30 transition-all"
              >
                <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center mx-auto mb-4">
                  {i === 0 ? <Sparkles className="w-6 h-6" /> : i === 1 ? <Zap className="w-6 h-6" /> : <Rocket className="w-6 h-6" />}
                </div>
                <h3 className="font-bold text-lg mb-2">{f.title}</h3>
                <p className="text-sm text-muted-foreground">{f.desc}</p>
              </Card>
            ))}
          </div>
        </section>

        {/* Pricing Section */}
        <section ref={pricingRef} className="py-20 scroll-mt-20">
          <div className="text-center mb-16 space-y-4">
            <h2 className="text-4xl md:text-5xl font-black tracking-tight">
              {t("pricing.title")}
            </h2>
            <p className="text-muted-foreground text-lg">
              {t("pricing.subtitle")}
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <Card className="rounded-[2.5rem] border-2 shadow-sm flex flex-col overflow-hidden relative group hover:shadow-xl transition-all">
              <CardHeader className="p-8 pb-4">
                <CardTitle className="text-sm font-black uppercase tracking-[0.2em] text-muted-foreground">
                  {t("pricing.basic.name")}
                </CardTitle>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-5xl font-black">
                    {t("pricing.basic.price")}
                  </span>
                  <span className="text-muted-foreground font-bold">
                    {t("pricing.basic.period")}
                  </span>
                </div>
              </CardHeader>
              <CardContent className="p-8 pt-4 flex-1 space-y-4">
                {basicFeatures.map(
                  (f: string) => (
                    <div
                      key={f}
                      className="flex items-start gap-3 text-sm font-medium"
                    >
                      <div className="w-5 h-5 rounded-full bg-muted flex items-center justify-center mt-0.5">
                        <Check className="w-3 h-3 text-muted-foreground" />
                      </div>
                      <span>{f}</span>
                    </div>
                  ),
                )}
              </CardContent>
              <CardFooter className="p-8 pt-0">
                <Button
                  variant="secondary"
                  className="w-full h-12 rounded-xl font-bold uppercase tracking-wider"
                  disabled
                >
                  Current Plan
                </Button>
              </CardFooter>
            </Card>

            <Card className="rounded-[2.5rem] border-primary ring-4 ring-primary/10 shadow-2xl flex flex-col overflow-hidden relative scale-105 z-10 bg-primary text-primary-foreground">
              <div className="absolute top-4 right-4 bg-primary-foreground/20 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest">
                Most Popular
              </div>
              <CardHeader className="p-8 pb-4">
                <CardTitle className="text-sm font-black uppercase tracking-[0.2em] opacity-80">
                  {proProduct?.name || t("pricing.pro.name")}
                </CardTitle>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-5xl font-black">
                    {proProduct
                      ? formatPrice(proProduct.price, proProduct.currency)
                      : t("pricing.pro.price")}
                  </span>
                  <span className="opacity-80 font-bold">
                    {proProduct?.interval === "month"
                      ? "/月"
                      : t("pricing.pro.period")}
                  </span>
                </div>
              </CardHeader>
              <CardContent className="p-8 pt-4 flex-1 space-y-4">
                {proFeatures.map(
                  (f: string) => (
                    <div
                      key={f}
                      className="flex items-start gap-3 text-sm font-medium"
                    >
                      <div className="w-5 h-5 rounded-full bg-primary-foreground/20 flex items-center justify-center mt-0.5">
                        <Zap className="w-3 h-3" />
                      </div>
                      <span>{f}</span>
                    </div>
                  ),
                )}
              </CardContent>
              <CardFooter className="p-8 pt-0">
                {user && proProduct ? (
                  <CreemCheckout
                    productId={proProduct.id}
                    referenceId={user.id}
                    customer={{ email: user.email || "" }}
                    metadata={{
                      userId: user.id,
                      userEmail: user.email || "",
                    }}
                    checkoutPath="/api/checkout"
                  >
                    <Button
                      disabled={isPaying === "pro"}
                      className="w-full h-14 rounded-xl font-black uppercase tracking-wider bg-primary-foreground text-primary hover:bg-primary-foreground/90 shadow-xl transition-all"
                    >
                      {isPaying === "pro" ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        t("pricing.pro.button")
                      )}
                    </Button>
                  </CreemCheckout>
                ) : (
                  <Button
                    disabled
                    className="w-full h-14 rounded-xl font-black uppercase tracking-wider"
                  >
                    {t("pricing.pro.button")}
                  </Button>
                )}
              </CardFooter>
            </Card>

            <Card className="rounded-[2.5rem] border-2 shadow-sm flex flex-col overflow-hidden relative group hover:shadow-xl transition-all">
              <CardHeader className="p-8 pb-4">
                <CardTitle className="text-sm font-black uppercase tracking-[0.2em] text-muted-foreground">
                  {oneTimeProduct?.name || t("pricing.oneTime.name")}
                </CardTitle>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-5xl font-black">
                    {oneTimeProduct
                      ? formatPrice(
                          oneTimeProduct.price,
                          oneTimeProduct.currency,
                        )
                      : t("pricing.oneTime.price")}
                  </span>
                  <span className="text-muted-foreground font-bold">
                    {t("pricing.oneTime.period")}
                  </span>
                </div>
              </CardHeader>
              <CardContent className="p-8 pt-4 flex-1 space-y-4">
                {oneTimeFeatures.map(
                  (f: string) => (
                    <div
                      key={f}
                      className="flex items-start gap-3 text-sm font-medium"
                    >
                      <div className="w-5 h-5 rounded-full bg-muted flex items-center justify-center mt-0.5">
                        <Rocket className="w-3 h-3 text-muted-foreground" />
                      </div>
                      <span>{f}</span>
                    </div>
                  ),
                )}
              </CardContent>
              <CardFooter className="p-8 pt-0">
                {user && oneTimeProduct ? (
                  <CreemCheckout
                    productId={oneTimeProduct.id}
                    referenceId={user.id}
                    customer={{ email: user.email || "" }}
                    metadata={{
                      userId: user.id,
                      userEmail: user.email || "",
                    }}
                    checkoutPath="/api/checkout"
                  >
                    <Button
                      disabled={isPaying === "oneTime"}
                      variant="outline"
                      className="w-full h-12 rounded-xl font-bold uppercase tracking-wider border-2 border-primary/20 hover:border-primary/50 transition-all"
                    >
                      {isPaying === "oneTime" ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        t("pricing.oneTime.button")
                      )}
                    </Button>
                  </CreemCheckout>
                ) : (
                  <Button
                    disabled
                    variant="outline"
                    className="w-full h-12 rounded-xl font-bold uppercase tracking-wider border-2 border-primary/20"
                  >
                    {t("pricing.oneTime.button")}
                  </Button>
                )}
              </CardFooter>
            </Card>
          </div>
        </section>

        {/* FAQ Section */}
        <section ref={faqRef} className="py-20 scroll-mt-20">
          <div className="text-center mb-16 space-y-4">
            <h2 className="text-4xl md:text-5xl font-black tracking-tight">
              {t("nav.faq")}
            </h2>
          </div>
          <div className="max-w-2xl mx-auto space-y-4">
            {faqItems.map((item, i) => (
              <Card key={i} className="rounded-2xl border border-border p-6">
                <h3 className="font-bold text-base mb-2">{item.q}</h3>
                <p className="text-sm text-muted-foreground">{item.a}</p>
              </Card>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
