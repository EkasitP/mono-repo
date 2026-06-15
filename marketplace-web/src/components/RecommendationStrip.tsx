import { Link } from 'react-router-dom';
import { useRecommendations } from '../hooks/queries';

export function RecommendationStrip() {
  const { data: recs } = useRecommendations();

  if (!recs || recs.length === 0) return null;

  return (
    <section className="mb-6 rounded-lg border bg-white p-4 shadow-sm">
      <h2 className="mb-3 text-lg font-semibold">You may also like</h2>
      <div className="flex flex-wrap gap-3">
        {recs.map((r) => (
          <Link
            key={r.productId}
            to={`/products/${r.productId}`}
            className="rounded border px-3 py-2 text-sm hover:bg-gray-50"
          >
            <span className="font-medium">{r.name}</span>
            <span className="ml-2 text-gray-500">{r.store.name}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
