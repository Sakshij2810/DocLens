"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock3,
  Download,
  Eye,
  FileText,
  EyeOff,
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
  Trash2,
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
  extraction_quality: "good" | "partial" | null;
  searchable_page_count: number | null;
  low_quality_page_count: number | null;
  empty_page_count: number | null;
  likely_scanned_page_count: number | null;
  page_count: number | null;
};

type WorkspaceView = "conversations" | "documents";
type Citation = {
  documentId?: string;
  filename: string;
  pageStart: number;
  pageEnd: number;
  quote: string;
  similarity?: number;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  status?: string;
  citations?: Citation[];
  created_at?: string;
};

type Conversation = {
  id: string;
  title: string;
  updated_at: string;
  last_message?: string;
};

function LensMark({ small = false }: { small?: boolean }) {
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-white via-neutral-400 to-neutral-800 shadow-lg ${
        small ? "size-6" : "size-8"
      }`}
      aria-hidden="true"
    >
      <span
        className={`rounded-full bg-neutral-950 ${small ? "size-4" : "size-5"}`}
      />
      <span
        className={`absolute rounded-full bg-white ${small ? "size-1.5" : "size-2"}`}
      />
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
  const [deletingDocumentId, setDeletingDocumentId] = useState<string | null>(
    null,
  );
  const [uploadMessage, setUploadMessage] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [view, setView] = useState<WorkspaceView>("conversations");
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<
    string | null
  >(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [sourcePanelWidth, setSourcePanelWidth] = useState(520);
  const [sourcePanelOpen, setSourcePanelOpen] = useState(false);
  const [isResizingSources, setIsResizingSources] = useState(false);
  const [activeSourceKey, setActiveSourceKey] = useState("");

  useEffect(() => {
    if (view !== "conversations") setSourcePanelOpen(false);
  }, [view]);
  const sourceCardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!isResizingSources || !sourcePanelOpen || view !== "conversations")
      return;

    const handlePointerMove = (event: PointerEvent) => {
      const sidebarWidth = desktopSidebarOpen ? 245 : 0;
      const maxWidth = Math.min(900, window.innerWidth - sidebarWidth - 428);
      const nextWidth = window.innerWidth - event.clientX;
      setSourcePanelWidth(Math.max(360, Math.min(maxWidth, nextWidth)));
    };

    const stopResizing = () => setIsResizingSources(false);

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", stopResizing);
    window.addEventListener("pointercancel", stopResizing);

    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", stopResizing);
      window.removeEventListener("pointercancel", stopResizing);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isResizingSources, desktopSidebarOpen, sourcePanelOpen, view]);

  const loadDocuments = useCallback(async (silent = false) => {
    if (!silent) setDocumentsLoading(true);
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
      if (!silent) setDocumentsLoading(false);
    }
  }, []);

  const loadConversations = useCallback(async () => {
    const response = await fetch("/api/conversations", {
      credentials: "include",
      cache: "no-store",
    });
    if (!response.ok) throw new Error("Conversations could not be loaded.");
    const data = await response.json();
    setConversations(data.conversations ?? []);
  }, []);

  const openConversation = useCallback(async (id: string) => {
    setChatLoading(true);
    setChatError("");
    try {
      const response = await fetch(`/api/conversations/${id}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok)
        throw new Error("This conversation could not be opened.");
      const data = await response.json();
      setActiveConversationId(id);
      setMessages(data.messages ?? []);
      setView("conversations");
    } catch (failure) {
      setChatError(
        failure instanceof Error
          ? failure.message
          : "Unable to open conversation.",
      );
    } finally {
      setChatLoading(false);
    }
  }, []);

  function startNewConversation() {
    setActiveConversationId(null);
    setMessages([]);
    setQuestion("");
    setChatError("");
    setView("conversations");
    setMobileSidebarOpen(false);
  }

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
    if (!user) return;
    void loadConversations().catch(() =>
      setChatError("Unable to load conversation history."),
    );
  }, [user, loadConversations]);

  useEffect(() => {
    const hasActiveIngestion = documents.some((document) => {
      const status = document.version_status ?? document.status;
      return status === "queued" || status === "processing";
    });

    if (!hasActiveIngestion) return;

    const interval = window.setInterval(() => {
      void loadDocuments(true);
    }, 3000);

    return () => window.clearInterval(interval);
  }, [documents, loadDocuments]);

  useEffect(() => {
    if (window.matchMedia("(max-width: 1023px)").matches) {
      setMobileSidebarOpen(false);
    }
  }, []);

  async function handleSendQuestion(event?: React.FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const text = question.trim();
    if (!text || sending) return;

    setSending(true);
    setChatError("");
    setQuestion("");

    const temporaryId = `user-${Date.now()}`;
    setMessages((current) => [
      ...current,
      { id: temporaryId, role: "user", content: text },
    ]);

    try {
      const response = await fetch("/api/chat/ask", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: text,
          ...(activeConversationId
            ? { conversationId: activeConversationId }
            : {}),
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error ?? "Your question could not be answered.");

      setActiveConversationId(data.conversationId);
      setMessages((current) => [
        ...current.filter((message) => message.id !== temporaryId),
        { id: data.userMessageId, role: "user", content: text },
        data.message,
      ]);
      await loadConversations();
    } catch (failure) {
      setMessages((current) =>
        current.filter((message) => message.id !== temporaryId),
      );
      setQuestion(text);
      setChatError(
        failure instanceof Error
          ? failure.message
          : "Unable to send your question.",
      );
    } finally {
      setSending(false);
    }
  }

  async function handleDeleteDocument(document: DocumentRecord) {
    if (deletingDocumentId) return;

    const confirmed = window.confirm(
      `Permanently delete "${document.filename}" and all its indexed content? This cannot be undone.`,
    );

    if (!confirmed) return;

    setDeletingDocumentId(document.id);
    setDocumentsError("");

    try {
      const response = await fetch(`/api/documents/${document.id}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? "The document could not be deleted.");
      }

      setDocuments((current) =>
        current.filter((item) => item.id !== document.id),
      );

      setUploadMessage(`"${document.filename}" was deleted.`);
      setMessages((current) =>
        current.map((message) =>
          message.role === "assistant"
            ? {
                ...message,
                citations: (message.citations ?? []).filter(
                  (citation) => citation.filename !== document.filename,
                ),
              }
            : message,
        ),
      );
    } catch (failure) {
      setDocumentsError(
        failure instanceof Error
          ? failure.message
          : "The document could not be deleted.",
      );
    } finally {
      setDeletingDocumentId(null);
    }
  }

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

    if (
      file.type !== "application/pdf" ||
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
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
        `${data.document.filename} was uploaded successfully. It is being processed and will become searchable when indexing completes.`,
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

  const readyCount = documents.filter(
    (document) => document.status === "ready",
  ).length;

  const sourceEntries: Array<Citation & { sourceKey: string }> = [];
  for (const message of messages) {
    if (message.role !== "assistant" || !message.citations) continue;
    for (const citation of message.citations) {
      const sourceKey = `${citation.documentId ?? citation.filename}-${citation.pageStart}-${citation.pageEnd}`;
      if (!sourceEntries.some((source) => source.sourceKey === sourceKey)) {
        sourceEntries.push({ ...citation, sourceKey });
      }
    }
  }

  const scrollToSource = (citation: Citation) => {
    const sourceKey = `${citation.documentId ?? citation.filename}-${citation.pageStart}-${citation.pageEnd}`;
    setActiveSourceKey(sourceKey);
    setSourcePanelOpen(true);

    // Wait for the preview panel to mount before scrolling to its source card.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        sourceCardRefs.current[sourceKey]?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    });
  };

  return (
    <main
      className={`grid h-dvh min-h-0 overflow-hidden bg-[#080808] text-neutral-100 ${
        desktopSidebarOpen
          ? "lg:grid-cols-[14.75rem_minmax(0,1fr)]"
          : "lg:grid-cols-1"
      }`}
    >
      {mobileSidebarOpen && (
        <button
          type="button"
          aria-label="Close sidebar"
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
        />
      )}

      {/* sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col overflow-hidden border-r border-white/10 bg-[#0f0f0f] p-5 pb-24 transition-transform duration-300 lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-auto lg:translate-x-0 lg:border-r-0 ${`${mobileSidebarOpen ? "translate-x-0" : "-translate-x-full"} ${desktopSidebarOpen ? "lg:flex" : "lg:hidden"}`}`}
      >
        <div className="mb-8 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="flex items-center gap-3 text-base font-bold tracking-tight"
          >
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
          onClick={startNewConversation}
          className="flex h-9 items-center gap-2.5 rounded-full border border-white/30 bg-white/[0.04] px-4 text-left text-xs uppercase tracking-wider text-white transition hover:bg-white/10"
        >
          <Plus size={16} />
          <span className="inline">New question</span>
        </button>

        <p className="mb-2 mt-6 px-2 text-[10px] uppercase tracking-widest text-neutral-500">
          Workspace
        </p>
        <nav className="grid gap-1">
          <button
            onClick={() => setView("documents")}
            className={`flex items-center gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition ${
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
            className={`flex items-center gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition ${
              view === "conversations"
                ? "border border-white/30 bg-white/10 text-white"
                : "text-neutral-400 hover:bg-white/5 hover:text-white"
            }`}
          >
            <MessageSquare size={16} />
            <span className="inline">Conversations</span>
          </button>
        </nav>

        <div className="mt-6 flex min-h-0 flex-1 flex-col border-t border-white/10 pt-5">
          <div className="mb-3 flex shrink-0 items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
              Recent conversations
            </p>
            <span className="text-xs text-neutral-600">
              {conversations.length}
            </span>
          </div>
          {conversations.length === 0 ? (
            <p className="text-xs leading-5 text-neutral-500">
              Your questions will appear here.
            </p>
          ) : (
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
              {conversations.slice(0, 8).map((conversation) => (
                <button
                  key={conversation.id}
                  onClick={() => void openConversation(conversation.id)}
                  className={`w-full truncate rounded-lg px-2.5 py-1.5 text-left text-[11px] transition ${
                    activeConversationId === conversation.id
                      ? "bg-white/10 text-white"
                      : "text-neutral-400 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  {conversation.title}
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
              <p className="truncate text-[11px] font-medium">{user.email}</p>
              <p className="mt-1 text-[10px] text-neutral-500">
                Private workspace
              </p>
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

      <section className="flex h-full min-h-0 min-w-0 flex-col">
        {/* header */}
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
              aria-label={
                desktopSidebarOpen ? "Collapse sidebar" : "Expand sidebar"
              }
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
            {view === "conversations" && (
              <button
                type="button"
                onClick={() => setSourcePanelOpen((open) => !open)}
                aria-expanded={sourcePanelOpen}
                aria-label={
                  sourcePanelOpen
                    ? "Close document preview"
                    : "Open document preview"
                }
                title={
                  sourcePanelOpen
                    ? "Close document preview"
                    : "Open document preview"
                }
                className="flex items-center gap-2 rounded-full border border-white/20 px-3 py-2 transition hover:bg-white/10 hover:text-white"
              >
                {sourcePanelOpen ? <EyeOff size={15} /> : <Eye size={15} />}
                <span className="hidden sm:inline">
                  {sourcePanelOpen ? "Hide preview" : "Show preview"}
                </span>
              </button>
            )}
            <LockKeyhole size={14} />
            <span className="hidden sm:inline">Private workspace</span>
            <Settings2 size={16} className="ml-3" />
          </div>
        </header>

        {/* document / conversation view */}
        <div
          className="grid min-h-0 flex-1 overflow-hidden"
          style={{
            gridTemplateColumns:
              view === "conversations" && sourcePanelOpen
                ? `minmax(0, 1fr) 8px ${sourcePanelWidth}px`
                : "minmax(0, 1fr)",
          }}
        >
          <section className="flex min-h-0 min-w-0 flex-col overflow-hidden border-white/10 lg:border-r">
            {view === "documents" ? (
              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-8 sm:px-8 lg:px-10">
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
                    <p className="mt-2 text-2xl font-semibold tabular-nums">
                      {documents.length}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/15 bg-white/[0.04] p-4">
                    <p className="text-xs text-neutral-500">Ready to query</p>
                    <p className="mt-2 text-2xl font-semibold tabular-nums">
                      {readyCount}
                    </p>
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
                    <RefreshCw
                      size={13}
                      className={documentsLoading ? "animate-spin" : ""}
                    />
                    Refresh
                  </button>
                </div>

                {documentsError && (
                  <p className="mt-5 text-sm text-neutral-300">
                    {documentsError}
                  </p>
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
                    <h2 className="mt-5 text-lg font-medium">
                      Your library is empty
                    </h2>
                    <p className="mt-2 max-w-sm text-sm leading-relaxed text-neutral-400">
                      Upload a PDF to add it to your private library. You can
                      upload files up to 20 MB.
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
                            {document.extraction_quality === "partial" && (
                              <p className="mt-2 max-w-lg text-xs leading-relaxed text-neutral-400">
                                Partial extraction:{" "}
                                {document.searchable_page_count ?? 0} of{" "}
                                {document.page_count ?? 0} pages are searchable.
                                {(document.likely_scanned_page_count ?? 0) >
                                  0 &&
                                  ` ${document.likely_scanned_page_count} page(s) may be scanned images.`}
                                {(document.low_quality_page_count ?? 0) > 0 &&
                                  ` ${document.low_quality_page_count} page(s) have low-quality text.`}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.04] px-3 py-2 text-xs text-neutral-300">
                            {document.status === "ready" ? (
                              <CheckCircle2 size={13} />
                            ) : (
                              <Clock3 size={13} />
                            )}
                            {statusLabel(
                              document.version_status ?? document.status,
                            )}
                          </span>
                          <a
                            href={`/api/documents/${document.id}/file?inline=1`}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Preview ${document.filename}`}
                            title="Preview PDF"
                            className="grid size-8 place-items-center rounded-lg text-neutral-400 transition hover:bg-white/10 hover:text-white"
                          >
                            <Eye size={16} />
                          </a>
                          <a
                            href={`/api/documents/${document.id}/file`}
                            aria-label={`Download ${document.filename}`}
                            title="Download PDF"
                            className="grid size-8 place-items-center rounded-lg text-neutral-400 transition hover:bg-white/10 hover:text-white"
                          >
                            <Download size={16} />
                          </a>
                          <button
                            type="button"
                            onClick={() => void handleDeleteDocument(document)}
                            disabled={deletingDocumentId !== null}
                            aria-label={`Delete ${document.filename}`}
                            title={
                              deletingDocumentId === document.id
                                ? "Deleting"
                                : "Delete PDF"
                            }
                            className="grid size-8 place-items-center rounded-lg text-neutral-400 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}

                <p className="mt-6 border-t border-white/10 pt-4 text-xs leading-relaxed text-neutral-500">
                  Your files stay private. Documents become searchable only
                  after successful extraction and indexing.
                </p>
              </div>
            ) : (
              <>
                <div className="flex min-h-18 items-center justify-between gap-3 border-b border-white/10 bg-white/[0.03] px-5 sm:px-8">
                  <div>
                    <h1 className="text-sm font-semibold">
                      Your conversations
                    </h1>
                    <p className="mt-1 text-xs text-neutral-500">
                      {documents.length} documents · current library
                    </p>
                  </div>
                  <button
                    onClick={() => setSourcePanelOpen(true)}
                    className="rounded-full border border-white/25 bg-white/[0.05] px-3 py-2 text-xs text-neutral-200 transition hover:bg-white/10"
                  >
                    View sources
                  </button>
                </div>
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-8 sm:px-8">
                    {messages.length === 0 && (
                      <div className="flex min-h-full flex-col items-center justify-center text-center">
                        <LensMark />
                        <p className="mt-6 text-xs uppercase tracking-widest text-neutral-500">
                          Evidence-first workspace
                        </p>
                        <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
                          Ask your documents.
                        </h2>
                        <p className="mt-4 max-w-lg text-sm leading-relaxed text-neutral-400">
                          Ask a question about your uploaded PDFs. Answers use
                          your documents as evidence and show the source pages.
                          If the evidence is insufficient, DocLens will say so.
                        </p>
                        {documents.length === 0 && (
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
                        )}
                      </div>
                    )}

                    {messages.map((message) => (
                      <div
                        key={message.id}
                        className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-3xl rounded-2xl px-5 py-4 ${
                            message.role === "user"
                              ? "bg-white text-neutral-900"
                              : "border border-white/10 bg-white/[0.04] text-neutral-200"
                          }`}
                        >
                          <p className="whitespace-pre-wrap text-sm leading-7">
                            {message.content}
                          </p>
                          {message.status === "abstained" && (
                            <p className="mt-3 text-xs text-neutral-400">
                              Unable to verify this answer from the available
                              evidence.
                            </p>
                          )}
                          {message.role === "assistant" &&
                            message.citations &&
                            message.citations.length > 0 && (
                              <div className="mt-4 border-t border-white/10 pt-3">
                                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-neutral-500">
                                  Sources
                                </p>
                                <div className="space-y-3">
                                  {message.citations.map((citation, index) => (
                                    <div
                                      key={`${message.id}-${index}`}
                                      className="rounded-lg bg-black/20 p-3"
                                    >
                                      <button
                                        type="button"
                                        onClick={() => scrollToSource(citation)}
                                        className="text-left text-xs font-medium text-neutral-200 underline decoration-white/25 underline-offset-4 transition hover:text-white hover:decoration-white"
                                        title="Show this source in the document preview"
                                      >
                                        {citation.filename} ·{" "}
                                        {citation.pageStart === citation.pageEnd
                                          ? `Page ${citation.pageStart}`
                                          : `Pages ${citation.pageStart}–${citation.pageEnd}`}
                                      </button>
                                      <p className="mt-2 text-xs leading-5 text-neutral-400">
                                        “{citation.quote}”
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                        </div>
                      </div>
                    ))}

                    {chatLoading && (
                      <p className="text-sm text-neutral-500">
                        Loading conversation…
                      </p>
                    )}
                    {sending && (
                      <div className="text-sm text-neutral-500">
                        Searching your documents…
                      </div>
                    )}
                    {chatError && (
                      <p className="rounded-lg border border-white/15 bg-white/[0.04] px-4 py-3 text-sm text-neutral-300">
                        {chatError}
                      </p>
                    )}
                  </div>

                  <form
                    onSubmit={handleSendQuestion}
                    className="shrink-0 border-t border-white/10 bg-[#080808] px-5 py-4 sm:px-8"
                  >
                    <div className="mx-auto flex max-w-4xl items-end gap-3 rounded-2xl border border-white/15 bg-white/[0.04] p-3">
                      <textarea
                        value={question}
                        onChange={(event) => setQuestion(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && !event.shiftKey) {
                            event.preventDefault();
                            void handleSendQuestion();
                          }
                        }}
                        rows={2}
                        maxLength={4000}
                        placeholder="Ask a question about your documents…"
                        disabled={sending}
                        className="max-h-40 min-h-12 flex-1 resize-y bg-transparent px-2 py-2 text-sm text-white outline-none placeholder:text-neutral-500 disabled:opacity-50"
                      />
                      <button
                        type="submit"
                        disabled={sending || question.trim().length < 3}
                        className="rounded-xl bg-white px-4 py-3 text-sm font-medium text-neutral-900 transition hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {sending ? "Sending…" : "Ask"}
                      </button>
                    </div>
                    <p className="mx-auto mt-2 max-w-4xl text-xs text-neutral-600">
                      Answers are grounded in retrieved passages. Always verify
                      important decisions against the cited source.
                    </p>
                  </form>
                  <input
                    ref={fileInput}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={handleUpload}
                  />
                  {uploadError && (
                    <p className="px-8 pb-3 text-sm text-neutral-300">
                      {uploadError}
                    </p>
                  )}
                  {uploadMessage && (
                    <p className="px-8 pb-3 text-sm text-neutral-300">
                      {uploadMessage}
                    </p>
                  )}
                </div>
              </>
            )}
          </section>

          {/* document preview */}
          {view === "conversations" && sourcePanelOpen && (
            <>
              <div
                role="separator"
                aria-label="Resize document preview"
                aria-orientation="vertical"
                onPointerDown={(event) => {
                  event.preventDefault();
                  setIsResizingSources(true);
                }}
                className="hidden cursor-col-resize touch-none items-center justify-center bg-white/[0.025] transition hover:bg-white/10 lg:flex"
                title="Drag to resize chat and document preview"
              >
                <span className="h-12 w-1 rounded-full bg-white/20" />
              </div>

              <aside className="hidden min-h-0 overflow-y-auto border-l border-white/10 bg-[#101010] p-4 lg:block">
                <div className="sticky top-0 z-10 -mx-4 -mt-4 mb-4 flex items-center justify-between border-b border-white/10 bg-[#101010] px-5 py-4">
                  <h2 className="text-xs font-semibold uppercase tracking-wider">
                    Document preview
                  </h2>
                  <span className="text-xs text-neutral-500">
                    {sourceEntries.length} cited
                  </span>
                </div>

                {sourceEntries.length === 0 ? (
                  <p className="mt-3 text-xs leading-relaxed text-neutral-500">
                    Citations from your answers will appear here.
                  </p>
                ) : (
                  <div className="space-y-5">
                    {sourceEntries.map((source) => (
                      <div
                        key={source.sourceKey}
                        ref={(element) => {
                          sourceCardRefs.current[source.sourceKey] = element;
                        }}
                        className={`scroll-mt-20 rounded-xl border p-3 transition ${
                          activeSourceKey === source.sourceKey
                            ? "border-white/60 bg-white/[0.08]"
                            : "border-white/10 bg-white/[0.035]"
                        }`}
                      >
                        <div className="mb-3">
                          <p className="break-words text-sm font-medium text-neutral-100">
                            {source.filename}
                          </p>
                          <p className="mt-1 text-xs text-neutral-500">
                            {source.pageStart === source.pageEnd
                              ? `Page ${source.pageStart}`
                              : `Pages ${source.pageStart}–${source.pageEnd}`}
                          </p>
                        </div>
                        {source.documentId ? (
                          <iframe
                            key={`${source.documentId}-${source.pageStart}`}
                            src={`/api/documents/${encodeURIComponent(source.documentId)}/file?inline=1#page=${source.pageStart}`}
                            title={`${source.filename}, page ${source.pageStart}`}
                            className="h-[calc(100dvh-190px)] min-h-[520px] w-full rounded-lg border border-white/15 bg-white"
                          />
                        ) : (
                          <p className="rounded-lg border border-white/10 p-4 text-xs text-neutral-400">
                            PDF preview unavailable for this older citation.
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </aside>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
