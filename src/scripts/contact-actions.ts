import { ui } from '../data/ui';
import { lang } from './lang';

function reveal(el: HTMLElement): string | null {
  const { emailUser, emailDomain } = el.dataset;
  if (!emailUser || !emailDomain) return null;
  const email = `${emailUser}@${emailDomain}`;
  el.querySelector('[data-email-text]')?.replaceChildren(
    emailUser,
    document.createElement('wbr'),
    `@${emailDomain}`
  );
  if (el instanceof HTMLAnchorElement) el.href = `mailto:${email}`;
  return email;
}

export function revealEmail(): void {
  document.querySelectorAll<HTMLElement>('[data-email-user]').forEach(reveal);
}

// Without an href a link is no tab stop.
for (const link of document.querySelectorAll<HTMLElement>('a[data-email-user]')) link.tabIndex = 0;

document.addEventListener('click', async (event) => {
  const target = event.target as Element | null;

  const mail = target?.closest<HTMLElement>('[data-email-user]');
  if (mail) {
    const email = reveal(mail);
    if (email && !(mail instanceof HTMLAnchorElement)) window.location.href = `mailto:${email}`;
    return;
  }

  const gpgBtn = target?.closest<HTMLElement>('[data-gpg-copy]');
  const fp = gpgBtn?.dataset.gpgCopy;
  if (gpgBtn && fp) {
    try {
      await navigator.clipboard.writeText(fp);
    } catch {
      return;
    }
    const span = gpgBtn.querySelector<HTMLElement>('[data-gpg-copy-text]');
    if (!span || gpgBtn.classList.contains('copied')) return;
    const original = span.textContent ?? ui[lang].contact.copy;
    span.textContent = ui[lang].contact.copied;
    gpgBtn.classList.add('copied');
    setTimeout(() => {
      span.textContent = original;
      gpgBtn.classList.remove('copied');
    }, 1500);
    return;
  }

  const btn = target?.closest<HTMLElement>('[data-discord]');
  const username = btn?.dataset.discord;
  if (!btn || !username) return;
  try {
    await navigator.clipboard.writeText(username);
  } catch {
    return;
  }
  const span = btn.querySelector<HTMLElement>('[data-discord-text]');
  if (!span || btn.classList.contains('copied')) return;
  const original = span.textContent ?? username;
  span.textContent = ui[lang].contact.copied;
  btn.classList.add('copied');
  setTimeout(() => {
    span.textContent = original;
    btn.classList.remove('copied');
  }, 1500);
});
