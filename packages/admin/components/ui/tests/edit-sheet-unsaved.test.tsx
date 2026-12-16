import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { EditSheet } from '@/components/ui/view/edit-sheet.client';
import { EditSheetUnsaved } from '@/components/ui/view/edit-sheet-unsaved';
import { EditSheetSavesWith } from '@/components/ui/view/edit-sheet-saves-with';

vi.mock('@fromcode119/react', async () => {
  const React = await import('react');
  const MockIcon = () => <div data-testid="mock-icon" />;
  return {
    FrameworkIcons: new Proxy({}, { get: () => MockIcon }),
    PluginComponent: class extends React.Component<any> {},
    ContextHooks: { usePlugins: vi.fn(() => ({})) },
    Slot: ({ children }: any) => <div>{children}</div>,
  };
});

/**
 * An order's lines are changed by a correction the panel applies itself. The sheet's Save submitted the
 * form, which held none of it, reported success and closed — and the change the operator typed was gone.
 */
describe('a change the sheet does not save', () => {
  const sheet = (children: any, onSave = vi.fn()) => {
    render(<EditSheet isOpen title="Items" onClose={vi.fn()} onSave={onSave}>{children}</EditSheet>);
    return onSave;
  };

  it('holds Save and says what to do while it is on screen', () => {
    const onSave = sheet(<div {...EditSheetUnsaved.mark('Apply or discard the correction first')}>pending</div>);
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Apply or discard the correction first');
  });

  it('saves as before when nothing is pending', () => {
    const onSave = sheet(<div>fields</div>);
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});

/**
 * A field that keeps a record of its own cannot travel in the form. It had a second Save of its own and
 * held the sheet's Save until that was pressed. Now it saves with the sheet: first, and the sheet only
 * after it succeeded.
 */
describe('a change that saves with the sheet', () => {
  const sheet = (children: any, onSave = vi.fn()) => {
    render(<EditSheet isOpen title="Details" onClose={vi.fn()} onSave={onSave}>{children}</EditSheet>);
    return onSave;
  };
  /** A field's block that answers the sheet's Save with `save`. */
  const field = (save: () => Promise<unknown>) => (
    <div {...EditSheetSavesWith.mark()} ref={(node) => node?.addEventListener(EditSheetSavesWith.EVENT, (event) => EditSheetSavesWith.answer(event, save()))}>5</div>
  );

  it('writes the field first, then saves the sheet', async () => {
    const order: string[] = [];
    const onSave = sheet(field(async () => { order.push('field'); }), vi.fn(() => { order.push('sheet'); }));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['field', 'sheet']);
  });

  it('keeps the sheet open and says why when the field could not be saved', async () => {
    const onSave = sheet(field(async () => { throw new Error('Changed meanwhile'); }));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Changed meanwhile'));
    expect(onSave).not.toHaveBeenCalled();
  });

  it('refuses, rather than drops, a marked change nothing answers for', async () => {
    const onSave = sheet(<div {...EditSheetSavesWith.mark()}>5</div>);
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).not.toBe(''));
    expect(onSave).not.toHaveBeenCalled();
  });

  it('saves as before when no field has a change pending', async () => {
    const onSave = sheet(<div>5</div>);
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  });
});
