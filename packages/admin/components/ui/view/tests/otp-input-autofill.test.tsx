import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { OtpInput } from '@/components/ui/view/otp-input.client';

describe('OtpInput', () => {
  it('takes a whole code a phone puts into the first box', () => {
    const onChange = vi.fn();
    render(<OtpInput label="Code" digitsOnly value="" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Code 1'), { target: { value: '987654' } });
    expect(onChange).toHaveBeenCalledWith('987654');
  });

  it('drops what is not a digit when only digits are taken', () => {
    const onChange = vi.fn();
    render(<OtpInput label="Code" digitsOnly value="" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Code 1'), { target: { value: 'a' } });
    expect(onChange).not.toHaveBeenCalled();
  });
});
