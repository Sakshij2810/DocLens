"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Menu, X } from "lucide-react";

const capabilities = [
  {
    number: "01",
    title: "Build what’s missing",
    description:
      "Bring a focused workspace to the PDFs that hold your policies, plans and operating knowledge. One place to ask, compare and find the detail you need.",
    tags: ["Private library", "PDF workspace", "Simple uploads"],
  },
  {
    number: "02",
    title: "Make operations smarter",
    description:
      "Ask in plain language and move from a question to the relevant passage, while keeping people in control of the decisions that follow.",
    tags: ["Natural questions", "Contextual retrieval", "Human review"],
  },
  {
    number: "03",
    title: "Turn information into intelligence",
    description:
      "Search across long documents and surface the exact page and excerpt behind an answer. Evidence stays close to the result.",
    tags: ["RAG search", "Page references", "Source excerpts"],
  },
  {
    number: "04",
    title: "Connect what’s fragmented",
    description:
      "Bring handbooks, contracts and reports together in one private library, so useful context can be found across files.",
    tags: ["Multi-document", "One conversation", "Current sources"],
  },
  {
    number: "05",
    title: "Evolve what already works",
    description:
      "Replace a file with a newer version when it changes. The refreshed source becomes searchable after indexing is complete.",
    tags: ["Version-aware", "Replace safely", "Delete fully"],
  },
];

const trustPoints = [
  [
    "Context-aware answers",
    "Responses draw on retrieved passages from your current documents.",
  ],
  [
    "Accuracy engineered in",
    "Sources remain visible, and answers can say when the evidence is not enough.",
  ],
  [
    "Private by default",
    "Your documents stay scoped to your account and are never shared with other workspaces.",
  ],
  [
    "Built for change",
    "New versions become active when ready; deleted content is removed from the workspace.",
  ],
];

