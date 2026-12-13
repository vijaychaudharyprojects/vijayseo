import type { ConfidenceLevel, DataOrigin } from '../../lib/types/seo';

const ORIGIN_META: Record<
  DataOrigin,
  { label: string; badgeClass: string }
> = {
  actual_provider: {
    label: 'Actual Provider Data',
    badgeClass: 'badge-success',
  },
  first_party_verified: {
    label: 'First-Party Verified',
    badgeClass: 'badge-info',
  },
  public_observable: {
    label: 'Public Signal',
    badgeClass: 'badge-accent',
  },
  estimated: {
    label: 'Estimated',
    badgeClass: 'badge-warning',
  },
  unavailable: {
    label: 'Unavailable',
    badgeClass: 'badge-neutral',
  },
};

const CONFIDENCE_META: Record<
  ConfidenceLevel,
  { label: string; dotClass: string }
> = {
  high: { label: 'High confidence', dotClass: 'bg-emerald-500' },
  medium: { label: 'Medium confidence', dotClass: 'bg-amber-500' },
  low: { label: 'Low confidence', dotClass: 'bg-orange-500' },
  insufficient: { label: 'Insufficient data', dotClass: 'bg-slate-500' },
};

export function ProvenanceBadge({
  origin,
  confidence,
  source,
}: {
  origin: DataOrigin;
  confidence?: ConfidenceLevel;
  source?: string;
}) {
  const originStyle = ORIGIN_META[origin];
  const confStyle = confidence ? CONFIDENCE_META[confidence] : null;

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 ${originStyle.badgeClass}`}
        title={source ? `Source: ${source}` : originStyle.label}
      >
        {originStyle.label}
      </span>
      {confStyle && (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-[var(--text-secondary)]">
          <span className={`h-2 w-2 rounded-full ${confStyle.dotClass}`} />
          {confStyle.label}
        </span>
      )}
    </div>
  );
}
