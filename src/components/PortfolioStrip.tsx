"use client";

import { useState } from "react";
import { Scissors } from "lucide-react";
import { SHOP_CONFIG } from "@/lib/config";
import { InstagramIcon } from "./InstagramIcon";

function PortfolioCard({
  src,
  label,
  tag,
  index,
  hasImage,
}: {
  src: string;
  label: string;
  tag: string;
  index: number;
  hasImage: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const showImage = hasImage && !failed;

  return (
    <div className="group relative aspect-[4/5] w-[240px] shrink-0 snap-start overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] sm:w-auto">
      {showImage ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={src}
          alt={label}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="flex h-full w-full flex-col justify-between bg-[radial-gradient(circle_at_30%_20%,var(--bg-elevated)_0%,var(--bg-card)_58%,var(--bg-canvas)_100%)] p-4">
          <div className="flex items-center justify-between">
            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 px-2.5 py-1 font-mono text-xs text-[var(--text-muted)]">
              0{index + 1}
            </span>
            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 px-2.5 py-1 text-xs text-[var(--text-primary)]">
              {tag}
            </span>
          </div>
          <div className="flex flex-col items-center gap-2 text-center opacity-70">
            <Scissors className="h-7 w-7 text-[var(--accent-primary)]" strokeWidth={1.3} />
            <span className="font-mono text-xs uppercase tracking-widest text-[var(--text-muted)]">
              work-{index + 1}.jpg
            </span>
          </div>
          <div className="space-y-0.5">
            <div className="text-base font-semibold text-[var(--text-primary)]">{label}</div>
            <div className="text-sm text-[var(--text-muted)]">BMT Lifeprint • Shillong</div>
          </div>
        </div>
      )}

      {showImage && (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-4 pt-12">
          <div className="text-xs font-medium uppercase tracking-wider text-white/80">
            {tag}
          </div>
          <div className="text-base font-semibold text-white">{label}</div>
        </div>
      )}
    </div>
  );
}

export function PortfolioStrip({ availableWorks = [] }: { availableWorks?: string[] }) {
  return (
    <section className="no-print mx-auto max-w-6xl px-4 pb-28 pt-10 sm:px-6 lg:pb-16">
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <p className="font-mono text-sm uppercase tracking-[0.2em] text-[var(--accent-primary)]">
            Recent Work
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Fresh Out the Chair
          </h2>
        </div>
        <a
          href={SHOP_CONFIG.instagramUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-base font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--accent-primary)]"
        >
          <InstagramIcon className="h-4 w-4 text-[var(--accent-primary)]" />
          <span>See more on IG</span>
        </a>
      </div>

      <div className="bmt-scroll flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-4">
        {SHOP_CONFIG.portfolio.map((item, idx) => (
          <PortfolioCard
            key={item.src}
            src={item.src}
            label={item.label}
            tag={item.tag}
            index={idx}
            hasImage={availableWorks.includes(item.src)}
          />
        ))}
      </div>
    </section>
  );
}
