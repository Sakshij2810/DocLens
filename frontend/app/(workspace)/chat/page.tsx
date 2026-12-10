"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock3,
  FileText,
  FolderOpen,
  LockKeyhole,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  RefreshCw,
  Settings2,
  Sparkles,
  Upload,
  X,
} from "lucide-react";

type User = {
  id: string;
  email: string;
};

type DocumentRecord = {
  id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  status: string;
  created_at: string;
  updated_at: string;
  version_number: number | null;
  version_status: string | null;
};

type WorkspaceView = "conversations" | "documents";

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

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
  }).format(new Date(value));
}

function statusLabel(status: string) {
  switch (status) {
    case "ready":
      return "Ready";
    case "failed":
      return "Failed";
    case "deleting":
      return "Deleting";
    case "processing":
      return "Processing";
    case "queued":
      return "Queued";
    default:
      return status;
  }
}

export default function ChatPage() {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);

  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [documentsError, setDocumentsError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [view, setView] = useState<WorkspaceView>("conversations");
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const loadDocuments = useCallback(async () => {
    setDocumentsLoading(true);
    setDocumentsError("");

    try {
      const response = await fetch("/api/documents", {
        credentials: "include",
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("Your documents could not be loaded.");
      }

      const data = await response.json();
      setDocuments(data.documents ?? []);
    } catch {
      setDocumentsError("Unable to load your documents. Please try again.");
    } finally {
      setDocumentsLoading(false);
    }
  }, []);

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

  useEffect(() => {
    if (user) void loadDocuments();
  }, [user, loadDocuments]);

  useEffect(() => {
    if (window.matchMedia("(max-width: 1023px)").matches) {
      setMobileSidebarOpen(false);
    }
  }, []);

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

  async function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) return;

    setUploadError("");
    setUploadMessage("");

    if (file.type !== "application/pdf" || !file.name.toLowerCase().endsWith(".pdf")) {
      setUploadError("Choose a PDF file to upload.");
      return;
    }

    if (file.size > 20 * 1024 * 1024) {
      setUploadError("This PDF is larger than the 20 MB upload limit.");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    setUploading(true);

    try {
      const response = await fetch("/api/documents", {
        method: "POST",
        credentials: "include",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error ?? "The PDF could not be uploaded.");
      }

      setUploadMessage(
        `${data.document.filename} was uploaded. It is queued, but document processing is not active yet.`,
      );
      setView("documents");
      await loadDocuments();
    } catch (uploadFailure) {
      setUploadError(
        uploadFailure instanceof Error
          ? uploadFailure.message
          : "The PDF could not be uploaded. Please try again.",
      );
    } finally {
      setUploading(false);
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

  if (!user) return null;

  const readyCount = documents.filter((document) => document.status === "ready").length;

  return (
    <main className={`grid min-h-screen bg-[#080808] text-neutral-100 ${
      desktopSidebarOpen ? "lg:grid-cols-[14.75rem_minmax(0,1fr)]" : "lg:grid-cols-1"
    }`}>
      {mobileSidebarOpen && (
        <button
          type="button"
          aria-label="Close sidebar"
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
        />
      )}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col overflow-y-auto border-r border-white/10 bg-[#0f0f0f] p-5 pb-24 transition-transform duration-300 lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-auto lg:translate-x-0 lg:border-r-0 ${
      `${mobileSidebarOpen ? "translate-x-0" : "-translate-x-full"} ${desktopSidebarOpen ? "lg:flex" : "lg:hidden"}`
    }`}>
        <div className="mb-8 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-3 text-lg font-bold tracking-tight">
          <LensMark />
            <span>DocLens</span>
          </Link>
          <button
            type="button"
            aria-label="Close sidebar"
            onClick={() => setMobileSidebarOpen(false)}
            className="grid size-9 place-items-center rounded-full border border-white/20 text-neutral-300 transition hover:bg-white/10 lg:hidden"
          >
            <X size={17} />
          </button>
        </div>

        <button
          onClick={() => setView("conversations")}
          className="flex h-10 items-center gap-3 rounded-full border border-white/30 bg-white/[0.04] px-4 text-left text-xs uppercase tracking-wider text-white transition hover:bg-white/10"
        >
          <Plus size={16} />
          <span className="inline">New question</span>
        </button>

        <p className="mb-3 mt-8 px-2 text-xs uppercase tracking-widest text-neutral-500">
          Workspace
        </p>
        <nav className="grid gap-1">
          <button
            onClick={() => setView("documents")}
            className={`flex items-center gap-3 rounded-lg px-3 py-3 text-left text-sm transition ${
              view === "documents"
                ? "border border-white/30 bg-white/10 text-white"
                : "text-neutral-400 hover:bg-white/5 hover:text-white"
            }`}
          >
            <FolderOpen size={16} />
            <span className="inline">Documents</span>
          </button>
          <button
            onClick={() => setView("conversations")}
            className={`flex items-center gap-3 rounded-lg px-3 py-3 text-left text-sm transition ${
              view === "conversations"
                ? "border border-white/30 bg-white/10 text-white"
                : "text-neutral-400 hover:bg-white/5 hover:text-white"
            }`}
          >
            <MessageSquare size={16} />
            <span className="inline">Conversations</span>
          </button>
        </nav>

        <div className="mt-8 border-t border-white/10 pt-5">
          <div className="mb-3 flex items-center justify-between px-2">
            <p className="text-xs uppercase tracking-widest text-neutral-500">
              Your documents
            </p>
            <span className="text-xs text-neutral-500">{documents.length}</span>
          </div>

          {documents.length === 0 && !documentsLoading ? (
            <p className="px-2 py-3 text-xs leading-relaxed text-neutral-500">
              No documents uploaded yet
            </p>
          ) : (
            <div className="grid gap-1">
              {documents.slice(0, 5).map((document) => (
                <button
                  key={document.id}
                  onClick={() => setView("documents")}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-lg px-2 py-2 text-left transition hover:bg-white/5"
                  title={document.filename}
                >
                  <span className="rounded border border-white/40 px-1 py-1 text-[9px] text-white">
                    PDF
                  </span>
                  <span className="min-w-0 truncate text-xs text-neutral-300">
                    {document.filename}
                  </span>
                  <span
                    className={`size-1.5 rounded-full ${
                      (document.version_status ?? document.status) === "ready" ? "bg-white" : "bg-neutral-500"
                    }`}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mt-auto border-t border-white/10 pt-5">
          <div className="flex items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-white/30 bg-white/10 text-xs uppercase">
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
            <span className="inline">Sign out</span>
          </button>
        </div>
      </aside>

      <section className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0e0e0e]/90 px-5 py-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label={mobileSidebarOpen ? "Close sidebar" : "Open sidebar"}
              aria-expanded={mobileSidebarOpen}
              onClick={() => setMobileSidebarOpen((open) => !open)}
              className="grid size-9 shrink-0 place-items-center rounded-full border border-white/25 bg-white/[0.05] text-white transition hover:bg-white/10 lg:hidden"
            >
              <Menu size={17} />
            </button>
            <button
              type="button"
              aria-label={desktopSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
              aria-expanded={desktopSidebarOpen}
              onClick={() => setDesktopSidebarOpen((open) => !open)}
              className="hidden size-9 shrink-0 place-items-center rounded-full border border-white/25 bg-white/[0.05] text-white transition hover:bg-white/10 lg:grid"
            >
              <Menu size={17} />
            </button>
            <p className="truncate text-xs uppercase tracking-widest text-neutral-500">
              Workspace <span className="mx-2">/</span>
              <span className="text-white">
                {view === "documents" ? "Documents" : "Conversations"}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-neutral-400">
            <LockKeyhole size={14} />
            <span className="hidden sm:inline">Private workspace</span>
            <Settings2 size={16} className="ml-3" />
          </div>
        </header>

        <div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <section className="flex min-w-0 flex-col border-white/10 lg:border-r">
            {view === "documents" ? (
              <div className="flex flex-1 flex-col px-5 py-8 sm:px-8 lg:px-10">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-widest text-neutral-500">
                      Private library
                    </p>
                    <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
                      Your documents
                    </h1>
                    <p className="mt-2 max-w-xl text-sm leading-relaxed text-neutral-400">
                      Upload and manage the PDFs in your private workspace.
                    </p>
                  </div>
                  <button
                    onClick={() => fileInput.current?.click()}
                    disabled={uploading}
                    className="flex items-center gap-2 rounded-full border border-white/50 bg-white px-5 py-3 text-sm font-medium text-neutral-950 transition hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Upload size={16} />
                    {uploading ? "Uploading…" : "Upload PDF"}
                  </button>
                  <input
                    ref={fileInput}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={handleUpload}
                  />
                </div>

                {uploadMessage && (
                  <div className="mt-6 flex items-start gap-3 rounded-xl border border-white/20 bg-white/[0.06] p-4 text-sm text-neutral-200">
                    <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
                    <p>{uploadMessage}</p>
                    <button
                      onClick={() => setUploadMessage("")}
                      className="ml-auto text-neutral-400 hover:text-white"
                      aria-label="Dismiss upload message"
                    >
                      <X size={16} />
                    </button>
                  </div>
                )}

                {uploadError && (
                  <div className="mt-6 flex items-start gap-3 rounded-xl border border-white/30 bg-white/[0.06] p-4 text-sm text-white">
                    <X size={18} className="mt-0.5 shrink-0" />
                    <p>{uploadError}</p>
                    <button
                      onClick={() => setUploadError("")}
                      className="ml-auto text-neutral-400 hover:text-white"
                      aria-label="Dismiss upload error"
                    >
                      <X size={16} />
                    </button>
                  </div>
                )}

                <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-white/15 bg-white/[0.04] p-4">
                    <p className="text-xs text-neutral-500">Total documents</p>
                    <p className="mt-2 text-2xl font-semibold tabular-nums">{documents.length}</p>
                  </div>
                  <div className="rounded-xl border border-white/15 bg-white/[0.04] p-4">
                    <p className="text-xs text-neutral-500">Ready to query</p>
                    <p className="mt-2 text-2xl font-semibold tabular-nums">{readyCount}</p>
                  </div>
                  <div className="col-span-2 rounded-xl border border-white/15 bg-white/[0.04] p-4 sm:col-span-1">
                    <p className="text-xs text-neutral-500">Upload limit</p>
                    <p className="mt-2 text-2xl font-semibold">20 MB</p>
                  </div>
                </div>

                <div className="mt-8 flex items-center justify-between border-b border-white/15 pb-4">
                  <h2 className="text-sm font-semibold">All files</h2>
                  <button
                    onClick={() => void loadDocuments()}
                    disabled={documentsLoading}
                    className="flex items-center gap-2 text-xs text-neutral-400 transition hover:text-white disabled:opacity-50"
                  >
                    <RefreshCw size={13} className={documentsLoading ? "animate-spin" : ""} />
                    Refresh
                  </button>
                </div>

                {documentsError && (
                  <p className="mt-5 text-sm text-neutral-300">{documentsError}</p>
                )}

                {documentsLoading && documents.length === 0 ? (
                  <div className="flex items-center gap-3 py-12 text-sm text-neutral-400">
                    <RefreshCw size={16} className="animate-spin" />
                    Loading your documents…
                  </div>
                ) : documents.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
                    <span className="flex size-14 items-center justify-center rounded-full border border-white/20 bg-white/[0.05]">
                      <FolderOpen size={22} className="text-neutral-300" />
                    </span>
                    <h2 className="mt-5 text-lg font-medium">Your library is empty</h2>
                    <p className="mt-2 max-w-sm text-sm leading-relaxed text-neutral-400">
                      Upload a PDF to add it to your private library. You can upload files up to 20 MB.
                    </p>
                    <button
                      onClick={() => fileInput.current?.click()}
                      className="mt-6 flex items-center gap-2 rounded-full border border-white/40 px-5 py-3 text-sm transition hover:bg-white/10"
                    >
                      <Plus size={16} />
                      Choose a PDF
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-white/10">
                    {documents.map((document) => (
                      <article
                        key={document.id}
                        className="flex flex-wrap items-center justify-between gap-4 py-5"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/[0.05]">
                            <FileText size={19} />
                          </span>
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-medium">
                              {document.filename}
                            </h3>
                            <p className="mt-1 text-xs text-neutral-500">
                              {formatSize(Number(document.size_bytes))} ·{" "}
                              {formatDate(document.created_at)}
                              {document.version_number
                                ? ` · v${document.version_number}`
                                : ""}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.04] px-3 py-2 text-xs text-neutral-300">
                            {document.status === "ready" ? (
                              <CheckCircle2 size={13} />
                            ) : (
                              <Clock3 size={13} />
                            )}
                            {statusLabel(document.version_status ?? document.status)}
                          </span>
                          <a
                            href={`/api/documents/${document.id}/file`}
                            className="text-xs text-neutral-300 underline decoration-white/30 underline-offset-4 transition hover:text-white"
                          >
                            Download
                          </a>
                        </div>
                      </article>
                    ))}
                  </div>
                )}

                <p className="mt-6 border-t border-white/10 pt-4 text-xs leading-relaxed text-neutral-500">
                  Uploaded files are stored privately. Processing and document search are not active yet; files remain queued until the ingestion worker is implemented.
                </p>
              </div>
            ) : (
              <>
                <div className="flex min-h-18 items-center justify-between gap-3 border-b border-white/10 bg-white/[0.03] px-5 sm:px-8">
                  <div>
                    <h1 className="text-sm font-semibold">Your conversations</h1>
                    <p className="mt-1 text-xs text-neutral-500">
                      {documents.length} documents · current library
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setView("documents");
                      setUploadError("");
                    }}
                    className="rounded-full border border-white/25 bg-white/[0.05] px-3 py-2 text-xs text-neutral-200 transition hover:bg-white/10"
                  >
                    View documents
                  </button>
                </div>
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
                  <LensMark />
                  <p className="mt-6 text-xs uppercase tracking-widest text-neutral-500">
                    Evidence-first workspace
                  </p>
                  <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
                    Start with your documents.
                  </h2>
                  <p className="mt-4 max-w-lg text-sm leading-relaxed text-neutral-400">
                    Upload PDFs to build your private library. Once document processing is available, you will be able to ask questions and inspect the evidence behind answers.
                  </p>
                  <button
                    onClick={() => {
                      setView("documents");
                      fileInput.current?.click();
                    }}
                    className="mt-8 flex items-center gap-3 rounded-full border border-white/30 bg-white/[0.06] px-5 py-3 text-sm text-neutral-200 transition hover:bg-white/10"
                  >
                    <Upload size={16} />
                    Upload your first PDF
                  </button>
                  <input
                    ref={fileInput}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={handleUpload}
                  />
                  {uploadError && (
                    <p className="mt-4 text-sm text-neutral-300">{uploadError}</p>
                  )}
                  {uploadMessage && (
                    <p className="mt-4 max-w-md text-sm text-neutral-300">{uploadMessage}</p>
                  )}
                </div>
              </>
            )}
          </section>

          <aside className="hidden border-l border-white/10 bg-white/[0.025] p-6 lg:block">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider">Sources</h2>
              <span className="text-xs text-neutral-500">No sources yet</span>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-neutral-500">
              Source passages and page references will appear here when document processing and retrieval are available.
            </p>
            <div className="mt-6 rounded-xl border border-white/15 bg-white/[0.04] p-4">
              <p className="text-sm font-medium">Evidence first</p>
              <p className="mt-2 text-xs leading-relaxed text-neutral-400">
                Answers should be checked against their original passages, especially when making important decisions.
              </p>
            </div>
            <div className="mt-4 rounded-xl border border-white/15 bg-white/[0.04] p-4">
              <div className="flex items-center gap-2 text-xs text-neutral-300">
                <Sparkles size={14} />
                Current library
              </div>
              <p className="mt-3 text-2xl font-semibold tabular-nums">{documents.length}</p>
              <p className="mt-1 text-xs text-neutral-500">Private PDF documents</p>
            </div>
          </aside>
        </div>
      </section>
    </main>
  );
}
