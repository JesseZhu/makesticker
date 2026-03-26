"use client";

import React, { useState, useRef } from "react";
import { Sparkles, Github, Mail, AlertCircle, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [isReset, setIsReset] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabaseRef = useRef<any>(null);
  const getSupabase = () => {
    if (!supabaseRef.current) supabaseRef.current = createClient();
    return supabaseRef.current;
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMsg(null);
    
    try {
      if (isSignUp) {
        console.log("Attempting Sign Up for:", email);
        const { data, error } = await getSupabase().auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        
        if (error) throw error;
        
        if (data.user && data.session === null) {
          toast.info("Check your email", { description: "We sent a confirmation link to your inbox." });
          setErrorMsg("Please confirm your email before logging in.");
        } else {
          toast.success("Account created successfully!");
          window.location.href = "/";
        }
      } else {
        console.log("Attempting Sign In for:", email);
        const { error } = await getSupabase().auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        toast.success("Welcome back!");
        window.location.href = "/";
      }
    } catch (err: any) {
      console.error("Auth error detail:", err);
      setErrorMsg(err.message || "Authentication failed.");
      toast.error("Auth Error", { description: err.message });
    } finally {
      setIsLoading(false);
    }
  };

  const handleOAuth = async (provider: 'github' | 'google') => {
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) toast.error(`Error connecting to ${provider}`);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      toast.error("Please enter your email address");
      return;
    }
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const { error } = await getSupabase().auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/callback`,
      });
      if (error) throw error;
      toast.success("Password reset email sent!", {
        description: "Check your inbox and follow the link to reset your password.",
      });
      setIsReset(false);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to send reset email.");
      toast.error("Error", { description: err.message });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50/50 dark:bg-zinc-950 p-4">
      <Card className="w-full max-w-md shadow-xl border-2 border-primary/5">
        <CardHeader className="text-center space-y-1">
          <div className="flex justify-center mb-4">
            <div className="bg-primary p-2 rounded-xl">
              <Sparkles className="w-6 h-6 text-primary-foreground" />
            </div>
          </div>
          <CardTitle className="text-2xl font-bold tracking-tight">
            {isReset ? "Reset Password" : isSignUp ? "Create an Account" : "Welcome Back"}
          </CardTitle>
          <CardDescription>
            {isReset ? "We'll send you a link to reset your password" : isSignUp ? "Sign up for MakeSticker" : "Sign in to your account"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {errorMsg && (
            <Alert variant="destructive" className="bg-destructive/10 text-destructive border-destructive/20 animate-in fade-in zoom-in duration-300">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Notice</AlertTitle>
              <AlertDescription>{errorMsg}</AlertDescription>
            </Alert>
          )}

          {isReset ? (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email" type="email" placeholder="m@example.com"
                  value={email} onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <Button className="w-full font-bold h-11" type="submit" disabled={isLoading}>
                {isLoading ? "Sending..." : "Send Reset Link"}
              </Button>
              <div className="text-center text-sm text-muted-foreground">
                <button
                  onClick={(e) => { e.preventDefault(); setIsReset(false); setErrorMsg(null); }}
                  className="text-primary hover:underline font-bold"
                  type="button"
                >
                  Back to sign in
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleAuth} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email" type="email" placeholder="m@example.com"
                  value={email} onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  {!isSignUp && (
                    <button
                      type="button"
                      onClick={() => { setIsReset(true); setErrorMsg(null); }}
                      className="text-xs text-primary hover:underline font-bold"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    value={password} onChange={(e) => setPassword(e.target.value)}
                    required
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <Button className="w-full font-bold h-11" type="submit" disabled={isLoading}>
                {isLoading ? "Processing..." : (isSignUp ? "Create Account (Sign Up)" : "Sign In")}
              </Button>
            </form>
          )}

          {!isReset && (
          <>
          <div className="relative">
            <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-2 text-muted-foreground">Or</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Button variant="outline" className="gap-2" onClick={() => handleOAuth('github')} type="button">
              <Github className="w-4 h-4" /> Github
            </Button>
            <Button variant="outline" className="gap-2" onClick={() => handleOAuth('google')} type="button">
              <Mail className="w-4 h-4" /> Google
            </Button>
          </div>
          </>
          )}

          {!isReset && (
          <div className="text-center text-sm text-muted-foreground mt-4">
            {isSignUp ? "Already have an account?" : "New to MakeSticker?"}{" "}
            <button
              onClick={(e) => { e.preventDefault(); setIsSignUp(!isSignUp); setErrorMsg(null); }}
              className="text-primary hover:underline font-bold"
              type="button"
            >
              {isSignUp ? "Log In here" : "Sign Up Now"}
            </button>
          </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
