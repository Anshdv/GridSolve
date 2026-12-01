"use client";

export default function StudyFile({
  count,
  error,
  onText,
  onClear,
}: {
  count: number;
  error: string | null;
  onText: (text: string) => void;
  onClear: () => void;
}) {
  return (
    <div className="space-y-2">
      <p className="text-[11px] leading-relaxed text-neutral-500">
        A CSV stays in this browser session. Columns: name, cost_per_kw or
        cost_usd, and optional in_service (YYYY-MM-DD) and note.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="cursor-pointer rounded border border-white/10 px-2.5 py-1 text-[11px] text-neutral-300 transition-colors hover:border-white/25 hover:text-white">
          Choose CSV
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              void file.text().then(onText);
              e.target.value = "";
            }}
          />
        </label>
        {count > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="rounded border border-white/10 px-2.5 py-1 text-[11px] text-neutral-500 transition-colors hover:border-white/25 hover:text-white"
          >
            Clear {count}
          </button>
        )}
      </div>
      {error && <p className="text-[11px] text-amber-200/90">{error}</p>}
    </div>
  );
}
