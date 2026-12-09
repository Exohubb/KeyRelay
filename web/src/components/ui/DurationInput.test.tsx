/**
 * Tests that the duration input reports hours regardless of the unit shown.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { DurationInput } from './DurationInput';

function Harness({ initial }: { initial: number }) {
  const [hours, setHours] = useState(initial);
  return (
    <>
      <DurationInput value={hours} onChange={setHours} aria-describedby="x" />
      <output data-testid="hours">{hours}</output>
    </>
  );
}

describe('DurationInput', () => {
  it('opens whole-day values in days and reports hours', async () => {
    render(<Harness initial={72} />);
    expect(screen.getByRole('spinbutton')).toHaveValue(3);
    expect(screen.getByRole('combobox', { name: 'Duration unit' })).toHaveValue('days');
    await userEvent.clear(screen.getByRole('spinbutton'));
    await userEvent.type(screen.getByRole('spinbutton'), '2');
    expect(screen.getByTestId('hours')).toHaveTextContent('48');
  });

  it('converts the current amount when the unit changes', async () => {
    render(<Harness initial={5} />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Duration unit' }), 'days');
    expect(screen.getByTestId('hours')).toHaveTextContent('120');
  });
});
