import { ui } from '../data/ui';
import { lang } from './lang';

const mail = document.querySelector<HTMLAnchorElement>('a[data-email-user]');
// Without an href a link is no tab stop.
if (mail) mail.tabIndex = 0;

export function revealEmail(): void {
  if (!mail) return;
  const { emailUser = '', emailDomain } = mail.dataset;
  mail.href = `mailto:${emailUser}@${emailDomain}`;
  mail
    .querySelector('[data-email-text]')
    ?.replaceChildren(emailUser, document.createElement('wbr'), `@${emailDomain}`);
}

// The link can be on screen before its place is reached. The browser then follows the new href.
mail?.addEventListener('click', revealEmail);
mail?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') revealEmail();
});

document.addEventListener('click', async (event) => {
  const target = event.target as Element | null;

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