export default function HomePage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);

  useEffect(() => {
    let active = true;

    fetch("/api/auth/me", {
      credentials: "include",
      cache: "no-store",
    })
      .then((response) => {
        if (active) setAuthenticated(response.ok);
      })
      .catch(() => {
        if (active) setAuthenticated(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="min-h-screen w-full overflow-x-hidden bg-white text-[#17171c]">
      <div className="w-full overflow-hidden bg-white">
        <header className="sticky top-0 z-50 flex h-16 items-center justify-between bg-[#05040b] px-5 text-white sm:h-19 sm:px-[4.5%]">
          <Link
            href="/"
            className="text-2xl font-bold tracking-[-0.075em] sm:text-[29px]"
          >
            DocLens<span className="text-[#a46bff]">·</span>
          </Link>
          <button
            type="button"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
            className="group grid size-11 place-items-center rounded-full border border-white/40 text-white transition-colors duration-300 hover:bg-white hover:text-black"
          >
            {menuOpen ? <X size={19} strokeWidth={1.5} /> : <Menu size={19} strokeWidth={1.5} />}
          </button>
        </header>

        <div
          aria-hidden={!menuOpen}
          className={`fixed inset-0 z-[100] flex bg-black transition-opacity duration-500 ${
            menuOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
          }`}
        >
          <div
            className={`relative hidden w-1/2 overflow-hidden bg-[#080511] transition-transform duration-700 ease-[cubic-bezier(0.77,0,0.175,1)] md:flex ${
              menuOpen ? "translate-x-0" : "-translate-x-full"
            }`}
          >
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_65%_45%_at_65%_35%,#5100ff_0%,#26005f_42%,transparent_75%),radial-gradient(ellipse_55%_45%_at_25%_75%,#b20c9b_0%,#4b087c_35%,transparent_75%),radial-gradient(ellipse_45%_35%_at_80%_85%,#ff642d_0%,transparent_75%)] blur-2xl" />
            <div className="absolute inset-0 bg-gradient-to-br from-black/20 via-transparent to-black/40" />
            <div className="relative flex w-full flex-col justify-between p-10 lg:p-16">
              <Link
                href="/"
                onClick={() => setMenuOpen(false)}
                tabIndex={menuOpen ? 0 : -1}
                className="w-fit text-3xl font-bold tracking-[-0.075em] text-white"
              >
                DocLens<span className="text-[#a46bff]">·</span>
              </Link>
              <div className="max-w-xl pb-8 text-right">
                <p className="text-[clamp(32px,4.2vw,64px)] font-bold uppercase leading-[0.95] tracking-[-0.07em] text-white">
                  Your documents.
                  <br />
                  Clear answers.
                </p>
                <p className="mt-6 font-[family-name:var(--font-dm-mono)] text-[10px] uppercase tracking-[0.18em] text-white/65">
                  Ask clearly · Trace every answer
                </p>
              </div>
              <span className="font-[family-name:var(--font-dm-mono)] text-[10px] uppercase tracking-[0.16em] text-white/50">
                A private space for the information that matters
              </span>
            </div>
          </div>

          <div
            className={`relative flex min-h-full w-full flex-col bg-[#151515] px-7 pb-10 pt-28 text-white transition-transform duration-700 ease-[cubic-bezier(0.77,0,0.175,1)] md:w-1/2 md:px-16 md:pt-32 ${
              menuOpen ? "translate-x-0" : "translate-x-full"
            }`}
          >
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMenuOpen(false)}
              className="absolute right-7 top-7 grid size-11 place-items-center rounded-full border border-white/40 transition-colors duration-300 hover:bg-white hover:text-black md:right-10 md:top-8"
            >
              <X size={20} strokeWidth={1.4} />
            </button>

            <nav aria-label="Main navigation" className="flex flex-col items-start gap-6 md:gap-7">
              {[
                { label: "HOME", href: "/" },
                { label: "WORKSPACE", href: "/chat" },
                { label: "HOW IT WORKS", href: "/#capabilities" },
                { label: "PRIVACY & SECURITY", href: "/#trust" },
                { label: authenticated ? "OPEN WORKSPACE" : "SIGN IN", href: authenticated ? "/chat" : "/login" },
              ].map((item, index) => (
                <Link
                  key={item.label}
                  href={item.href}
                  tabIndex={menuOpen ? 0 : -1}
                  onClick={() => setMenuOpen(false)}
                  style={{ transitionDelay: menuOpen ? `${180 + index * 65}ms` : "0ms" }}
                  className={`text-[clamp(20px,2.3vw,30px)] font-semibold uppercase tracking-[-0.035em] transition-all duration-500 hover:translate-x-2 hover:text-[#ff765c] ${
                    menuOpen ? "translate-x-0 opacity-100" : "translate-x-8 opacity-0"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </nav>

            <div className="mt-auto border-t border-white/20 pt-7">
              <Link
                href={authenticated ? "/chat" : "/register"}
                tabIndex={menuOpen ? 0 : -1}
                onClick={() => setMenuOpen(false)}
                className="inline-flex items-center gap-3 rounded-full bg-white px-6 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-black transition hover:bg-[#d9c8ff]"
              >
                {authenticated ? "Open your workspace" : "Create your workspace"} <ArrowRight size={15} />
              </Link>
              <p className="mt-5 font-[family-name:var(--font-dm-mono)] text-[9px] uppercase tracking-[0.15em] text-white/45">
                DocLens · Answers from your documents
              </p>
            </div>
          </div>
        </div>

        <section className="relative isolate flex min-h-[620px] items-center overflow-hidden bg-[#05040b] px-6 py-14 text-white sm:min-h-[650px] sm:px-[5.6%] sm:py-20">
          <div className="absolute inset-0 -z-20 bg-[radial-gradient(ellipse_39%_26%_at_39%_41%,#3500ff_0%,#7000ff_30%,transparent_72%),radial-gradient(ellipse_31%_21%_at_66%_50%,#ff642d_0%,#d318b2_40%,transparent_76%),radial-gradient(ellipse_39%_27%_at_26%_78%,#4900ef_0%,#1600a1_43%,transparent_75%)] blur-2xl" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#04030a]/10 via-transparent to-[#03030a]/35" />

          <div className="grid w-full items-center gap-6 sm:grid-cols-[1.1fr_0.9fr] sm:gap-9">
            <h1 className="text-left text-5xl font-bold uppercase leading-[0.91] tracking-[-0.075em] sm:pr-9 sm:text-right sm:text-[clamp(48px,6.2vw,88px)]">
              Documents
              <br />
              into <span className="whitespace-normal sm:whitespace-nowrap">answers.</span>
            </h1>

            <div className="flex min-h-0 flex-col justify-between border-l-[3px] border-white pl-[18px] pt-1 sm:min-h-36 sm:border-l-[5px] sm:pl-10 sm:pt-5">
              <p className="max-w-xl text-sm leading-[1.72] text-[#f2edf8] sm:text-[clamp(15px,1.55vw,21px)]">
                Find what matters in the documents you rely on. Ask questions,
                inspect the evidence and keep important decisions grounded in
                their original sources.
              </p>
              <div className="mt-6 flex flex-wrap gap-2 sm:mt-8 sm:gap-4">
                <Link
                  href={authenticated ? "/chat" : "/register"}
                  className="inline-flex h-11 items-center justify-center gap-3 rounded-full bg-[#fff9ee] px-4 text-[9px] font-semibold uppercase tracking-[0.14em] text-[#18151a] transition hover:bg-[#d9c8ff] sm:h-12 sm:px-6 sm:text-[11px]"
                >
                  {authenticated ? "Open your workspace" : "Create your workspace"} <ArrowRight size={15} />
                </Link>
                <a
                  href="#capabilities"
                  className="inline-flex h-11 items-center justify-center rounded-full border border-white/45 px-4 text-[9px] font-semibold uppercase tracking-[0.14em] text-white transition hover:bg-white/10 sm:h-12 sm:px-6 sm:text-[11px]"
                >
                  How it works
                </a>
              </div>
            </div>
          </div>

          <p className="absolute bottom-5 left-6 font-[family-name:var(--font-dm-mono)] text-[10px] uppercase tracking-[0.14em] text-white/65 sm:bottom-7 sm:left-[5.7%]">
            Ask clearly · Trace every answer
          </p>
        </section>

        <section id="capabilities" className="bg-white px-6 py-12 sm:px-[7.1%] sm:py-16">
          <h2 className="mb-7 flex items-center gap-3 text-[30px] font-bold uppercase leading-none tracking-[-0.045em] text-[#1000ff] sm:mb-11 sm:text-[clamp(29px,4vw,48px)]">
            What we engineer
            <span className="mt-2 hidden h-1 w-32 shrink-0 bg-current sm:inline-block" />
            <span className="mt-2 h-[3px] w-11 shrink-0 bg-current sm:hidden" />
          </h2>

          <div className="border-y border-[#242428]">
            {capabilities.map((item) => (
              <article
                key={item.number}
                className="grid grid-cols-[37px_minmax(0,1fr)] items-start gap-x-3 gap-y-3 border-b border-[#242428] py-5 last:border-b-0 sm:grid-cols-[54px_minmax(0,1fr)_205px] sm:gap-x-[22px] sm:py-6"
              >
                <span className="text-[23px] font-semibold leading-none text-[#242429] sm:text-[28px]">
                  {item.number.slice(0, 1)}
                  <span className="text-[#1000ff]">{item.number.slice(1)}</span>
                </span>
                <div>
                  <h3 className="mb-2 text-base font-semibold uppercase tracking-[-0.035em] sm:mb-3 sm:text-[clamp(18px,2vw,25px)]">
                    {item.title}
                  </h3>
                  <p className="max-w-2xl text-[11px] leading-[1.65] text-[#36363b] sm:text-[13px]">
                    {item.description}
                  </p>
                </div>
                <ul className="col-start-2 flex flex-wrap gap-x-1 text-[9px] leading-[1.75] text-[#35353b] sm:col-start-3 sm:flex-col sm:gap-0 sm:pt-9 sm:text-[10px]">
                  {item.tags.map((tag) => (
                    <li key={tag} className="sm:block">
                      {tag}
                      <span className="sm:hidden"> · </span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>

          <Link
            href={authenticated ? "/chat" : "/register"}
            className="mt-8 block text-right text-[13px] font-semibold uppercase transition hover:text-[#1000ff] sm:text-lg"
          >
            {authenticated ? "Open your workspace" : "Explore the workspace"} <span className="ml-2 text-xl text-[#1000ff]">→</span>
          </Link>
        </section>

        <section className="overflow-hidden bg-[#3600dd] px-6 pt-11 text-white sm:px-[7.1%] sm:pt-14">
          <h2 className="mb-6 text-[30px] font-bold uppercase leading-none tracking-[-0.045em] sm:mb-9 sm:text-[clamp(29px,4vw,48px)]">
            Beyond the search
          </h2>
          <div className="-mx-6 grid sm:-mx-[7.1%] sm:grid-cols-2">
            <article className="relative min-h-64 overflow-hidden bg-gradient-to-br from-[#4218ee] to-[#721de3] px-6 py-9 sm:min-h-80 sm:px-[10%] sm:py-11">
              <h3 className="mb-4 text-[21px] font-semibold uppercase tracking-[-0.035em] sm:text-[25px]">
                Research the source
              </h3>
              <p className="mb-4 max-w-md text-[11px] leading-[1.75] text-white/95 sm:text-[13px]">
                Get an answer, then inspect the page and passage it came from.
                Keep the source one click away whenever the details matter.
              </p>
              <p className="font-[family-name:var(--font-dm-mono)] text-[9px] tracking-wide text-white/80 sm:text-[10px]">
                PAGE CITATIONS · EVIDENCE EXCERPTS · CONTEXT
              </p>
              <Link href={authenticated ? "/chat" : "/register"} className="mt-7 block text-sm font-semibold uppercase">
                Explore citations <span className="ml-1 text-xl">→</span>
              </Link>
              <div className="pointer-events-none absolute -bottom-20 -right-9 size-40 rounded-full border border-white/20 after:absolute after:inset-5 after:rounded-full after:border after:border-dashed after:border-white/25" />
            </article>

            <article className="relative min-h-64 overflow-hidden bg-gradient-to-br from-[#e03caa] to-[#ff6948] px-6 py-9 text-left sm:min-h-80 sm:px-[10%] sm:py-11 sm:text-right">
              <h3 className="mb-4 text-[21px] font-semibold uppercase tracking-[-0.035em] sm:text-[25px]">
                Keep your library current
              </h3>
              <p className="mb-4 max-w-md text-[11px] leading-[1.75] text-white/95 sm:ml-auto sm:text-[13px]">
                New versions, private access and clear processing states help
                your workspace stay useful as documents change.
              </p>
              <p className="font-[family-name:var(--font-dm-mono)] text-[9px] tracking-wide text-white/80 sm:text-[10px]">
                PRIVATE BY DESIGN · CURRENT VERSIONS · HUMAN CONTROL
              </p>
              <Link href={authenticated ? "/chat" : "/register"} className="mt-7 block text-sm font-semibold uppercase">
                How it works <span className="ml-1 text-xl">→</span>
              </Link>
              <div className="pointer-events-none absolute -bottom-20 -right-9 size-40 rounded-full border border-white/20 after:absolute after:inset-5 after:rounded-full after:border after:border-dashed after:border-white/25" />
            </article>
          </div>
        </section>

        <section id="trust" className="bg-[#3600dd] px-6 py-10 text-white sm:px-[7.1%] sm:py-14">
          <h2 className="mb-7 text-[30px] font-bold uppercase leading-none tracking-[-0.045em] sm:mb-9 sm:text-[clamp(29px,4vw,48px)]">
            Why people trust us
          </h2>
          <div className="max-w-4xl">
            {trustPoints.map(([title, description]) => (
              <article key={title} className="border-b border-white/55 py-4">
                <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide">
                  {title}
                </h3>
                <p className="text-[11px] leading-relaxed text-[#e2ddff]">
                  {description}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section className="grid gap-6 bg-white px-6 py-11 sm:grid-cols-2 sm:items-center sm:gap-12 sm:px-[7.1%] sm:py-16">
          <h2 className="max-w-xl text-[38px] font-bold uppercase leading-[1.12] tracking-[-0.04em] text-[#1000ff] sm:text-[clamp(34px,5vw,58px)]">
            Bring us a document.
            <br />
            Ask it anything.
          </h2>
          <div className="flex flex-col gap-3">
            <p className="text-xs text-[#66666c]">
              Your documents. Your decisions.
            </p>
            <Link
              href={authenticated ? "/chat" : "/register"}
              className="inline-flex h-12 items-center justify-center gap-3 rounded-full bg-[#1000ff] px-6 text-[11px] font-semibold uppercase tracking-[0.12em] text-white transition hover:bg-[#3600dd]"
            >
              {authenticated ? "Open your workspace" : "Create your private workspace"} <ArrowRight size={15} />
            </Link>
            <p className="text-xs text-[#66666c]">
              {authenticated ? "Already signed in? " : "Already have an account? "}<Link href={authenticated ? "/chat" : "/login"} className="font-semibold text-[#1000ff] underline">{authenticated ? "Open your workspace" : "Sign in"}</Link>
            </p>
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[#ddd] bg-white px-6 py-5 text-[10px] text-[#65656b] sm:px-[5.4%]">
          <Link href="/" className="text-[22px] font-bold tracking-[-0.06em] text-[#1000ff]">
            DocLens<span className="font-normal">·</span>
          </Link>
          <span>Answers from your documents&nbsp; · &nbsp;Privacy&nbsp; · &nbsp;Evidence</span>
        </footer>
      </div>
    </main>
  );
}
