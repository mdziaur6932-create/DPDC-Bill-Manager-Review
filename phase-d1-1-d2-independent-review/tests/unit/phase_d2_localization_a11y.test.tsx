import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { en } from '@/i18n/en';
import { bn } from '@/i18n/bn';
import { I18nProvider } from '@/i18n/I18nContext';
import { ThemeProvider } from '@/app/ThemeContext';
import { ToastProvider } from '@/components/ui';
import { RoleGuardedRoute } from '@/app/App';
import { SettingsPage } from '@/modules/settings/SettingsPage';

const mockUser = {
  userId: '00000000-0000-4000-8000-000000000001',
  authUserId: '00000000-0000-4000-8000-000000000001' as string | null,
  isAuthenticated: true,
  accountRole: 'owner' as 'owner' | 'tenant',
  accountMode: 'owner' as 'guest' | 'owner' | 'tenant',
  accountDbName: 'dpdc_pim_test',
  accountEpoch: 1,
  tenantMemberships: [],
};

vi.mock('@/app/UserContext', () => ({
  useCurrentUser: () => mockUser,
}));

vi.mock('@/services/supabaseClient', () => ({
  isSupabaseConfigured: () => true,
  getSupabaseClient: () => null,
}));

vi.mock('@/services/tenantInviteService', () => ({
  acceptTenantInvitationWithToken: vi.fn(),
  createTenantInvitation: vi.fn(),
  listOwnerInvitations: vi.fn().mockResolvedValue([]),
  listOwnerMemberships: vi.fn().mockResolvedValue([]),
  resendTenantInvitation: vi.fn(),
  revokeTenantInvitation: vi.fn(),
  updateMembershipStatus: vi.fn(),
}));

describe('Phase D2: Bilingual Localization (en/bn) & Accessibility', () => {
  beforeEach(() => {
    localStorage.clear();
    mockUser.accountMode = 'owner';
    mockUser.accountRole = 'owner';
    mockUser.isAuthenticated = true;
  });

  it('maintains complete en/bn key parity for settings & access-denied translations', () => {
    const enKeys = Object.keys(en.settings).sort();
    const bnKeys = Object.keys(bn.settings).sort();
    expect(bnKeys).toEqual(enKeys);
    for (const k of enKeys) {
      expect((en.settings as Record<string, string>)[k].trim().length).toBeGreaterThan(0);
      expect((bn.settings as Record<string, string>)[k].trim().length).toBeGreaterThan(0);
    }
  });

  it('RoleGuardedRoute renders accessible Access Denied alert in English and Bengali for Tenants', () => {
    mockUser.accountMode = 'tenant';
    mockUser.accountRole = 'tenant';

    localStorage.setItem('dpdc_lang', 'en');
    const uEn = render(
      <MemoryRouter initialEntries={['/recharges']}>
        <I18nProvider>
          <Routes>
            <Route
              path="/recharges"
              element={
                <RoleGuardedRoute>
                  <div>Owner Secret</div>
                </RoleGuardedRoute>
              }
            />
          </Routes>
        </I18nProvider>
      </MemoryRouter>
    );
    const alertEn = screen.getByRole('alert');
    expect(alertEn).toHaveAttribute('aria-live', 'assertive');
    expect(alertEn).toHaveTextContent(en.settings.accessDeniedTitle);
    expect(alertEn).toHaveTextContent(en.settings.accessDeniedMessage);
    expect(screen.queryByText('Owner Secret')).not.toBeInTheDocument();
    uEn.unmount();

    localStorage.setItem('dpdc_lang', 'bn');
    render(
      <MemoryRouter initialEntries={['/recharges']}>
        <I18nProvider>
          <Routes>
            <Route
              path="/recharges"
              element={
                <RoleGuardedRoute>
                  <div>Owner Secret</div>
                </RoleGuardedRoute>
              }
            />
          </Routes>
        </I18nProvider>
      </MemoryRouter>
    );
    const alertBn = screen.getByRole('alert');
    expect(alertBn).toHaveAttribute('aria-live', 'assertive');
    expect(alertBn).toHaveTextContent(bn.settings.accessDeniedTitle);
    expect(alertBn).toHaveTextContent(bn.settings.accessDeniedMessage);
  });

  it('SettingsPage renders Bengali translations and accessible labels/attributes for Auth & Invitation panels', () => {
    localStorage.setItem('dpdc_lang', 'bn');
    mockUser.accountMode = 'owner';
    mockUser.accountRole = 'owner';
    mockUser.isAuthenticated = true;

    render(
      <MemoryRouter>
        <ThemeProvider>
          <I18nProvider>
            <ToastProvider>
              <SettingsPage />
            </ToastProvider>
          </I18nProvider>
        </ThemeProvider>
      </MemoryRouter>
    );

    expect(screen.getByText(bn.settings.acceptInviteTitle)).toBeInTheDocument();
    expect(screen.getByText(bn.settings.ownerInvitesTitle)).toBeInTheDocument();
    expect(screen.getByText(bn.settings.signInWithGmail)).toBeInTheDocument();
    expect(screen.getByText(bn.settings.tenantIdLogin)).toBeInTheDocument();
    expect(screen.getByText(bn.settings.generateInvite)).toBeInTheDocument();

    const tokenInput = screen.getByLabelText(bn.settings.inviteTokenLabel);
    expect(tokenInput).toHaveAttribute('id', 'accept-invite-token');

    const newPwdInput = screen.getByLabelText(bn.settings.newPasswordLabel);
    expect(newPwdInput).toHaveAttribute('id', 'setup-new-password');
    expect(newPwdInput).toHaveAttribute('autocomplete', 'new-password');
  });
});
