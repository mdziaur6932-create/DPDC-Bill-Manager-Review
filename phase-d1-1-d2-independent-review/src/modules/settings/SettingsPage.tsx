import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Settings, Cloud, LogOut, Languages, Sun, Moon, Percent, Coins, UserPlus, KeyRound, ShieldAlert } from 'lucide-react';
import { useCurrentUser } from '@/app/UserContext';
import { useI18n } from '@/i18n/I18nContext';
import { useTheme } from '@/app/ThemeContext';
import { Alert, Badge, Button, Card, FormField, Input, Select, useToast } from '@/components/ui';
import { db } from '@/database/db';
import { getOrCreateAppSettings, updateAppSettings } from '@/modules/billing/rechargeService';
import type {
  AppSettingsRecord,
  ChargePayerType,
  PropertyMembershipRecord,
  TenantInvitationRecord,
} from '@/types/database';
import { isSupabaseConfigured } from '@/services/supabaseClient';
import {
  completeTenantPasswordSetup,
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signInWithTenantUserId,
  signOutAccount,
  signUpWithEmail,
} from '@/services/authService';
import {
  acceptTenantInvitationWithToken,
  createTenantInvitation,
  listOwnerInvitations,
  listOwnerMemberships,
  resendTenantInvitation,
  revokeTenantInvitation,
  updateMembershipStatus,
} from '@/services/tenantInviteService';

