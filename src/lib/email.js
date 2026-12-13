import nodemailer from 'nodemailer';

export function ensureEmailConfiguration(env = process.env) {
  const smtpUrl = env.SMTP_URL;
  const from = env.EMAIL_FROM;
  if (!smtpUrl || !from) throw new Error('SMTP_URL and EMAIL_FROM must be configured');
  const parsed = new URL(smtpUrl);
  if (!['smtp:', 'smtps:'].includes(parsed.protocol)) throw new Error('SMTP_URL must use SMTP or SMTPS');
}

export function otpDurationLabel(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (!seconds) return `${minutes} menit`;
  if (!minutes) return `${seconds} detik`;
  return `${minutes} menit ${seconds} detik`;
}

export async function sendOtpEmail(email, code, role, ttlSeconds, env = process.env) {
  ensureEmailConfiguration(env);
  const isAdmin = role === 'admin';
  const subject = `Kode verifikasi Temenin ${isAdmin ? 'admin' : 'akun'}`;
  const instruction = isAdmin
    ? 'Gunakan kode berikut untuk masuk ke halaman admin Temenin.'
    : 'Gunakan kode berikut untuk memverifikasi email dan melanjutkan ke Temenin.';
  const validity = `Kode berlaku selama ${otpDurationLabel(ttlSeconds)} dan hanya dapat digunakan satu kali.`;
  const securityNote = 'Jangan bagikan kode ini kepada siapa pun.';
  const unrequestedNote = 'Jika Anda tidak meminta kode ini, abaikan email ini.';
  const text = `Halo,\n\n${instruction}\n\n${code}\n\n${validity}\n\n${securityNote}\n${unrequestedNote}\n\nTemenin`;
  const html = `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Kode verifikasi Temenin</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f8fafc;color:#0f172a;font-family:Arial,Helvetica,sans-serif;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">Kode verifikasi Temenin</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f8fafc;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;">
            <tr>
              <td style="padding:32px 28px;">
                <p style="margin:0 0 28px;color:#2563eb;font-size:18px;font-weight:700;">Temenin</p>
                <h1 style="margin:0 0 12px;color:#0f172a;font-size:24px;line-height:1.3;">Kode verifikasi</h1>
                <p style="margin:0 0 24px;color:#334155;font-size:16px;line-height:1.6;">${instruction}</p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td align="center" style="padding:20px 12px;border-radius:12px;background-color:#eff6ff;">
                      <strong style="color:#1e40af;font-family:Consolas,Monaco,monospace;font-size:32px;letter-spacing:8px;">${code}</strong>
                    </td>
                  </tr>
                </table>
                <p style="margin:20px 0;color:#334155;font-size:14px;line-height:1.6;">${validity}</p>
                <p style="margin:0 0 10px;color:#0f172a;font-size:14px;font-weight:700;line-height:1.5;">${securityNote}</p>
                <p style="margin:0;color:#64748b;font-size:14px;line-height:1.6;">${unrequestedNote}</p>
              </td>
            </tr>
          </table>
          <p style="margin:20px 0 0;color:#64748b;font-size:12px;line-height:1.5;">Temenin · Kode verifikasi akun</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  const transporter = nodemailer.createTransport(env.SMTP_URL, { requireTLS: true });
  try {
    await transporter.sendMail({
      from: env.EMAIL_FROM,
      to: email,
      subject,
      text,
      html,
    });
  } finally {
    transporter.close();
  }
}

export async function sendTalentApprovalEmail(email, name, env = process.env) {
  ensureEmailConfiguration(env);
  const escapedName = String(name).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
  const subject = 'Pendaftaran talent disetujui — Temenin';
  const text = `Halo ${name},\n\nPendaftaran Anda sebagai talent Temenin telah disetujui. Profil Anda langsung aktif dan terverifikasi sehingga dapat dilihat pelanggan. Admin dapat melengkapi detail layanan setelah persetujuan.\n\nTerima kasih,\nTemenin`;
  const html = `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pendaftaran talent disetujui</title></head>
<body style="margin:0;padding:24px;background:#f8fafc;color:#0f172a;font-family:Arial,Helvetica,sans-serif">
  <main style="max-width:560px;margin:auto;padding:28px;border:1px solid #e2e8f0;border-radius:16px;background:#fff">
    <p style="margin:0 0 24px;color:#2563eb;font-size:18px;font-weight:700">Temenin</p>
    <h1 style="margin:0 0 12px;font-size:24px">Pendaftaran disetujui</h1>
    <p style="line-height:1.6">Halo ${escapedName}, pendaftaran Anda sebagai talent Temenin telah disetujui.</p>
    <p style="line-height:1.6">Profil Anda langsung aktif dan terverifikasi sehingga dapat dilihat pelanggan. Admin dapat melengkapi detail layanan setelah persetujuan.</p>
    <p style="margin:24px 0 0">Terima kasih,<br>Temenin</p>
  </main>
</body></html>`;
  const transporter = nodemailer.createTransport(env.SMTP_URL, { requireTLS: true });
  try {
    await transporter.sendMail({ from: env.EMAIL_FROM, to: email, subject, text, html });
  } finally {
    transporter.close();
  }
}
