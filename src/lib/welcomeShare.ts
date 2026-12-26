export interface WelcomeMessage {
  subject: string;
  body: string;
  mailtoUrl: string;
}

export function buildAppUrl(origin?: string, baseUrl?: string): string {
  const resolvedOrigin =
    origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  const rawBase =
    baseUrl ??
    (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : '/');
  const trimmedOrigin = resolvedOrigin.replace(/\/+$/, '');
  const normalizedBase =
    rawBase === '/' || rawBase === ''
      ? '/'
      : `/${rawBase.replace(/^\/+/, '').replace(/\/+$/, '')}/`;
  return `${trimmedOrigin}${normalizedBase}`;
}

export function buildMailtoUrl(
  to: string | null | undefined,
  subject: string,
  body: string
): string {
  const cleanTo = (to ?? '').replace(/[\r\n\s]+/g, '');
  const params = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return `mailto:${cleanTo}?${params}`;
}

export function buildNewUserWelcomeMessage(params: {
  displayName: string;
  email: string;
  password: string;
  householdName?: string | null;
  mustChangePassword: boolean;
  appUrl?: string;
}): WelcomeMessage {
  const cleanName = params.displayName.trim() || 'du';
  const cleanEmail = params.email.trim();
  const resolvedAppUrl = params.appUrl ?? buildAppUrl();
  const cleanHousehold = params.householdName?.trim();
  const householdPart = cleanHousehold
    ? ` (kokboken "${cleanHousehold}")`
    : '';
  const mustChangeLine = params.mustChangePassword
    ? '\n\nDu blir ombedd att välja ett eget lösenord första gången du loggar in.'
    : '';

  const subject = 'Välkommen till Baards recept!';
  const body =
    `Hej ${cleanName}!\n\n` +
    `Du har fått ett konto i Baards recept${householdPart}.\n\n` +
    `Logga in här: ${resolvedAppUrl}\n` +
    `E-post: ${cleanEmail}\n` +
    `Tillfälligt lösenord: ${params.password}` +
    mustChangeLine;

  return {
    subject,
    body,
    mailtoUrl: buildMailtoUrl(cleanEmail, subject, body),
  };
}

export function buildInviteWelcomeMessage(params: {
  householdName: string;
  inviteUrl: string;
  email?: string | null;
  role: 'owner' | 'member';
}): WelcomeMessage {
  const cleanHousehold = params.householdName.trim() || 'Baards recept';
  const roleLabel = params.role === 'owner' ? 'ägare' : 'medlem';
  const subject = `Inbjudan till ${cleanHousehold} i Baards recept`;
  const body =
    `Hej!\n\n` +
    `Du är inbjuden som ${roleLabel} i kokboken "${cleanHousehold}" i Baards recept.\n\n` +
    `Öppna länken nedan för att gå med (gäller i 7 dagar):\n` +
    `${params.inviteUrl}`;

  return {
    subject,
    body,
    mailtoUrl: buildMailtoUrl(params.email, subject, body),
  };
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall tillbaka till execCommand nedan
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function isAbortError(err: unknown): boolean {
  if (typeof DOMException !== 'undefined' && err instanceof DOMException && err.name === 'AbortError') {
    return true;
  }
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === 'AbortError'
  );
}

export async function shareWelcomeMessage(params: {
  title: string;
  text: string;
  url?: string;
}): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: params.title,
        text: params.text,
        ...(params.url ? { url: params.url } : {}),
      });
      return 'shared';
    } catch (err) {
      if (isAbortError(err)) return 'cancelled';
      // Fall tillbaka till urklipp om delningsmenyn misslyckas
    }
  }
  const copied = await copyTextToClipboard(params.text);
  return copied ? 'copied' : 'failed';
}
