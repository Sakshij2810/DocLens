"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FileText,
  FolderOpen,
  LockKeyhole,
  LogOut,
  Plus,
  Settings2,
  Sparkles,
} from "lucide-react";

type User = {
  id: string;
  email: string;
};

function LensMark({ small = false }: { small?: boolean }) {
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-white via-neutral-400 to-neutral-800 shadow-lg ${
        small ? "size-6" : "size-8"
      }`}
      aria-hidden="true"
    >
      <span className={`rounded-full bg-neutral-950 ${small ? "size-4" : "size-5"}`} />
      <span className={`absolute rounded-full bg-white ${small ? "size-1.5" : "size-2"}`} />
    </span>
  );
}

export default function ChatPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadSession() {
      try {
        const response = await fetch("/api/auth/me", {
          credentials: "include",
          cache: "no-store",
        });

        if (response.status === 401) {
          router.replace("/login");
          return;
        }

        if (!response.ok) {
          throw new Error("Your session could not be verified.");
        }

        const data = await response.json();

        if (active) {
          setUser(data.user);
        }
      } catch {
        if (active) {
          setError("Unable to connect to DocLens. Please try again.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadSession();

    return () => {
      active = false;
    };
  }, [router]);

  async function handleLogout() {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-neutral-950 text-sm text-neutral-400">
        Verifying your private workspace…
      </main>
    );
  }

  if (error) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-neutral-950 px-6 text-center text-white">
        <p className="text-sm text-neutral-300">{error}</p>
        <button
          onClick={() => window.location.reload()}
          className="rounded-full border border-white/30 px-5 py-3 text-sm"
        >
          Try again
        </button>
      </main>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <main className="grid min-h-screen bg-neutral-950 text-neutral-100 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <aside className="flex flex-col border-b border-white/10 bg-neutral-900/80 p-5 lg:min-h-screen lg:border-b-0 lg:border-r">
        <Link href="/" className="mb-8 flex items-center gap-3 text-lg font-bold tracking-tight">
          <LensMark />
          DocLens
        </Link>

        <div className="mb-8 flex items-center gap-3 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm">
          <Plus size={16} />
          <span>New question</span>
        </div>

        <p className="mb-3 px-2 text-xs uppercase tracking-widest text-neutral-500">
          Workspace
        </p>
        <nav className="grid gap-1">
          <div className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm text-neutral-400">
            <FolderOpen size={16} />
            Documents
          </div>
          <div className="flex items-center gap-3 rounded-lg border border-white/15 bg-white/10 px-3 py-3 text-sm text-white">
            <Sparkles size={16} />
            Conversations
          </div>
        </nav>

        <div className="mt-8 border-t border-white/10 pt-5">
          <p className="mb-3 px-2 text-xs uppercase tracking-widest text-neutral-500">
            Your documents
          </p>
          <div className="flex items-center gap-3 px-2 py-3 text-sm text-neutral-500">
            <FileText size={16} />
            <span>No documents uploaded yet</span>
          </div>
        </div>

        <div className="mt-auto border-t border-white/10 pt-5">
          <div className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-full border border-white/30 bg-white/10 text-xs uppercase">
              {user.email.slice(0, 1)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{user.email}</p>
              <p className="mt-1 text-xs text-neutral-500">Private workspace</p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="mt-4 flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm text-neutral-400 transition hover:bg-white/10 hover:text-white"
          >
            <LogOut size={16} />
            Sign out
          </button>
        </div>
      </aside>

      <section className="flex min-w-0 flex-col">
        <header className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4 sm:px-8">
          <p className="text-xs uppercase tracking-widest text-neutral-500">
            Workspace <span className="mx-2">/</span>
            <span className="text-white">Conversations</span>
          </p>
          <div className="flex items-center gap-2 text-xs text-neutral-400">
            <LockKeyhole size={14} />
            Private workspace
            <Settings2 size={16} className="ml-3" />
          </div>
        </header>

        <div className="grid flex-1 lg:grid-cols-12">
          <section className="flex min-h-[70vh] flex-col items-center justify-center px-6 py-16 text-center lg:col-span-8">
            <LensMark />
            <p className="mt-6 text-xs uppercase tracking-widest text-neutral-500">
              Your workspace is ready
            </p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              Start with your documents.
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-relaxed text-neutral-400">
              Upload your documents to build your private library. Once they
              have been processed, you will be able to ask questions and inspect
              the evidence behind answers.
            </p>
            <div className="mt-8 flex items-center gap-3 rounded-full border border-white/15 bg-white/5 px-5 py-3 text-sm text-neutral-400">
              <FileText size={16} />
              Document upload is coming next
            </div>
          </section>

          <aside className="border-t border-white/10 bg-white/[0.03] p-6 lg:col-span-4 lg:border-l lg:border-t-0">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider">
                Sources
              </h2>
              <span className="text-xs text-neutral-500">No sources yet</span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-neutral-500">
              Source passages and page references will appear here when you ask
              questions about your uploaded documents.
            </p>
            <div className="mt-6 rounded-xl border border-white/10 bg-white/5 p-4">
              <p className="text-sm font-medium">Evidence first</p>
              <p className="mt-2 text-xs leading-relaxed text-neutral-400">
                Answers should be checked against their original passages,
                especially when making important decisions.
              </p>
            </div>
          </aside>
        </div>
      </section>
    </main>
  );
}
