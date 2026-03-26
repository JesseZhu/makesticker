"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function AuthErrorPage() {
  useEffect(() => {
    console.error("Auth callback error - check server logs");
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center space-y-4">
        <h1 className="text-2xl font-bold">Authentication Error</h1>
        <p className="text-muted-foreground">
          Unable to complete authentication. Please try again.
        </p>
        <Link href="/login">
          <button className="px-6 py-2 bg-primary text-primary-foreground rounded-full font-bold">
            Back to Login
          </button>
        </Link>
      </div>
    </div>
  );
}
