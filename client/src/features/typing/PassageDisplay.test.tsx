import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PassageDisplay } from './PassageDisplay';

function read(container: HTMLElement): { hidden: string | null; states: string } {
  const hidden = container.querySelector('.sr-only')?.textContent ?? null;
  const states = [...container.querySelectorAll<HTMLElement>('[data-state]')]
    .map((element) => {
      const name = element.getAttribute('data-state');
      const caret = element.getAttribute('data-caret') === 'true' ? '^' : '';
      const char = element.textContent === ' ' ? '␣' : element.textContent;
      return `${name}${caret}:${char}`;
    })
    .join(' ');
  return { hidden, states };
}

describe('PassageDisplay', () => {
  it('exposes the passage once as plain text and hides the styled characters (NFR-A11Y-5)', () => {
    const { container } = render(<PassageDisplay passage="ab cd" committed={0} input="a" />);

    expect(container.querySelectorAll('.sr-only')).toHaveLength(1);
    expect(read(container).hidden).toBe('ab cd');

    const visual = container.querySelector('[data-passage-visual]');
    expect(visual?.getAttribute('aria-hidden')).toBe('true');
    const glyphs = container.querySelectorAll('[data-state]');
    expect(glyphs.length).toBeGreaterThan(0);
    for (const glyph of glyphs) {
      expect(glyph.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('distinguishes correct, current and untyped characters without relying on colour (NFR-A11Y-4)', () => {
    const { container } = render(<PassageDisplay passage="ab cd" committed={0} input="a" />);

    expect(read(container).states).toBe('correct:a current^:b untyped:␣ untyped:c untyped:d');

    const correct = container.querySelector('[data-state="correct"]');
    const current = container.querySelector('[data-state="current"]');
    const untyped = container.querySelector('[data-state="untyped"]');

    expect(correct?.className).toContain('font-semibold');
    expect(correct?.className).not.toContain('underline');

    expect(current?.className).toContain('underline');
    expect(current?.className).toContain('decoration-solid');
    expect(current?.className).toContain('box-shadow');
    expect(current?.getAttribute('data-caret')).toBe('true');

    expect(untyped?.className).toContain('font-normal');
    expect(untyped?.className).not.toContain('underline');
  });

  it('shows mismatches in red and with a wavy underline, including text typed after the mistake', () => {
    const { container } = render(<PassageDisplay passage="hello" committed={0} input="hxllo" />);

    expect(read(container).states).toBe('correct:h error^:e error:l error:l error:o');

    const error = container.querySelector('[data-state="error"]');
    expect(error?.className).toContain('text-red-700');
    expect(error?.className).toContain('underline');
    expect(error?.className).toContain('decoration-wavy');
  });

  it('keeps extra characters out of the screen-reader copy', () => {
    const { container } = render(<PassageDisplay passage="ab" committed={0} input="abXY" />);

    expect(read(container).hidden).toBe('ab');
    expect(read(container).states).toBe('correct:a correct:b extra^:X extra:Y');
    expect(container.querySelector('[data-state="extra"]')?.className).toContain('underline');
  });

  it('paints a finished passage as correct, then a restart as untyped again', () => {
    const passage = 'ab cd';
    const { container, rerender } = render(
      <PassageDisplay passage={passage} committed={passage.length} input="" />,
    );
    expect(read(container).states).toBe('correct:a correct:b correct:␣ correct:c correct:d');

    rerender(<PassageDisplay passage={passage} committed={0} input="" />);
    expect(read(container).states).toBe('current^:a untyped:b untyped:␣ untyped:c untyped:d');
  });
});
