import { describe, expect, it } from 'vitest';
import {
  buildAppUrl,
  buildInviteWelcomeMessage,
  buildMailtoUrl,
  buildNewUserWelcomeMessage,
} from '@/lib/welcomeShare';

describe('welcomeShare', () => {
  it('builds clean app URLs for root and subpath deployments', () => {
    expect(buildAppUrl('https://baards-recept.vercel.app', '/')).toBe(
      'https://baards-recept.vercel.app/'
    );
    expect(buildAppUrl('https://baards-recept.vercel.app/', '')).toBe(
      'https://baards-recept.vercel.app/'
    );
    expect(
      buildAppUrl('https://ulrikbaard-spec.github.io/', '/baards-recept/')
    ).toBe('https://ulrikbaard-spec.github.io/baards-recept/');
  });

  it('builds mailto URLs keeping @ unencoded in recipient', () => {
    const url = buildMailtoUrl(
      ' anna@baard.se \n',
      'Hej åäö!',
      'Rad 1\nRad 2'
    );
    expect(url).toBe(
      'mailto:anna@baard.se?subject=Hej%20%C3%A5%C3%A4%C3%B6!&body=Rad%201%0ARad%202'
    );
  });

  it('builds new user welcome message with optional household and password change notice', () => {
    const withAll = buildNewUserWelcomeMessage({
      displayName: 'Anna',
      email: 'anna@example.com',
      password: 'TempPassword123',
      householdName: 'Familjen Andersson',
      mustChangePassword: true,
      appUrl: 'https://baards-recept.vercel.app/',
    });
    expect(withAll.subject).toBe('Välkommen till Baards recept!');
    expect(withAll.body).toContain('Hej Anna!');
    expect(withAll.body).toContain('(kokboken "Familjen Andersson")');
    expect(withAll.body).toContain('Logga in här: https://baards-recept.vercel.app/');
    expect(withAll.body).toContain('E-post: anna@example.com');
    expect(withAll.body).toContain('Tillfälligt lösenord: TempPassword123');
    expect(withAll.body).toContain('välja ett eget lösenord första gången');
    expect(withAll.mailtoUrl.startsWith('mailto:anna@example.com?')).toBe(true);
    expect(withAll.mailtoUrl).toContain(encodeURIComponent('Välkommen till Baards recept!'));

    const minimal = buildNewUserWelcomeMessage({
      displayName: 'Erik',
      email: 'erik@example.com',
      password: 'secret',
      mustChangePassword: false,
      appUrl: 'https://baards-recept.vercel.app/',
    });
    expect(minimal.body).not.toContain('kokboken');
    expect(minimal.body).not.toContain('välja ett eget lösenord');
  });

  it('builds invite welcome message for member and owner with optional recipient email', () => {
    const memberMsg = buildInviteWelcomeMessage({
      householdName: 'Sommarstugan',
      inviteUrl: 'https://baards-recept.vercel.app/bjud-in/abc123',
      email: 'van@example.com',
      role: 'member',
    });
    expect(memberMsg.subject).toBe('Inbjudan till Sommarstugan i Baards recept');
    expect(memberMsg.body).toContain('inbjuden som medlem i kokboken "Sommarstugan"');
    expect(memberMsg.body).toContain('https://baards-recept.vercel.app/bjud-in/abc123');
    expect(memberMsg.mailtoUrl.startsWith('mailto:van@example.com?')).toBe(true);

    const openOwnerMsg = buildInviteWelcomeMessage({
      householdName: 'Familjen Baard',
      inviteUrl: 'https://baards-recept.vercel.app/bjud-in/xyz789',
      email: null,
      role: 'owner',
    });
    expect(openOwnerMsg.body).toContain('inbjuden som ägare i kokboken "Familjen Baard"');
    expect(openOwnerMsg.mailtoUrl.startsWith('mailto:?')).toBe(true);
  });
});
