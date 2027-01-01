/** Questions and answers about ClaudeRabbit: short facts from the site and README, with the same text as FAQPage data. */
import type { Metadata } from "next";
import { Footer } from "@/components/v4/Footer";
import { Header } from "@/components/v4/Header";
import { safeJsonLd } from "@/lib/json-ld";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:2311";
const TITLE = "Questions and answers · ClaudeRabbit";
const DESCRIPTION = "How to check a GitHub repo or npm package before you run it, use ClaudeRabbit from an AI agent or the terminal, and what a score does and does not mean.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/faq" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/faq", type: "website", siteName: "ClaudeRabbit", images: [{ url: "/opengraph-image.png", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/opengraph-image.png"] },
};

const FAQ = [
  { q: "How do I check a GitHub repo or npm package before I run it?", a: "Paste its link or name. ClaudeRabbit installs and runs it in a disposable virtual machine, reads its code, and gives a score from 0 to 100 with the evidence." },
  { q: "Does a high score mean the code is safe?", a: "No scan can promise that. Every report also lists what was not verified." },
  { q: "Can my AI agent use ClaudeRabbit?", a: "Yes. Add https://clauderabbit.in/mcp as a remote MCP server. No sign-in is needed." },
  { q: "Can I use it in the terminal?", a: "Yes. Install it with npm install -g clauderabbit, then run clauderabbit scan with a repository or package name." },
  { q: "Is ClaudeRabbit free?", a: "Yes. It is free and open source, and it runs on advertising." },
  { q: "Do I need an account?", a: "No. Signing in only keeps your scan history." },
  { q: "Is ClaudeRabbit the same as CodeRabbit?", a: "No. ClaudeRabbit is made by MindNdata and is not related to CodeRabbit." },
];

export default function FaqPage() {
  const ld = { "@context": "https://schema.org", "@type": "FAQPage", "@id": `${SITE_URL}/faq#faq`, mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) };
  return (
    <div style={{ minHeight: "100vh", background: "#000" }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(ld) }} />
      <Header />
      <main style={{ maxWidth: 880, margin: "0 auto", padding: "clamp(56px,8vw,104px) clamp(20px,3vw,40px)" }}>
        <h1 style={{ margin: 0, fontSize: "clamp(36px,5vw,60px)", fontWeight: 500, letterSpacing: "-0.045em", lineHeight: 1.05 }}>Questions and answers</h1>
        <div style={{ marginTop: 40 }}>
          {FAQ.map((f) => (
            <section key={f.q} style={{ padding: "26px 0", borderTop: "1px solid rgba(255,255,255,0.08)" }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 500, letterSpacing: "-0.02em", lineHeight: 1.3 }}>{f.q}</h2>
              <p className="dim" style={{ margin: "10px 0 0", fontSize: 16, lineHeight: 1.6, maxWidth: 680, overflowWrap: "anywhere" }}>{f.a}</p>
            </section>
          ))}
        </div>
      </main>
      <Footer />
    </div>
  );
}