export function SettingsPage() {
  const { userId, isAuthenticated, accountRole, accountMode } = useCurrentUser();
  const { lang, setLang, t } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();

  const configured = isSupabaseConfigured();
  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'tenant_id'>('signin');
  const [email, setEmail] = useState('');
  const [tenantLoginId, setTenantLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [authErr, setAuthErr] = useState<string | null>(null);
  const [inviteTokenInput, setInviteTokenInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');

  // Owner Tenant Invitation & Membership Management state
  const properties = useLiveQuery(
    () => db.properties.where('user_id').equals(userId).filter((p) => p.deleted_at === null).toArray(),
    [userId],
    []
  );
  const [invitePropertyId, setInvitePropertyId] = useState('');
  const [inviteGmail, setInviteGmail] = useState('');
  const [inviteLoginId, setInviteLoginId] = useState('');
  const [createdTokenOnce, setCreatedTokenOnce] = useState<string | null>(null);
  const [invitations, setInvitations] = useState<TenantInvitationRecord[]>([]);
  const [memberships, setMemberships] = useState<PropertyMembershipRecord[]>([]);

  const refreshOwnerTenantData = async () => {
    if (!configured || !isAuthenticated || accountRole !== 'owner') return;
    const [invs, mems] = await Promise.all([listOwnerInvitations(), listOwnerMemberships()]);
    setInvitations(invs);
    setMemberships(mems);
  };

  useEffect(() => {
    void refreshOwnerTenantData();
  }, [configured, isAuthenticated, accountRole, userId]);

  const appSettings = useLiveQuery(
    () => db.app_settings.where('user_id').equals(userId).first(),
    [userId]
  );

  const [rebateMode, setRebateMode] = useState<AppSettingsRecord['rebate_mode']>('energy_cost_pct');
  const [agentFeeEnabled, setAgentFeeEnabled] = useState(true);
  const [agentFeeStepTaka, setAgentFeeStepTaka] = useState('1000');
  const [agentFeePerStepTaka, setAgentFeePerStepTaka] = useState('10');
  const [agentFeeDefaultPayer, setAgentFeeDefaultPayer] = useState<ChargePayerType>('tenant_allocated');
  const [savingBilling, setSavingBilling] = useState(false);

  useEffect(() => {
    void getOrCreateAppSettings(db, userId);
  }, [userId]);

  useEffect(() => {
    if (!appSettings) return;
    setRebateMode(appSettings.rebate_mode);
    setAgentFeeEnabled(appSettings.agent_fee_enabled);
    setAgentFeeStepTaka(String((appSettings.agent_fee_step_unit_paisa || 100000) / 100));
    setAgentFeePerStepTaka(String((appSettings.agent_fee_per_step_paisa || 1000) / 100));
    setAgentFeeDefaultPayer(appSettings.agent_fee_default_payer);
  }, [appSettings]);

  const handleSaveBillingSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBilling(true);
    try {
      const stepUnitPaisa = Math.max(100, Math.round((Number(agentFeeStepTaka) || 1000) * 100));
      const perStepPaisa = Math.max(0, Math.round((Number(agentFeePerStepTaka) || 0) * 100));
      await updateAppSettings(db, userId, {
        rebate_mode: rebateMode,
        agent_fee_enabled: agentFeeEnabled,
        agent_fee_step_unit_paisa: stepUnitPaisa,
        agent_fee_per_step_paisa: perStepPaisa,
        agent_fee_default_payer: agentFeeDefaultPayer,
      });
      showToast(t.common.savedSuccess, 'success');
    } finally {
      setSavingBilling(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMsg(null);
    setAuthErr(null);
    if (authMode === 'signin') {
      const res = await signInWithEmail(email, password, userId);
      if (res.error) setAuthErr(res.error);
      else setAuthMsg(`Signed in as ${res.user?.email}`);
    } else if (authMode === 'tenant_id') {
      const res = await signInWithTenantUserId(tenantLoginId, password);
      if (res.error) setAuthErr(res.error);
      else setAuthMsg('Tenant signed in via User ID + Password.');
    } else {
      const res = await signUpWithEmail(email, password, fullName);
      if (res.error) setAuthErr(res.error);
      else setAuthMsg('Sign-up submitted. Check your email for confirmation.');
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight">
          <Settings className="h-5 w-5 text-sky-600" /> {t.settings.title}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t.settings.workspaceUuid}: <code className="font-mono">{userId}</code>
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-sm font-semibold">{t.settings.appearanceTitle}</h2>
          <div className="flex items-center justify-between">
            <span className="text-sm">{t.settings.interfaceLang}</span>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const next = lang === 'en' ? 'bn' : 'en';
                setLang(next);
                showToast(next === 'bn' ? 'ভাষা বাংলায় পরিবর্তন করা হয়েছে' : 'Language switched to English', 'info');
              }}
            >
              <Languages className="h-4 w-4" /> {lang === 'en' ? 'Switch to বাংলা' : 'Switch to English'}
            </Button>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm">{t.settings.colorTheme}</span>
            <Button size="sm" variant="secondary" onClick={toggleTheme}>
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              {theme === 'dark' ? t.common.light : t.common.dark}
            </Button>
          </div>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Cloud className="h-4 w-4 text-sky-600" /> {t.settings.cloudAuthTitle}
            </h2>
            <Badge variant={configured ? 'success' : 'warning'}>
              {configured ? t.settings.configured : t.settings.localOfflineMode}
            </Badge>
          </div>

          {!configured ? (
            <Alert variant="warning">
              Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in{' '}
              <code>.env</code> to enable cloud authentication and multi-device sync.
            </Alert>
          ) : (
            <form onSubmit={handleAuthSubmit} className="space-y-2.5">
              <div aria-live="polite" className="space-y-2">
                {authErr && <Alert variant="error">{authErr}</Alert>}
                {authMsg && <Alert variant="success">{authMsg}</Alert>}
              </div>
              {authMode === 'signup' && (
                <FormField label={t.settings.fullName} htmlFor="auth-full-name">
                  <Input
                    id="auth-full-name"
                    autoComplete="name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={t.settings.fullName}
                  />
                </FormField>
              )}
              {authMode === 'tenant_id' ? (
                <FormField label={t.settings.tenantUserId} htmlFor="auth-tenant-id">
                  <Input
                    id="auth-tenant-id"
                    autoComplete="username"
                    required
                    value={tenantLoginId}
                    onChange={(e) => setTenantLoginId(e.target.value)}
                    placeholder={t.settings.tenantUserIdPlaceholder}
                  />
                </FormField>
              ) : (
                <FormField label={t.settings.email} htmlFor="auth-email">
                  <Input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t.settings.email}
                  />
                </FormField>
              )}
              <FormField label={t.settings.password} htmlFor="auth-password">
                <Input
                  id="auth-password"
                  type="password"
                  autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.settings.password}
                />
              </FormField>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" type="submit">
                  {authMode === 'signup' ? t.settings.signUp : t.settings.signIn}
                </Button>
                <Button
                  size="sm"
                  type="button"
                  variant="secondary"
                  onClick={async () => {
                    const res = await signInWithGoogle(window.location.href);
                    if (res.error) setAuthErr(res.error);
                  }}
                >
                  {t.settings.signInWithGmail}
                </Button>
                <Button
                  size="sm"
                  type="button"
                  variant="ghost"
                  onClick={() =>
                    setAuthMode(authMode === 'tenant_id' ? 'signin' : 'tenant_id')
                  }
                >
                  {authMode === 'tenant_id' ? t.settings.emailLogin : t.settings.tenantIdLogin}
                </Button>
                <Button
                  size="sm"
                  type="button"
                  variant="ghost"
                  onClick={() => setAuthMode(authMode === 'signin' ? 'signup' : 'signin')}
                >
                  {authMode === 'signin' ? t.settings.needAccount : t.settings.haveAccount}
                </Button>
                <Button
                  size="sm"
                  type="button"
                  variant="ghost"
                  onClick={async () => {
                    const res = await sendPasswordReset(email);
                    if (res.error) setAuthErr(res.error);
                    else setAuthMsg(t.settings.resetEmailSent);
                  }}
                >
                  {t.settings.resetPassword}
                </Button>
                <Button
                  size="sm"
                  type="button"
                  variant="secondary"
                  onClick={() => signOutAccount(userId)}
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" /> {t.settings.signOut}
                </Button>
              </div>
            </form>
          )}
        </Card>
      </div>

      {configured && isAuthenticated && (
        <Card className="space-y-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-violet-600" aria-hidden="true" />
            <h2 className="text-sm font-semibold">{t.settings.acceptInviteTitle}</h2>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex gap-2">
              <Input
                id="accept-invite-token"
                aria-label={t.settings.inviteTokenLabel}
                placeholder={t.settings.inviteTokenPlaceholder}
                value={inviteTokenInput}
                onChange={(e) => setInviteTokenInput(e.target.value)}
              />
              <Button
                size="sm"
                type="button"
                onClick={async () => {
                  setAuthErr(null);
                  setAuthMsg(null);
                  try {
                    await acceptTenantInvitationWithToken(inviteTokenInput);
                    setInviteTokenInput('');
                    setAuthMsg(t.settings.inviteAccepted);
                  } catch (err) {
                    setAuthErr(err instanceof Error ? err.message : t.settings.inviteFailed);
                  }
                }}
              >
                {t.settings.acceptInvite}
              </Button>
            </div>
            <div className="flex gap-2">
              <Input
                id="setup-new-password"
                type="password"
                autoComplete="new-password"
                aria-label={t.settings.newPasswordLabel}
                placeholder={t.settings.newPasswordPlaceholder}
                value={newPasswordInput}
                onChange={(e) => setNewPasswordInput(e.target.value)}
              />
              <Button
                size="sm"
                type="button"
                variant="secondary"
                onClick={async () => {
                  const res = await completeTenantPasswordSetup(newPasswordInput);
                  if (res.error) setAuthErr(res.error);
                  else {
                    setNewPasswordInput('');
                    setAuthMsg(t.settings.passwordUpdated);
                  }
                }}
              >
                {t.settings.savePassword}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {configured && isAuthenticated && accountMode === 'owner' && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-sky-600" aria-hidden="true" />
              <h2 className="text-base font-semibold">{t.settings.ownerInvitesTitle}</h2>
            </div>
            <Badge variant="info">{t.settings.gmailMandatoryBadge}</Badge>
          </div>

          <div className="grid gap-3 md:grid-cols-4 items-end">
            <FormField label={t.settings.propertyLabel} htmlFor="invite-prop">
              <Select
                id="invite-prop"
                value={invitePropertyId || properties[0]?.id || ''}
                onChange={(e) => setInvitePropertyId(e.target.value)}
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label={t.settings.tenantGmailLabel} htmlFor="invite-gmail">
              <Input
                id="invite-gmail"
                type="email"
                placeholder="tenant@gmail.com"
                value={inviteGmail}
                onChange={(e) => setInviteGmail(e.target.value)}
              />
            </FormField>
            <FormField label={t.settings.tenantUserIdLabel} htmlFor="invite-login-id">
              <Input
                id="invite-login-id"
                placeholder={t.settings.tenantUserIdPlaceholder}
                value={inviteLoginId}
                onChange={(e) => setInviteLoginId(e.target.value)}
              />
            </FormField>
            <Button
              type="button"
              size="sm"
              onClick={async () => {
                setAuthErr(null);
                setCreatedTokenOnce(null);
                try {
                  const propId = invitePropertyId || properties[0]?.id;
                  if (!propId) throw new Error('Select a property first.');
                  const res = await createTenantInvitation({
                    propertyId: propId,
                    tenantGmail: inviteGmail,
                    tenantLoginId: inviteLoginId,
                  });
                  setCreatedTokenOnce(res.rawToken);
                  setInviteGmail('');
                  setInviteLoginId('');
                  await refreshOwnerTenantData();
                } catch (err) {
                  setAuthErr(err instanceof Error ? err.message : 'Failed to create invite.');
                }
              }}
            >
              {t.settings.generateInvite}
            </Button>
          </div>

          {createdTokenOnce && (
            <Alert variant="success">
              <strong>{t.settings.shareTokenOnce}</strong>{' '}
              <code className="break-all font-mono text-xs">{createdTokenOnce}</code>
            </Alert>
          )}

          {invitations.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold uppercase text-slate-500">
                {t.settings.invitationsHeading}
              </div>
              {invitations.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700"
                >
                  <span>
                    <strong>{inv.tenant_login_id}</strong> ({inv.tenant_gmail}) —{' '}
                    <Badge variant={inv.status === 'accepted' ? 'success' : inv.status === 'pending' ? 'info' : 'warning'}>
                      {inv.status}
                    </Badge>
                  </span>
                  {inv.status === 'pending' && (
                    <div className="flex gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        type="button"
                        onClick={async () => {
                          const resent = await resendTenantInvitation(inv);
                          setCreatedTokenOnce(resent.rawToken);
                          await refreshOwnerTenantData();
                        }}
                      >
                        {t.settings.resend}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        type="button"
                        onClick={async () => {
                          await revokeTenantInvitation(inv.id);
                          await refreshOwnerTenantData();
                        }}
                      >
                        {t.settings.revoke}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {memberships.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold uppercase text-slate-500">
                {t.settings.membershipsHeading}
              </div>
              {memberships.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700"
                >
                  <span>
                    User <code>{m.user_id.slice(0, 8)}</code> —{' '}
                    <Badge variant={m.status === 'active' ? 'success' : 'warning'}>{m.status}</Badge>
                  </span>
                  <div className="flex gap-1.5">
                    {m.status === 'active' ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        type="button"
                        onClick={async () => {
                          await updateMembershipStatus(m.id, 'suspended');
                          await refreshOwnerTenantData();
                        }}
                      >
                        {t.settings.suspend}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        type="button"
                        onClick={async () => {
                          await updateMembershipStatus(m.id, 'active');
                          await refreshOwnerTenantData();
                        }}
                      >
                        {t.settings.activate}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      type="button"
                      onClick={async () => {
                        await updateMembershipStatus(m.id, 'revoked');
                        await refreshOwnerTenantData();
                      }}
                    >
                      {t.settings.revoke}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {accountMode === 'tenant' && (
        <Alert variant="warning">
          <ShieldAlert className="inline h-4 w-4 mr-1" />
          Owner-only billing, tariff, recharge, charge, and PIM settings are restricted for Tenant accounts.
        </Alert>
      )}

      {accountMode !== 'tenant' && (
      <form onSubmit={handleSaveBillingSettings} className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-4">
          <div className="flex items-center gap-2">
            <Percent className="h-4 w-4 text-emerald-600" />
            <h2 className="text-base font-semibold">{t.phaseB.rebateSettingsTitle}</h2>
          </div>

          <FormField label={t.phaseB.rebateSettingsTitle} htmlFor="settings-rebate-mode">
            <Select
              id="settings-rebate-mode"
              value={rebateMode}
              onChange={(e) =>
                setRebateMode(e.target.value as AppSettingsRecord['rebate_mode'])
              }
            >
              <option value="energy_cost_pct">
                Energy Cost × 0.5% — {t.phaseB.userReceiptMatchedLabel}
              </option>
              <option value="dpdc_manual_no_demand">
                (Gross / 1.05 − Meter Rent) × 0.5% — {t.phaseB.dpdcManualLabel} (No Demand)
              </option>
              <option value="dpdc_manual_with_demand">
                (Gross / 1.05 − Demand − Meter Rent) × 0.5% — {t.phaseB.dpdcManualLabel} (With Demand)
              </option>
            </Select>
          </FormField>

          <Alert variant="info">
            {rebateMode === 'energy_cost_pct'
              ? `${t.phaseB.userReceiptMatchedLabel}. Changing rebate mode only affects future recharge previews and new settlements; historical bills and recharge snapshots remain immutable.`
              : `${t.phaseB.dpdcManualLabel}. Changing rebate mode only affects future recharge previews and new settlements; historical bills and recharge snapshots remain immutable.`}
          </Alert>
        </Card>

        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Coins className="h-4 w-4 text-sky-600" />
              <h2 className="text-base font-semibold">{t.phaseB.agentFeeSettingsTitle}</h2>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={agentFeeEnabled}
                onChange={(e) => setAgentFeeEnabled(e.target.checked)}
              />
              {agentFeeEnabled ? t.common.active : t.common.inactive}
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Step Unit (৳)" htmlFor="settings-agent-step">
              <Input
                id="settings-agent-step"
                type="number"
                min="1"
                step="1"
                value={agentFeeStepTaka}
                onChange={(e) => setAgentFeeStepTaka(e.target.value)}
                disabled={!agentFeeEnabled}
              />
            </FormField>
            <FormField label="Fee per Step (৳)" htmlFor="settings-agent-fee">
              <Input
                id="settings-agent-fee"
                type="number"
                min="0"
                step="0.01"
                value={agentFeePerStepTaka}
                onChange={(e) => setAgentFeePerStepTaka(e.target.value)}
                disabled={!agentFeeEnabled}
              />
            </FormField>
          </div>

          <FormField label={t.phaseB.payer} htmlFor="settings-agent-payer">
            <Select
              id="settings-agent-payer"
              value={agentFeeDefaultPayer}
              onChange={(e) => setAgentFeeDefaultPayer(e.target.value as ChargePayerType)}
              disabled={!agentFeeEnabled}
            >
              <option value="tenant_allocated">{t.phaseB.tenantAllocated}</option>
              <option value="owner_paid_excluded">{t.phaseB.ownerPaidExcluded}</option>
              <option value="manual">{t.phaseB.manualPayer}</option>
            </Select>
          </FormField>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Formula: CEILING(Gross / {agentFeeStepTaka || '1000'}) × ৳{agentFeePerStepTaka || '10'}
            </span>
            <Button type="submit" size="sm" disabled={savingBilling}>
              {t.common.save}
            </Button>
          </div>
        </Card>
      </form>
      )}
    </div>
  );
}
