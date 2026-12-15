"use client";

// frontend/features/auth/components/auth-form.tsx ->	Reusable authentication form component used for login or registration.

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, LockKeyhole } from "lucide-react";

type AuthFormProps = {
  mode: "login" | "register";
};

export default function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const isRegister = mode === "register";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error ?? "Authentication failed. Please try again.");
        return;
      }

      router.replace("/chat");
      router.refresh();
    } catch {
      setError("Unable to reach DocLens. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-neutral-950 px-5 py-16 text-white">
      <Link
        href="/"
        className="absolute left-6 top-6 text-2xl font-bold tracking-tight sm:left-10 sm:top-8"
      >
        DocLens <span className="text-sm">◉</span>
      </Link>

      <section className="w-full max-w-md rounded-2xl border border-white/15 bg-white/5 p-7 shadow-2xl sm:p-10">
        <div className="mb-7 flex size-11 items-center justify-center rounded-full border border-white/30">
          <LockKeyhole size={19} />
        </div>

        <p className="text-xs font-medium uppercase tracking-widest text-neutral-400">
          Private document workspace
        </p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
          {isRegister ? "Create your account." : "Welcome back."}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-neutral-400">
          {isRegister
            ? "Create a private space for the documents you rely on."
            : "Sign in to continue to your private document workspace."}
        </p>

        <form onSubmit={handleSubmit} className="mt-8 grid gap-4">
          <label
            htmlFor="email"
            className="text-xs font-medium uppercase tracking-wider text-neutral-300"
          >
            Email address
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            maxLength={254}
            required
            className="rounded-lg border border-white/20 bg-white/5 px-4 py-3 text-sm text-white outline-none transition placeholder:text-neutral-500 focus:border-white/70"
          />

          <label
            htmlFor="password"
            className="text-xs font-medium uppercase tracking-wider text-neutral-300"
          >
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete={isRegister ? "new-password" : "current-password"}
            placeholder={isRegister ? "At least 8 characters" : "Your password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength={isRegister ? 8 : undefined}
            maxLength={128}
            required
            className="rounded-lg border border-white/20 bg-white/5 px-4 py-3 text-sm text-white outline-none transition placeholder:text-neutral-500 focus:border-white/70"
          />

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-3 flex items-center justify-center gap-3 rounded-full bg-white px-5 py-4 text-xs font-bold uppercase tracking-widest text-neutral-950 transition hover:bg-neutral-200 disabled:cursor-wait disabled:opacity-50"
          >
            {loading
              ? "Please wait…"
              : isRegister
                ? "Create account"
                : "Sign in"}
            {!loading && <ArrowRight size={16} />}
          </button>
        </form>

        <p className="mt-7 text-center text-sm text-neutral-400">
          {isRegister ? "Already have an account?" : "New to DocLens?"}{" "}
          <Link
            href={isRegister ? "/login" : "/register"}
            className="font-medium text-white underline underline-offset-4"
          >
            {isRegister ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </section>

      <p className="mt-8 flex items-center gap-2 text-center text-xs uppercase tracking-widest text-neutral-500">
        <LockKeyhole size={13} /> Your documents. Your private workspace.
      </p>
    </main>
  );
}
