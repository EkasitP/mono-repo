import { Link } from 'react-router-dom';
import { useRecommendations } from '../hooks/queries';

export function RecommendationStrip() {
  const { data: recs } = useRecommendations();

  if (!recs || recs.length === 0) return null;

  return (
    <section className="mb-6 flex flex-wrap items-center gap-5 rounded-card bg-gradient-to-br from-[#1e1b4b] to-[#312e81] px-6 py-5 text-white">
      <div>
        <h2 className="text-[15px] font-semibold tracking-tight">You may also like</h2>
        <p className="mt-0.5 text-[12.5px] text-indigo-200">Picked from your recent orders</p>
      </div>
      <div className="ml-auto flex flex-wrap gap-2.5">
        {recs.map((r) => (
          <Link
            key={r.productId}
            to={`/products/${r.productId}`}
            className="rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-sm transition hover:bg-white/20"
          >
            <span className="font-semibold">{r.name}</span>
            <span className="ml-1.5 text-[12px] text-indigo-200">{r.store.name}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
