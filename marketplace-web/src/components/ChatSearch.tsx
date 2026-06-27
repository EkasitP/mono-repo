import { useRef, useState } from 'react';
import { useChatSearch } from '../hooks/queries';
import { ProductCard } from './ProductCard';
import { SkeletonCard } from './Skeleton';
import type { Product } from '../lib/types';

type Turn = { id: number; question: string; reply: string; products: Product[] };

const SUGGESTIONS = ['A gift under $20', 'Something for a coffee lover', 'Cheapest in-stock item'];

function SparkleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12 3l1.6 4.6L18 9.2l-4.4 1.6L12 15l-1.6-4.2L6 9.2l4.4-1.6L12 3z"
        fill="currentColor"
      />
      <path d="M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14z" fill="currentColor" opacity="0.6" />
    </svg>
  );
}

function Spinner({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={`animate-spin ${className ?? ''}`}>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" opacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function ChatSearch() {
  const [input, setInput] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [lastQuestion, setLastQuestion] = useState('');
  const nextId = useRef(1);
  const chat = useChatSearch();

  function submit(message: string) {
    const q = message.trim();
    if (!q || chat.isPending) return;
    setInput('');
    setLastQuestion(q);
    chat.mutate(q, {
      onSuccess: (data) =>
        setTurns((prev) => [
          ...prev,
          { id: nextId.current++, question: q, reply: data.reply, products: data.products },
        ]),
    });
  }

  function clearAll() {
    setTurns([]);
    setLastQuestion('');
    chat.reset();
  }

  const hasResults = turns.length > 0 || chat.isPending || chat.isError;

  return (
    <section aria-label="AI product search">
      {/* The search field is the centerpiece control, not a wrapped card. */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(input);
        }}
        className="mw-search-focus flex items-center gap-2 rounded-2xl border border-line-strong bg-surface px-2.5 py-2 shadow-card transition duration-200"
      >
        <SparkleIcon className="ml-1.5 h-5 w-5 shrink-0 text-accent" />
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          aria-label="Ask AI to find products"
          placeholder="Describe what you're looking for…"
          className="h-11 w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-muted"
        />
        <button
          type="submit"
          disabled={chat.isPending || input.trim() === ''}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-accent px-4 text-sm font-semibold text-white transition duration-150 hover:bg-accent-press focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40"
        >
          {chat.isPending ? <Spinner className="h-4 w-4" /> : <SparkleIcon className="h-4 w-4" />}
          <span>Ask</span>
        </button>
      </form>

      {turns.length === 0 && !chat.isPending && !chat.isError && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-muted">Try</span>
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => submit(s)}
              className="rounded-full border border-line bg-surface px-3.5 py-1.5 text-[13px] text-muted transition duration-150 hover:-translate-y-px hover:border-accent hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {hasResults && (
        <div className="mt-7">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-tight">AI results</h2>
            {turns.length > 0 && !chat.isPending && (
              <button
                type="button"
                onClick={clearAll}
                className="text-[13px] font-medium text-muted underline-offset-4 transition hover:text-ink hover:underline"
              >
                Clear
              </button>
            )}
          </div>

          <div aria-live="polite" aria-busy={chat.isPending} className="flex flex-col gap-9">
            {turns.map((t) => (
              <article key={t.id} className="mw-rise flex flex-col gap-3.5">
                <Reply question={t.question} text={t.reply} />
                {t.products.length > 0 ? (
                  <ProductGrid products={t.products} />
                ) : (
                  <p className="rounded-card border border-dashed border-line-strong bg-bg/40 px-4 py-6 text-center text-sm text-muted">
                    No matches in the catalog yet. Try fewer constraints, a different store, or rephrase.
                  </p>
                )}
              </article>
            ))}

            {chat.isPending && (
              <div className="flex flex-col gap-3.5">
                <div className="flex items-center gap-2.5 text-sm text-muted">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-accent-soft text-accent">
                    <Spinner className="h-4 w-4" />
                  </span>
                  <span>
                    Searching the catalog for <span className="text-ink">“{lastQuestion}”</span>…
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <SkeletonCard key={i} />
                  ))}
                </div>
              </div>
            )}

            {chat.isError && !chat.isPending && (
              <div className="mw-rise flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-line bg-surface px-4 py-3.5 text-sm shadow-card">
                <span className="text-danger">{(chat.error as Error).message}</span>
                {lastQuestion && (
                  <button
                    type="button"
                    onClick={() => submit(lastQuestion)}
                    className="font-semibold text-accent underline-offset-4 hover:underline"
                  >
                    Try again
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function Reply({ question, text }: { question: string; text: string }) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2 text-[13px] text-muted">
        <span>You asked</span>
        <span className="rounded-full bg-bg px-2.5 py-1 font-medium text-ink">{question}</span>
      </div>
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
          <SparkleIcon className="h-4 w-4" />
        </span>
        <p className="max-w-[68ch] text-[15px] leading-relaxed text-ink">{text}</p>
      </div>
    </div>
  );
}

function ProductGrid({ products }: { products: Product[] }) {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {products.map((p, i) => (
        <div key={p.id} className="mw-rise" style={{ animationDelay: `${Math.min(i, 6) * 45}ms` }}>
          <ProductCard product={p} />
        </div>
      ))}
    </div>
  );
}
