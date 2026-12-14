import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

/**
 * Pengirim email sistem (SMTP). Default ke Gmail:
 *   SMTP_USER=aksarachampion@gmail.com
 *   SMTP_PASS=<App Password Google, 16 huruf>
 * Opsional: SMTP_HOST (smtp.gmail.com), SMTP_PORT (465), MAIL_FROM.
 *
 * Bila SMTP belum diatur: di lokal isi email dicetak ke log server
 * (agar alur tetap bisa dites); di produksi pengiriman dianggap gagal.
 */
export type MailMessage = { to: string; subject: string; text: string; html?: string };

let transporter: Transporter | null = null;

export function isMailConfigured() {
  return !!(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter() {
  if (transporter) return transporter;
  const port = Number(process.env.SMTP_PORT ?? 465);
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? "smtp.gmail.com",
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transporter;
}

export async function sendMail(message: MailMessage): Promise<{ delivered: boolean }> {
  if (!isMailConfigured()) {
    if (process.env.NODE_ENV !== "production") {
      console.info(`[mail:dev] SMTP belum diatur. Email ke ${message.to}\nSubjek: ${message.subject}\n${message.text}`);
      return { delivered: false };
    }
    console.error("[mail] SMTP_USER/SMTP_PASS belum diatur; email tidak terkirim.");
    return { delivered: false };
  }
  const from = process.env.MAIL_FROM ?? `Aksara Champion <${process.env.SMTP_USER}>`;
  try {
    await getTransporter().sendMail({ from, ...message });
    return { delivered: true };
  } catch (error) {
    console.error("[mail] gagal mengirim email", error);
    return { delivered: false };
  }
}
