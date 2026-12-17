export type PasswordResetEmail = { to: string; subject: string; text: string; html: string };

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]!);
}

export function buildPasswordResetEmail(name: string, email: string, code: string, ttlMinutes: number): PasswordResetEmail {
  const greeting = `Halo ${name || "Peserta"},`;
  const text = [
    greeting,
    "",
    "Kami menerima permintaan untuk mengatur ulang password akun Aksara Champion Anda.",
    `Kode verifikasi Anda: ${code}`,
    "",
    `Kode berlaku ${ttlMinutes} menit dan hanya bisa dipakai sekali. Jangan berikan kode ini kepada siapa pun.`,
    "Jika Anda tidak meminta reset password, abaikan email ini.",
    "",
    "Salam hangat,",
    "Tim Aksara Champion",
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#f4f6fc;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f6fc;padding:32px 16px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#ffffff;border-radius:20px;border:1px solid #e2e7f4;overflow:hidden">
        <tr><td style="background:#14183a;padding:24px 28px;color:#ffffff"><div style="font-size:22px;font-weight:800">Aksara Champion</div><div style="margin-top:4px;font-size:13px;color:#d8ff35">Pemulihan akun</div></td></tr>
        <tr><td style="padding:28px;color:#14183a">
          <p style="margin:0 0 14px;font-weight:700">${escapeHtml(greeting)}</p>
          <p style="margin:0 0 18px;line-height:1.6;color:#5b6075">Kami menerima permintaan untuk mengatur ulang password akun <b>${escapeHtml(email)}</b>.</p>
          <div style="margin:22px 0;padding:18px 12px;border-radius:14px;background:#eef0ff;text-align:center;color:#14183a;font-size:38px;font-weight:800;letter-spacing:10px">${code}</div>
          <p style="margin:18px 0 6px;line-height:1.6;color:#5b6075">Kode berlaku <b>${ttlMinutes} menit</b> dan hanya dapat digunakan sekali.</p>
          <p style="margin:8px 0 20px;line-height:1.6;color:#5b6075">Jangan bagikan kode ini kepada siapa pun, termasuk panitia. Jika Anda tidak meminta reset password, abaikan email ini.</p>
          <p style="margin:0;color:#14183a">Salam hangat,<br><b>Tim Aksara Champion</b></p>
        </td></tr>
      </table>
    </td></tr>
  </table></body></html>`;
  return { to: email, subject: "Kode verifikasi reset password - Aksara Champion", text, html };
}
