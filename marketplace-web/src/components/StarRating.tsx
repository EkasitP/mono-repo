const STARS = [1, 2, 3, 4, 5];

interface Props {
  value: number | null;
  count?: number;
  onChange?: (value: number) => void;
}

export function StarRating({ value, count, onChange }: Props) {
  if (onChange) {
    const current = value ?? 0;
    return (
      <div role="radiogroup" aria-label="Your rating" className="inline-flex gap-0.5">
        {STARS.map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={current === s}
            aria-label={`${s} star${s > 1 ? 's' : ''}`}
            onClick={() => onChange(s)}
            className={`text-xl leading-none ${s <= current ? 'text-warn' : 'text-faint'}`}
          >
            ★
          </button>
        ))}
      </div>
    );
  }

  const rounded = value === null ? 0 : Math.round(value);
  return (
    <span className="inline-flex items-center" aria-label={value === null ? 'No ratings' : `${value.toFixed(1)} out of 5`}>
      <span aria-hidden="true">
        {STARS.map((s) => (
          <span key={s} className={s <= rounded ? 'text-warn' : 'text-faint'}>★</span>
        ))}
      </span>
      {count !== undefined && <span className="ml-1 text-[12.5px] text-muted">({count})</span>}
    </span>
  );
}
