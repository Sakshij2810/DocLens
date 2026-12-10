import Link from "next/link";
import { ArrowRight, Menu, ShieldCheck } from "lucide-react";

const capabilities = [
  ["01", "Build what’s missing", "Bring policies, contracts and manuals into one focused workspace.", "Private library · PDF workspace · Simple uploads"],
  ["02", "Make operations smarter", "Ask in plain language while keeping people in control of the decisions.", "Natural questions · Fast retrieval · Human review"],
  ["03", "Turn information into intelligence", "Find the exact page and excerpt behind an answer.", "RAG search · Page references · Source excerpts"],
  ["04", "Connect what’s fragmented", "Search across handbooks, contracts and reports in one conversation.", "Multi-document · Current sources · One conversation"],
  ["05", "Evolve what already works", "Replace changed documents; use the new version after indexing completes.", "Version-aware · Replace safely · Delete fully"],
];

export default function HomePage() {
  return <main className="landing">
    <header className="site-header"><Link className="brand" href="/">DocLens<span className="brand-mark">◉</span></Link><nav><a href="#capabilities">What we do</a><a href="#trust">Why trust us</a><Link href="/chat">Open workspace <ArrowRight size={14} /></Link></nav><button aria-label="Open menu" className="menu-button"><Menu /></button></header>
    <section className="hero"><div className="hero-grid"><h1>Documents<br />into <span>answers.</span></h1><div className="hero-copy"><p>Built around careful retrieval, clear evidence and rigorous engineering, DocLens helps you find what matters in the documents you already rely on.</p><div className="hero-actions"><Link className="pill" href="/chat">Explore your documents <ArrowRight size={14} /></Link><a className="pill ghost" href="#capabilities">How it works</a></div></div></div><div className="hero-caption">Ask clearly · Trace every answer</div></section>
    <section className="capabilities" id="capabilities"><h2 className="section-heading">What we engineer</h2>{capabilities.map(([no,title,description,tags])=><article className="capability-row" key={no}><div className="capability-no">{no[0]}<span>{no[1]}</span></div><div><h3>{title}</h3><p>{description}</p></div><div className="capability-tags">{tags.split(" · ").map(tag=><span key={tag}>{tag}</span>)}</div></article>)}<Link className="text-link" href="/chat">Explore the workspace <ArrowRight size={19} /></Link></section>
    <section className="feature-band"><h2 className="section-heading light">Beyond the search</h2><div className="feature-grid"><article><span className="mono">EVIDENCE · CONTEXT · CONTROL</span><h3>Research the source</h3><p>Get an answer, then inspect the page and passage it came from. Keep the evidence close when details matter.</p><Link href="/chat">Explore citations <ArrowRight size={16} /></Link></article><article><span className="mono">PRIVATE · CURRENT · TRACEABLE</span><h3>Keep your library current</h3><p>Private access, safe version replacement and clear processing states keep your workspace useful as documents change.</p><Link href="/chat">How it works <ArrowRight size={16} /></Link></article></div></section>
    <section className="trust" id="trust"><h2 className="section-heading light">Why people trust us</h2><div className="trust-list"><div><b>Context-aware answers</b><p>Responses draw on passages from your current documents.</p></div><div><b>Accuracy engineered in</b><p>Sources stay visible; weak evidence gets a clear response.</p></div><div><b>Private by default</b><p>Your files and extracted content stay scoped to your account.</p></div><div><b>Built for change</b><p>New versions become active when ready; deleted content leaves the workspace.</p></div></div></section>
    <section className="signup"><div><ShieldCheck size={19}/><h2>Bring us a document.<br/>Ask it anything.</h2></div><Link className="signup-cta" href="/chat">Create your private workspace <ArrowRight size={16}/></Link></section>
    <footer className="site-footer"><Link className="brand" href="/">DocLens<span className="brand-mark">◉</span></Link><span>Answers from your documents · Privacy · About</span></footer>
  </main>;
}
