import Link from "next/link";
import { Footer } from "@/components/layout/footer";
import { Navbar } from "@/components/layout/navbar";
import { buildHomeJsonLd } from "@/lib/seo";
import { PDF_TOOLS, PHOTO_TOOLS, type ToolConfig } from "@/lib/tools-config";

function ToolSectionGrid({
  tools,
  columnsClassName,
}: {
  tools: ToolConfig[];
  columnsClassName: string;
}) {
  return (
    <div className={columnsClassName}>
      {tools.map((tool) => {
        const Icon = tool.icon;
        return (
          <Link
            key={tool.slug}
            href={tool.href}
            className="group flex flex-col rounded-lg border border-border bg-background p-5 transition-colors duration-150 hover:border-primary focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <div className="mb-3.5 flex size-9 items-center justify-center rounded-md border border-border bg-muted text-foreground transition-colors duration-150 group-hover:border-primary/30 group-hover:bg-accent-blue group-hover:text-primary">
              <Icon className="size-4.5" strokeWidth={1.75} />
            </div>
            <h3 className="text-base font-medium text-foreground">
              {tool.title}
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              {tool.description}
            </p>
          </Link>
        );
      })}
    </div>
  );
}

export default function HomePage() {
  const jsonLd = buildHomeJsonLd();

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <Navbar />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-8 sm:px-6 sm:py-10">
        <section aria-labelledby="home-heading" className="mb-8">
          <h1
            id="home-heading"
            className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl"
          >
            Alat PDF & Foto cepat tanpa login.
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            Semua proses berjalan aman langsung di browser Anda tanpa unggahan ke
            server.
          </p>
        </section>

        <section
          id="alat-pdf"
          aria-labelledby="pdf-section-heading"
          className="scroll-mt-20"
        >
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h2
              id="pdf-section-heading"
              className="text-lg font-semibold tracking-tight text-foreground"
            >
              Alat PDF
            </h2>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {PDF_TOOLS.length} alat
            </span>
          </div>
          <ToolSectionGrid
            tools={PDF_TOOLS}
            columnsClassName="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5"
          />
        </section>

        <section
          id="alat-foto"
          aria-labelledby="foto-section-heading"
          className="mt-10 scroll-mt-20 border-t border-border pt-8"
        >
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2
                id="foto-section-heading"
                className="text-lg font-semibold tracking-tight text-foreground"
              >
                Alat Foto
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Kompres, ubah ukuran, potong presisi, konversi format, dan ubah
                HEIC di browser.
              </p>
            </div>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {PHOTO_TOOLS.length} alat
            </span>
          </div>
          <ToolSectionGrid
            tools={PHOTO_TOOLS}
            columnsClassName="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
          />
        </section>
      </main>

      <Footer />
    </div>
  );
}
