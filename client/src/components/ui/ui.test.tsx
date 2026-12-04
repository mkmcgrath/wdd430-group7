import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Badge } from './Badge';
import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { LiveRegion } from './LiveRegion';
import { ProgressTrack, clampPercent } from './ProgressTrack';
import { Spinner } from './Spinner';
import { TextField } from './TextField';

describe('Button', () => {
  it('defaults to type="button" so it never submits a form by accident', () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole('button', { name: 'Save' }).getAttribute('type')).toBe('button');
  });

  it('keeps an explicit type and forwards clicks', () => {
    const onClick = vi.fn();
    render(
      <Button type="submit" variant="danger" onClick={onClick}>
        Delete
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Delete' });
    fireEvent.click(button);
    expect(button.getAttribute('type')).toBe('submit');
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe('TextField', () => {
  it('labels the input', () => {
    render(<TextField label="Nickname" />);
    expect(screen.getByLabelText('Nickname').tagName).toBe('INPUT');
  });

  it('links hint and error with aria-describedby and marks the input invalid', () => {
    render(<TextField label="Nickname" hint="2–20 characters" error="Nickname is required" />);

    const input = screen.getByLabelText('Nickname');
    expect(input.getAttribute('aria-invalid')).toBe('true');

    const describedBy = input.getAttribute('aria-describedby')?.split(' ') ?? [];
    const descriptions = describedBy.map((id) => document.getElementById(id)?.textContent);
    expect(descriptions).toEqual(['2–20 characters', 'Nickname is required']);
  });

  it('has no aria-invalid or aria-describedby without hint or error', () => {
    render(<TextField label="Nickname" />);
    const input = screen.getByLabelText('Nickname');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(input.hasAttribute('aria-describedby')).toBe(false);
  });

  it('keeps a caller-supplied aria-describedby', () => {
    render(
      <>
        <p id="rules">Letters and numbers only</p>
        <TextField label="Nickname" aria-describedby="rules" error="Too short" />
      </>,
    );
    const ids = screen.getByLabelText('Nickname').getAttribute('aria-describedby')?.split(' ');
    expect(ids).toContain('rules');
    expect(ids).toHaveLength(2);
  });
});

describe('ProgressTrack', () => {
  it('exposes progressbar ARIA (NFR-A11Y-7)', () => {
    render(
      <ProgressTrack
        label="Opponent"
        value={45.4}
        valueText="Opponent: 45 percent, 62 words per minute"
        tone="opponent"
      />,
    );

    const bar = screen.getByRole('progressbar', { name: 'Opponent' });
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
    expect(bar.getAttribute('aria-valuenow')).toBe('45');
    expect(bar.getAttribute('aria-valuetext')).toBe('Opponent: 45 percent, 62 words per minute');
  });

  it('clamps out-of-range values', () => {
    expect(clampPercent(-5)).toBe(0);
    expect(clampPercent(140)).toBe(100);
    expect(clampPercent(Number.NaN)).toBe(0);
    expect(clampPercent(99.6)).toBe(100);
  });
});

describe('ErrorState', () => {
  it('is an alert with a working Retry button', () => {
    const onRetry = vi.fn();
    render(<ErrorState message="Could not load your stats." onRetry={onRetry} />);

    expect(screen.getByRole('alert').textContent).toContain('Could not load your stats.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

describe('EmptyState', () => {
  it('renders the title at the requested heading level and the action', () => {
    render(<EmptyState title="No races yet" headingLevel="h3" action={<a href="/">Race</a>} />);
    expect(screen.getByRole('heading', { level: 3, name: 'No races yet' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Race' })).toBeTruthy();
  });
});

describe('Spinner, Badge and LiveRegion', () => {
  it('Spinner announces its label as a status', () => {
    render(<Spinner label="Loading stats" />);
    expect(screen.getByRole('status').textContent).toBe('Loading stats');
  });

  it('Badge renders its text', () => {
    render(<Badge tone="success">Winner</Badge>);
    expect(screen.getByText('Winner')).toBeTruthy();
  });

  it('LiveRegion sets the politeness level', () => {
    const { container } = render(<LiveRegion politeness="assertive">Go!</LiveRegion>);
    const region = container.querySelector('[aria-live]');
    expect(region?.getAttribute('aria-live')).toBe('assertive');
    expect(region?.textContent).toBe('Go!');
  });
});
