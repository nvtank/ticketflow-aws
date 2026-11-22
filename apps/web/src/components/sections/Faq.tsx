'use client';

import { useRef, useState } from 'react';
import { Scissors } from 'lucide-react';
import { STAGE_FAQS } from '@/data/stage-catalog';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import { SplitReveal } from '@/components/ui/SplitReveal';
import { cn } from '@/lib/utils';

export function Faq() {
  const sectionRef = useRef<HTMLElement>(null);
  const [openId, setOpenId] = useState<string | null>(STAGE_FAQS[0]?.id ?? null);

  useSectionTheme(sectionRef, {
    code: 'SEC.08',
    label: 'GIẢI ĐÁP',
    navTheme: 'light',
  });

  return (
    <section
      ref={sectionRef}
      id="faq"
      className="ds-defer-section relative z-10 bg-paper-2 py-24 sm:py-28"
    >
      <div className="stage-container">
        <div className="stage-grid-12 items-start">
          <div className="col-span-12 lg:col-span-4 lg:sticky lg:top-28">
            <p className="eyebrow">SEC.08 · CÂU HỎI THƯỜNG GẶP</p>
            <SplitReveal
              as="h2"
              text="Xé Cuống Vé Để Xem Lời Giải Đáp"
              className="mt-3 font-display text-4xl font-semibold tracking-tight text-ink sm:text-5xl"
            />
            <p className="mt-4 text-sm leading-relaxed text-ink-soft">
              Mọi chi tiết từ quy trình khóa ghế theo thời gian thực, bảo mật QR động đến in vé kỷ
              niệm cho từng đêm nhạc.
            </p>
          </div>

          <div className="col-span-12 space-y-3 lg:col-span-8">
            {STAGE_FAQS.map((item) => {
              const isOpen = openId === item.id;
              return (
                <div
                  key={item.id}
                  className={cn(
                    'overflow-hidden rounded-[14px] border transition-colors',
                    isOpen ? 'border-ink bg-paper' : 'border-ink/15 bg-paper/75 hover:border-ink/40',
                  )}
                >
                  <h3>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`${item.id}-panel`}
                      id={`${item.id}-trigger`}
                      onClick={() => setOpenId(isOpen ? null : item.id)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-5 text-left sm:px-6"
                    >
                      <span className="flex items-baseline gap-4">
                        <span className="ds-mono shrink-0 text-accent">{item.code}</span>
                        <span className="font-display text-lg font-semibold text-ink sm:text-xl">
                          {item.question}
                        </span>
                      </span>
                      <span
                        className={cn(
                          'inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-ink/20 transition-transform duration-300',
                          isOpen ? 'rotate-45 bg-highlight text-ink border-ink' : 'bg-paper-2 text-ink',
                        )}
                      >
                        <Scissors className="size-4" />
                      </span>
                    </button>
                  </h3>

                  {/* Tear-down perforation panel */}
                  <div
                    id={`${item.id}-panel`}
                    role="region"
                    aria-labelledby={`${item.id}-trigger`}
                    className={cn(
                      'grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.7,0,0.2,1)]',
                      isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
                    )}
                  >
                    <div className="overflow-hidden">
                      <div className="ds-perf-rule-h mx-5 opacity-70" aria-hidden="true" />
                      <p className="px-5 pt-3 pb-6 text-sm leading-relaxed text-ink-soft sm:px-6 sm:pl-[4.5rem]">
                        {item.answer}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
