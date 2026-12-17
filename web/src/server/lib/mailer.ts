import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { Resend } from "resend";
import { env } from "@/lib/env";

export type MailMessage = { to: string; subject: string; text: string; html?: string };
export type MailDeliveryDiagnostic = {
  provider: "resend" | "smtp" | "none";
  name?: string;
  statusCode?: number | null;
  code?: string;
  message: string;
};
export type MailDeliveryResult =
  | { delivered: true }
  | { delivered: false; diagnostic: MailDeliveryDiagnostic };

let transporter: Transporter | null = null;

function safeDiagnostic(value: string) {
  let message = value;
  for (const secret of [env.SMTP_PASS, env.RESEND_API_KEY]) {
    if (!secret) continue;
    for (const candidate of [secret, secret.replace(/\s+/g, "")]) {
      if (candidate.length >= 8) message = message.split(candidate).join("[redacted]");
    }
  }
  return message
    .replace(/\b\d{6}\b/g, "[redacted]")
    .replace(/\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b/g, "[email]");
}

function smtpTransport() {
  const user = env.SMTP_USER?.trim();
  const pass = env.SMTP_PASS?.replace(/\s+/g, "");
  if (!user || !pass) return null;

  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: { user, pass },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
    });
  }

  return {
    transporter,
    from: env.MAIL_FROM?.trim() || `Aksara Champion <${user}>`,
  };
}

function smtpFailure(error: unknown): MailDeliveryDiagnostic {
  const value = typeof error === "object" && error !== null ? error : {};
  const get = (key: string) => key in value ? String((value as Record<string, unknown>)[key]).slice(0, 100) : undefined;
  const rawCode = get("code");
  const rawStatus = get("responseCode");
  const parsedStatus = rawStatus ? Number(rawStatus) : undefined;
  return {
    provider: "smtp",
    name: error instanceof Error ? safeDiagnostic(error.name) : "UnknownError",
    code: rawCode ? safeDiagnostic(rawCode) : undefined,
    statusCode: parsedStatus && Number.isFinite(parsedStatus) ? parsedStatus : undefined,
    message: error instanceof Error ? safeDiagnostic(error.message) : "Pengiriman gagal tanpa detail error.",
  };
}

async function sendSmtpMail(message: MailMessage): Promise<MailDeliveryResult> {
  const smtp = smtpTransport();
  if (!smtp) {
    const diagnostic = {
      provider: "none" as const,
      name: "SMTPNotConfigured",
      message: "SMTP_USER atau SMTP_PASS belum diatur.",
    };
    console.error("[mail:smtp] konfigurasi Gmail belum lengkap", diagnostic);
    return { delivered: false, diagnostic };
  }

  try {
    const result = await smtp.transporter.sendMail({ from: smtp.from, ...message });
    if (!result.accepted?.length) {
      const diagnostic = {
        provider: "smtp" as const,
        name: "RecipientRejected",
        code: "EENVELOPE",
        message: "Server SMTP tidak menerima alamat penerima.",
      };
      console.error("[mail:smtp] server menolak penerima", diagnostic);
      return { delivered: false, diagnostic };
    }
    return { delivered: true };
  } catch (error) {
    const diagnostic = smtpFailure(error);
    console.error("[mail:smtp] gagal mengirim email", diagnostic);
    return { delivered: false, diagnostic };
  }
}

/** SMTP-only path for password reset; it never falls back to Resend. */
export async function sendPasswordResetMail(message: MailMessage): Promise<MailDeliveryResult> {
  return sendSmtpMail(message);
}

/** Shared email delivery for other features, including exam reminders. */
export async function sendMail(message: MailMessage): Promise<MailDeliveryResult> {
  const resendApiKey = env.RESEND_API_KEY?.trim();
  if (!resendApiKey) return sendSmtpMail(message);

  try {
    const resend = new Resend(resendApiKey);
    const from = env.RESEND_FROM_EMAIL?.trim() || env.MAIL_FROM?.trim() || "Aksara Champion <onboarding@resend.dev>";
    const result = await resend.emails.send({
      from,
      to: [message.to],
      subject: message.subject,
      text: message.text,
      ...(message.html ? { html: message.html } : {}),
    });
    if (result.error) {
      const diagnostic = {
        provider: "resend" as const,
        name: result.error.name,
        statusCode: result.error.statusCode,
        message: safeDiagnostic(result.error.message),
      };
      console.error("[mail:resend] pengiriman email gagal", diagnostic);
      return { delivered: false, diagnostic };
    }
    return { delivered: true };
  } catch (error) {
    const diagnostic = {
      provider: "resend" as const,
      name: error instanceof Error ? error.name : "UnknownError",
      message: error instanceof Error ? safeDiagnostic(error.message) : "Pengiriman gagal tanpa detail error.",
    };
    console.error("[mail:resend] pengiriman email gagal", diagnostic);
    return { delivered: false, diagnostic };
  }
}
