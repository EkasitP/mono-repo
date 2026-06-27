import { useState } from 'react';
import { StarRating } from './StarRating';
import { useAuth } from '../auth/AuthContext';
import {
  useProductReviews, useCreateReview, useDeleteReview,
} from '../hooks/queries';

export function ProductReviews({ productId }: { productId: string }) {
  const { user } = useAuth();
  const { data, isLoading } = useProductReviews(productId);
  const create = useCreateReview(productId);
  const remove = useDeleteReview(productId);

  const [rating, setRating] = useState(5);
  const [body, setBody] = useState('');

  if (isLoading || !data) return <p className="mt-8 text-muted">Loading reviews…</p>;

  const isAdmin = user?.role === 'ADMIN';

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (body.trim().length === 0) return;
    create.mutate({ rating, body: body.trim() }, { onSuccess: () => setBody('') });
  }

  return (
    <section className="mt-10">
      <div className="flex items-center gap-3">
        <h2 className="text-xl font-bold tracking-tight">Reviews</h2>
        <StarRating value={data.average} count={data.count} />
      </div>

      {data.viewer?.canReview && (
        <form onSubmit={submit} className="mt-4 rounded-card border border-line bg-surface p-4">
          <span className="text-sm font-medium">Your rating</span>
          <div className="mt-1"><StarRating value={rating} onChange={setRating} /></div>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Share your experience…"
            maxLength={2000}
            className="mt-3 w-full rounded-control border border-line-strong px-3 py-2 text-sm"
            rows={3}
          />
          <button
            type="submit"
            disabled={create.isPending || body.trim().length === 0}
            className="mt-2 rounded-control bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            Submit review
          </button>
          {create.isError && <p className="mt-2 text-sm text-danger">{(create.error as Error).message}</p>}
        </form>
      )}

      <ul className="mt-6 flex flex-col gap-4">
        {data.reviews.length === 0 && <li className="text-muted">No reviews yet.</li>}
        {data.reviews.map((r) => {
          const mine = data.viewer?.myReviewId === r.id;
          return (
            <li key={r.id} className="rounded-card border border-line bg-surface p-4">
              <div className="flex items-center justify-between">
                <StarRating value={r.rating} />
                <span className="text-[13px] text-muted">{r.author}</span>
              </div>
              <p className="mt-2 text-sm text-ink/80">{r.body}</p>
              {(mine || isAdmin) && (
                <button
                  type="button"
                  onClick={() => remove.mutate(r.id)}
                  className="mt-2 text-[13px] text-danger hover:underline"
                >
                  Delete
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
