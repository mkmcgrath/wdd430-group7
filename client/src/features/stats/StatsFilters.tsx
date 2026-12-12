import { STATS_MODES, STATS_RANGES, type StatsMode, type StatsRange } from '@keyclashr/shared';
import { useId } from 'react';
import { MODE_LABELS, RANGE_LABELS } from './statsData';

export type StatsFiltersProps = {
  range: StatsRange;
  mode: StatsMode;
  onChange: (change: { range?: StatsRange; mode?: StatsMode }) => void;
};

type SelectProps<T extends string> = {
  label: string;
  value: T;
  options: readonly T[];
  labels: Readonly<Record<T, string>>;
  onChange: (value: T) => void;
};

const SELECT =
  'h-11 rounded-md border border-slate-400 bg-white px-3 text-base text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';

/** A labelled native `<select>` whose value is one of `options`. */
function FilterSelect<T extends string>({
  label,
  value,
  options,
  labels,
  onChange,
}: SelectProps<T>) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium text-slate-900">
        {label}
      </label>
      <select
        id={id}
        value={value}
        className={SELECT}
        onChange={(event) => {
          const next = options.find((option) => option === event.target.value);
          if (next) onChange(next);
        }}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {labels[option]}
          </option>
        ))}
      </select>
    </div>
  );
}

/** FR-STATS-5: range and mode. The page keeps them in the URL. */
export function StatsFilters({ range, mode, onChange }: StatsFiltersProps) {
  return (
    <form
      aria-label="Filters"
      className="flex flex-wrap gap-4"
      onSubmit={(event) => {
        event.preventDefault();
      }}
    >
      <FilterSelect
        label="Range"
        value={range}
        options={STATS_RANGES}
        labels={RANGE_LABELS}
        onChange={(next) => {
          onChange({ range: next });
        }}
      />
      <FilterSelect
        label="Mode"
        value={mode}
        options={STATS_MODES}
        labels={MODE_LABELS}
        onChange={(next) => {
          onChange({ mode: next });
        }}
      />
    </form>
  );
}
