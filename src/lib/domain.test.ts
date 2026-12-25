import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildInviteUrl,
  canAccessRoute,
  canDeactivateOrDemoteSuperAdmin,
  formatDivisionDisplayName,
  isInvitationUsable,
  isValidEmailAddress,
  slugifySegment,
  validateDivisionSlug,
} from './domain.ts';

test('formatDivisionDisplayName prefixes top-level divisions only', () => {
  assert.equal(formatDivisionDisplayName('Robotics', true), 'ProTechT-Robotics');
  assert.equal(formatDivisionDisplayName('ProTechT-Robotics', true), 'ProTechT-Robotics');
  assert.equal(formatDivisionDisplayName('Autonomous Navigation', false), 'Autonomous Navigation');
});

test('validateDivisionSlug rejects reserved words and invalid syntax', () => {
  assert.equal(validateDivisionSlug('cybersecurity').valid, true);
  assert.equal(validateDivisionSlug('admin').valid, false);
  assert.equal(validateDivisionSlug('login').valid, false);
  assert.equal(validateDivisionSlug('Invalid_Slug').valid, false);
  assert.equal(slugifySegment('Drones & Aerospace'), 'drones-aerospace');
});

test('isValidEmailAddress enforces clean email syntax', () => {
  assert.equal(isValidEmailAddress('user@example.com'), true);
  assert.equal(isValidEmailAddress('  USER@Example.COM '), true);
  assert.equal(isValidEmailAddress('not-an-email'), false);
});

test('canAccessRoute blocks unauthenticated, unprovisioned, inactive, and employee access to /admin', () => {
  assert.deepEqual(
    canAccessRoute({
      isAuthenticated: false,
      isActiveUser: false,
      systemRole: null,
      hasDivisionAdminRole: false,
      requiredArea: 'admin',
    }),
    { allowed: false, reason: 'unauthenticated' },
  );

  assert.deepEqual(
    canAccessRoute({
      isAuthenticated: true,
      isActiveUser: false,
      systemRole: null,
      hasDivisionAdminRole: false,
      requiredArea: 'employee',
    }),
    { allowed: false, reason: 'no_account' },
  );

  assert.deepEqual(
    canAccessRoute({
      isAuthenticated: true,
      isActiveUser: false,
      systemRole: 'super_admin',
      hasDivisionAdminRole: false,
      requiredArea: 'admin',
    }),
    { allowed: false, reason: 'inactive' },
  );

  assert.deepEqual(
    canAccessRoute({
      isAuthenticated: true,
      isActiveUser: true,
      systemRole: 'member',
      hasDivisionAdminRole: true,
      requiredArea: 'admin',
    }),
    { allowed: false, reason: 'forbidden' },
  );

  assert.deepEqual(
    canAccessRoute({
      isAuthenticated: true,
      isActiveUser: true,
      systemRole: 'super_admin',
      hasDivisionAdminRole: false,
      requiredArea: 'admin',
    }),
    { allowed: true },
  );
});

test('canDeactivateOrDemoteSuperAdmin protects the last active Super Admin', () => {
  assert.equal(
    canDeactivateOrDemoteSuperAdmin({
      activeSuperAdminCount: 1,
      targetIsSuperAdmin: true,
      targetIsActive: true,
      nextIsSuperAdmin: true,
      nextIsActive: false,
    }).allowed,
    false,
  );

  assert.equal(
    canDeactivateOrDemoteSuperAdmin({
      activeSuperAdminCount: 2,
      targetIsSuperAdmin: true,
      targetIsActive: true,
      nextIsSuperAdmin: false,
      nextIsActive: true,
    }).allowed,
    true,
  );
});

test('isInvitationUsable checks verification, email match, status, and expiry', () => {
  const now = 1_700_000_000_000;
  const future = now + 86_400_000;

  assert.equal(
    isInvitationUsable({
      status: 'pending',
      expiresAtMs: future,
      nowMs: now,
      invitedEmail: 'alice@example.com',
      signedInEmail: 'alice@example.com',
      emailVerified: true,
    }).usable,
    true,
  );

  assert.equal(
    isInvitationUsable({
      status: 'pending',
      expiresAtMs: future,
      nowMs: now,
      invitedEmail: 'alice@example.com',
      signedInEmail: 'alice@example.com',
      emailVerified: false,
    }).usable,
    false,
  );

  assert.equal(
    isInvitationUsable({
      status: 'pending',
      expiresAtMs: future,
      nowMs: now,
      invitedEmail: 'alice@example.com',
      signedInEmail: 'eve@example.com',
      emailVerified: true,
    }).usable,
    false,
  );

  assert.equal(
    isInvitationUsable({
      status: 'pending',
      expiresAtMs: now - 1000,
      nowMs: now,
      invitedEmail: 'alice@example.com',
      signedInEmail: 'alice@example.com',
      emailVerified: true,
    }).usable,
    false,
  );

  assert.equal(
    isInvitationUsable({
      status: 'revoked',
      expiresAtMs: future,
      nowMs: now,
      invitedEmail: 'alice@example.com',
      signedInEmail: 'alice@example.com',
      emailVerified: true,
    }).usable,
    false,
  );
});

test('buildInviteUrl generates hash-routed links for root and subpath deployments', () => {
  assert.equal(
    buildInviteUrl('https://sathwik-rs.github.io/ProtechT/', 'inv-1', 'tok-abc'),
    'https://sathwik-rs.github.io/ProtechT/#/accept-invite?id=inv-1&token=tok-abc',
  );
  assert.equal(
    buildInviteUrl('https://sathwik-rs.github.io/ProtechT/index.html', 'inv-1', 'tok-abc'),
    'https://sathwik-rs.github.io/ProtechT/#/accept-invite?id=inv-1&token=tok-abc',
  );
  assert.equal(
    buildInviteUrl('http://localhost:3000/', 'inv-2', 'tok-xyz'),
    'http://localhost:3000/#/accept-invite?id=inv-2&token=tok-xyz',
  );
});
