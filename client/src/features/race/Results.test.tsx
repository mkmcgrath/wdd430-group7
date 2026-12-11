import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { Results, type ResultsProps } from './Results';
import { participant, resultsRoom, seat } from './testFixtures';

function renderResults(overrides: Partial<ResultsProps> = {}) {
  const props: ResultsProps = {
    room: resultsRoom(),
    seatId: 'A',
    online: true,
    onRematch: vi.fn(),
    onLeave: vi.fn(),
    ...overrides,
  };
  render(
    <MemoryRouter>
      <Results {...props} />
    </MemoryRouter>,
  );
  return props;
}

describe('Results (FR-RES-*)', () => {
  it('lists players by place with formatted numbers (FR-RES-1)', () => {
    renderResults({
      room: resultsRoom({
        results: {
          raceId: null,
          participants: [
            participant({ seatId: 'B', status: 'FORFEIT', wpm: 30.2, accuracy: 0.5 }),
            participant({ seatId: 'A' }),
          ],
        },
      }),
    });
    const rows = within(screen.getByRole('table', { name: 'Race results' })).getAllByRole('row');
    expect(rows[1]?.textContent).toBe('1kim (you)WinFinished6297.3%21.4 s');
    expect(rows[2]?.textContent).toBe('2leeLossForfeit3050.0%21.4 s');
  });

  it('charts WPM over time with one line per player, winner first (FR-RES-2)', () => {
    renderResults({
      room: resultsRoom({
        results: {
          raceId: null,
          participants: [
            participant({ seatId: 'B', wpmSamples: [{ t: 1, wpm: 30 }] }),
            participant({ seatId: 'A', wpmSamples: [{ t: 1, wpm: 62 }] }),
          ],
        },
      }),
    });
    const figure = screen.getByRole('figure', { name: 'WPM over time' });
    expect(
      within(figure).getByText(
        'kim (you) peaked at 62 WPM at 1 s and ended at 62 WPM. ' +
          'lee peaked at 30 WPM at 1 s and ended at 30 WPM.',
      ),
    ).toBeDefined();
    expect(within(figure).getByRole('button', { name: 'View as table' })).toBeDefined();
  });

  it('requests a rematch, then waits (FR-RES-3)', () => {
    const { onRematch } = renderResults();
    fireEvent.click(screen.getByRole('button', { name: 'Rematch' }));
    expect(onRematch).toHaveBeenCalledOnce();
  });

  it('shows my pending request', () => {
    renderResults({ room: resultsRoom({ rematchRequestedBy: ['A'] }) });
    expect(screen.getByRole('button', { name: 'Rematch' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('Waiting for your opponent…')).toBeTruthy();
  });

  it('says when the opponent wants a rematch', () => {
    renderResults({ room: resultsRoom({ rematchRequestedBy: ['B'] }) });
    expect(screen.getByText('Opponent wants a rematch')).toBeTruthy();
  });

  it('replaces rematch with an invite when the opponent left (FR-RES-4)', () => {
    renderResults({ room: resultsRoom({ seats: [seat({ seatId: 'A' })] }) });
    expect(screen.queryByRole('button', { name: 'Rematch' })).toBeNull();
    expect(
      screen.getByText('Opponent left — share the invite link to race someone new.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy invite link' })).toBeTruthy();
  });

  it('links to the saved race when there is one (FR-RES-5)', () => {
    const raceId = '33333333-3333-4333-8333-333333333333';
    renderResults({
      room: resultsRoom({ results: { raceId, participants: [participant({ seatId: 'A' })] } }),
    });
    expect(screen.getByRole('link', { name: 'View saved result' }).getAttribute('href')).toBe(
      `/races/${raceId}`,
    );
  });

  it('has no saved-result link for an unsaved race', () => {
    renderResults();
    expect(screen.queryByRole('link', { name: 'View saved result' })).toBeNull();
  });

  it('disables rematch while reconnecting', () => {
    renderResults({ online: false });
    expect(screen.getByRole('button', { name: 'Rematch' }).hasAttribute('disabled')).toBe(true);
  });
});
