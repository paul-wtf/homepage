import { ui } from '../data/ui';
import { lang } from './lang';

function reveal(btn: HTMLElement): string | null {
  const { emailUser, emailDomain } = btn.dataset;
  if (!emailUser || !emailDomain) return null;
  const email = `${emailUser}@${emailDomain}`;
  const span = btn.querySelector<HTMLElement>('[data-email-text]');
  if (span) span.textContent = email;
  return email;
}

export function revealEmails(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-email-user]').forEach(reveal);
}

revealEmails();

document.addEventListener('click', async (event) => {
  const target = event.target as Element | null;

  const mail = target?.closest<HTMLElement>('[data-email-user]');
  if (mail) {
    const email = reveal(mail);
    if (email) window.location.href = `mailto:${email}`;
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
