/**
 * Duration entry in hours or days. The value is always reported in hours so forms and the API
 * agree on one unit. Whole-day values open in the "days" unit.
 */
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { SelectInput, TextInput } from './Field';

interface DurationInputProps {
  value: number;
  onChange: (hours: number) => void;
  id?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}

type Unit = 'hours' | 'days';
const HOURS_PER_DAY = 24;

export function DurationInput({ value, onChange, id, ...aria }: DurationInputProps) {
  const [unit, setUnit] = useState<Unit>(
    value > 0 && value % HOURS_PER_DAY === 0 ? 'days' : 'hours',
  );
  const amount = unit === 'days' ? value / HOURS_PER_DAY : value;

  const update = (nextAmount: number, nextUnit: Unit) =>
    onChange(
      Number.isFinite(nextAmount)
        ? Math.round(nextAmount * (nextUnit === 'days' ? HOURS_PER_DAY : 1))
        : 0,
    );

  return (
    <div className="flex gap-2">
      <TextInput
        id={id}
        type="number"
        inputMode="numeric"
        min={1}
        step={1}
        className={cn('min-w-0 flex-1')}
        value={Number.isFinite(amount) && amount > 0 ? amount : ''}
        onChange={(event) => update(event.target.valueAsNumber, unit)}
        {...aria}
      />
      <SelectInput
        aria-label="Duration unit"
        className="w-[5.5rem] shrink-0"
        value={unit}
        onChange={(event) => {
          const nextUnit = event.target.value as Unit;
          setUnit(nextUnit);
          update(amount, nextUnit);
        }}
      >
        <option value="hours">hours</option>
        <option value="days">days</option>
      </SelectInput>
    </div>
  );
}
