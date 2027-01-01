import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Select } from '@/components/ui/view/select.client';

/** A list without a search box leaves the focus on the field: the arrows have to get into it from there. */
vi.mock('@fromcode119/react', async () => {
  const React = await import('react');
  return {
    FrameworkIcons: new Proxy({}, { get: () => () => <i /> }),
    RootFramework: ({ children }: any) => <div>{children}</div>,
    PluginComponent: class extends React.Component<any> {},
    ContextHooks: { usePlugins: vi.fn(() => ({})) },
  };
});

describe('Select by keyboard', () => {
  it('goes from the field to the chosen row, and on from there', () => {
    render(<Select value="2" onChange={() => {}} options={['1', '2', '3'].map((value) => ({ label: `Option ${value}`, value }))} />);
    const field = screen.getByRole('button');
    field.focus();
    fireEvent.click(field);
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toBe('Option 2');
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toBe('Option 3');
  });

  it('gives the focus back to the field once a row is chosen', () => {
    render(<Select value="1" onChange={() => {}} options={['1', '2'].map((value) => ({ label: `Option ${value}`, value }))} />);
    const field = screen.getByRole('button');
    fireEvent.click(field);
    fireEvent.click(screen.getByText('Option 2'));
    expect(document.activeElement).toBe(field);
  });
});
