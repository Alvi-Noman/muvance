import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDraft, getDraft, noteTyped } from '../lib/draft';
import { BookingDetailsForm } from './BookingDetailsForm';

const onSubmit = vi.fn();
const onOfferChoice = vi.fn();

function open() {
  return render(
    <BookingDetailsForm
      onSubmit={onSubmit}
      isPending={false}
      error={null}
      onSlotTaken={() => {}}
      onFieldDone={noteTyped}
      onOfferChoice={onOfferChoice}
    />,
  );
}
function type(label: string, value: string) {
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}
function fillRest() {
  type('Name', 'Karim');
  type('Phone number', '01712345678');
  type('Business name', 'Karim Store');
  type('Website', 'karim.com');
}
const book = () => fireEvent.click(screen.getByRole('button', { name: 'Book a call' }));
const notice = /^We currently work only with/;

beforeEach(() => {
  clearDraft();
  onSubmit.mockClear();
  onOfferChoice.mockClear();
});

describe('booking form sales minimum', () => {
  it('lets a qualifying business through', () => {
    open();
    fillRest();
    type('Average monthly sales', '50 lac');
    expect(screen.queryByText(notice)).toBeNull();
    book();
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ monthlySales: '50 lac Taka' }));
  });

  it('offers Growth Starter instead of booking when sales are under 4 lac', () => {
    const { unmount } = open();
    fillRest();
    type('Average monthly sales', '2 lac');
    book();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('আপনার ফর্মটি সাবমিট হয়নি')).toBeTruthy();
    expect(screen.queryByLabelText('Name')).toBeNull();
    expect(getDraft().offer).toBe('shown');

    // Reloading keeps the offer on screen.
    unmount();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'সার্ভিসটি নিতে চাই' }));
    expect(onOfferChoice).toHaveBeenCalledWith('interested');
    expect(screen.getByText('ধন্যবাদ!')).toBeTruthy();
    expect(screen.getByText(/01712345678/)).toBeTruthy();
  });

  it('thanks someone whose budget is low, too', () => {
    open();
    fillRest();
    type('Average monthly sales', 'new business');
    book();
    fireEvent.click(screen.getByRole('button', { name: 'আমার বাজেট এই মুহূর্তে কম' }));
    expect(onOfferChoice).toHaveBeenCalledWith('budget_low');
    expect(getDraft().offer).toBe('budget_low');
  });

  it('shows the minimum with other mistakes, then turns away a raised answer', () => {
    const { unmount } = open();
    type('Average monthly sales', '2 lac');
    expect(screen.queryByText(notice)).toBeNull();
    book();
    expect(screen.getByText(notice)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Name')).toBeTruthy();

    fillRest();
    type('Average monthly sales', '5 lac');
    book();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/take your first answer/);
    const sales = getDraft().history.filter((h) => h.field === 'monthlySales');
    expect(sales.map((h) => h.value)).toEqual(['2 lac', '5 lac']);

    // Opening the form again doesn't reset it.
    unmount();
    open();
    expect(screen.getByRole('alert').textContent).toMatch(/take your first answer/);
  });

  it('lets someone fix their answer before pressing Book', () => {
    open();
    fillRest();
    type('Average monthly sales', '2 lac');
    type('Average monthly sales', '20 lac');
    book();
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it('asks for the full amount when the number is unclear, without holding it against them', () => {
    open();
    fillRest();
    type('Average monthly sales', '50');
    book();
    expect(screen.getByText(/write the full amount/)).toBeTruthy();
    type('Average monthly sales', '50 lac');
    book();
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it('keeps what was typed when the form is reopened', () => {
    const { unmount } = open();
    type('Name', 'Karim');
    unmount();
    open();
    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Karim');
  });
});
