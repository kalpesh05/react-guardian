import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { GuardianProvider } from '../GuardianProvider';
import { SmartBoundary } from '../SmartBoundary';
import { GuardianDevOverlay } from '../dev';

const Thrower: React.FC = () => {
  throw new Error('Overlay test crash');
};

describe('GuardianDevOverlay', () => {
  const originalConsoleError = console.error;

  beforeEach(() => {
    console.error = jest.fn();
  });

  afterEach(() => {
    console.error = originalConsoleError;
  });

  it('shows 0 issues initially and opens drawer with caught errors', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(
      <GuardianProvider>
        <SmartBoundary name="CardWidget">
          <Thrower />
        </SmartBoundary>
        <GuardianDevOverlay />
      </GuardianProvider>
    );

    const pill = screen.getByRole('button', { name: 'Guardian: 1 issue' });
    fireEvent.click(pill);

    const dialog = screen.getByRole('dialog', { name: 'Guardian Inspector' });
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('Overlay test crash')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Copy for AI' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(writeText.mock.calls[0][0]).toContain('Overlay test crash');

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByRole('button', { name: 'Guardian: 0 issues' })).toBeInTheDocument();
  });

  it('renders nothing when enabled is false', () => {
    const { container } = render(
      <GuardianProvider>
        <GuardianDevOverlay enabled={false} />
      </GuardianProvider>
    );

    expect(container.firstChild).toBeNull();
  });
});
