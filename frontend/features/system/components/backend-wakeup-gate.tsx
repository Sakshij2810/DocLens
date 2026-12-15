"use client";

// frontend/features/system/components/backend-wakeup-gate.tsx ->	Handles the backend wake-up/loading experience when the Render backend is sleeping or unavailable.

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  BrainCircuit,
  CheckCircle2,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

export function BackendWakeupGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [retry, setRetry] = useState(0);

  const requiresBackend = ["/chat", "/login", "/register"].some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );

  useEffect(() => {
    if (!requiresBackend) {
      setReady(true);
      return;
    }

    let cancelled = false;
    const startedAt = Date.now();

    setReady(false);
    setElapsed(0);

    const clock = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);

    const sleep = (ms: number) =>
      new Promise<void>((resolve) => window.setTimeout(resolve, ms));

    async function checkBackend() {
      while (!cancelled) {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 12000);

        try {
          const response = await fetch("/health", {
            method: "GET",
            cache: "no-store",
            signal: controller.signal,
          });

          if (response.ok) {
            if (!cancelled) {
              setReady(true);
            }
            break;
          }
        } catch {
          // Render may still be starting. Retry automatically.
        } finally {
          window.clearTimeout(timeout);
        }

        if (!cancelled) {
          await sleep(2500);
        }
      }
    }

    void checkBackend();

    return () => {
      cancelled = true;
      window.clearInterval(clock);
    };
  }, [requiresBackend, retry]);

  if (ready) {
    return <>{children}</>;
  }

  if (!requiresBackend) {
    return <>{children}</>;
  }

  const takingLonger = elapsed >= 75;

  const status =
    elapsed < 5
      ? "Establishing a secure connection..."
      : elapsed < 25
        ? "Waking up your application server..."
        : elapsed < 50
          ? "Initializing document intelligence..."
          : "Waiting for backend services...";

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#080515] px-6 text-white">
      <div className="pointer-events-none absolute -left-40 top-0 h-[440px] w-[440px] rounded-full bg-[#3700D9]/50 blur-[130px] animate-pulse" />
      <div
        className="pointer-events-none absolute -right-32 top-20 h-[420px] w-[420px] rounded-full bg-[#8C00FF]/40 blur-[130px] animate-pulse"
        style={{ animationDelay: "1.5s" }}
      />
      <div
        className="pointer-events-none absolute bottom-[-180px] left-1/3 h-[400px] w-[500px] rounded-full bg-[#FF5548]/20 blur-[140px] animate-pulse"
        style={{ animationDelay: "2.5s" }}
      />

      <div className="relative z-10 mx-auto flex w-full max-w-lg flex-col items-center text-center">
        <div className="mb-16 flex w-full items-center justify-between">
          <span className="text-2xl font-bold tracking-tight">DocLens</span>
        </div>

        <div className="relative mb-10 flex h-32 w-32 items-center justify-center">
          <div className="absolute inset-0 rounded-full border border-[#8C00FF]/50 animate-ping opacity-30" />
          <div className="absolute inset-2 rounded-full border border-[#A044FF]/60 animate-spin [animation-duration:12s]" />
          <div className="absolute inset-5 rounded-full border border-[#FF5548]/30" />

          <div className="relative flex h-20 w-20 items-center justify-center rounded-full border border-[#A044FF]/60 bg-gradient-to-br from-[#3700D9] to-[#16002D] shadow-[0_0_60px_rgba(140,0,255,0.45)]">
            <BrainCircuit size={36} strokeWidth={1.3} />
          </div>

          <Sparkles
            size={18}
            className="absolute right-0 top-3 text-[#FF7766]"
          />
        </div>

        <div className="mb-3 flex items-center gap-2 text-[10px] font-medium tracking-[0.25em] text-[#B995FF]">
          <LoaderCircle size={13} className="animate-spin" />
          INITIALIZING DOCLENS
        </div>

        <h1 className="mb-4 text-3xl font-semibold tracking-tight sm:text-4xl">
          Waking up your
          <br />
          <span className="bg-gradient-to-r from-[#B78AFF] via-[#E1A0FF] to-[#FF7867] bg-clip-text text-transparent">
            workspace.
          </span>
        </h1>

        <p className="mb-10 max-w-sm text-sm leading-7 text-white/55">
          Preparing your secure document intelligence environment. Your
          workspace will be ready shortly.
        </p>

        <div className="w-full rounded-2xl border border-white/10 bg-white/[0.045] p-5 text-left backdrop-blur-xl">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-xs text-white/65">Backend connection</span>
            <span className="font-mono text-xs text-[#D1B8FF]">
              {Math.floor(elapsed / 60)
                .toString()
                .padStart(2, "0")}
              :{(elapsed % 60).toString().padStart(2, "0")}
            </span>
          </div>

          <div className="mb-4 flex items-center gap-3">
            <LoaderCircle
              size={16}
              className="shrink-0 animate-spin text-[#B78AFF]"
            />
            <span className="text-sm text-white/85">{status}</span>
          </div>

          <div className="h-px w-full bg-gradient-to-r from-[#8C00FF] via-[#FF5548] to-transparent" />

          <div className="mt-4 flex items-center gap-2 text-xs text-white/45">
            <ShieldCheck size={15} className="text-[#B995FF]" />
            Your documents remain private.
          </div>
        </div>

        {takingLonger && (
          <div className="mt-7">
            <p className="mb-4 text-xs leading-6 text-white/50">
              The server is taking longer than expected. This can happen when a
              free hosting instance wakes up. We are still checking
              automatically.
            </p>
            <button
              onClick={() => setRetry((value) => value + 1)}
              className="rounded-full border border-white/20 px-6 py-2.5 text-xs tracking-wider transition hover:border-[#B78AFF] hover:bg-white/10"
            >
              RETRY CONNECTION
            </button>
          </div>
        )}

        <div className="mt-12 flex items-center gap-2 text-[10px] tracking-[0.2em] text-white/30">
          <CheckCircle2 size={13} />
          INTELLIGENCE. PRECISION. TRUST.
        </div>
      </div>
    </main>
  );
}
