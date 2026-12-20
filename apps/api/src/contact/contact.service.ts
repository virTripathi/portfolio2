import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { ContactPayload, ContactResponse } from '@portfolio/types';

@Injectable()
export class ContactService {
  private readonly logger = new Logger(ContactService.name);

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    const ready = this.config.get<string>('RESEND_API_KEY')?.trim()
      ? ['CONTACT_TO', 'CONTACT_FROM']
      : ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'];
    if (ready.some((key) => !this.config.get<string>(key)?.trim())) {
      this.logger.warn('Contact delivery is not configured. Check mail provider settings.');
    }
  }

  async send(payload: ContactPayload): Promise<ContactResponse> {
    // Honeypot tripped -> pretend success, drop silently.
    if (payload.company && payload.company.trim().length > 0) {
      this.logger.warn('Honeypot triggered, dropping submission.');
      return { ok: true, message: 'Thanks for reaching out!' };
    }

    const apiKey = this.config.get<string>('RESEND_API_KEY')?.trim();
    const smtpUser = apiKey ? undefined : this.config.get<string>('SMTP_USER');
    const to = this.config.get<string>('CONTACT_TO')?.trim() || smtpUser;
    const from = this.config.get<string>('CONTACT_FROM')?.trim() || smtpUser;

    const message = {
      subject: payload.subject
        ? `[Portfolio] ${payload.subject}`
        : `[Portfolio] New message from ${payload.name}`,
      text: `From: ${payload.name} <${payload.email}>\n\n${payload.message}`,
      html: `
        <h2>New portfolio message</h2>
        <p><strong>Name:</strong> ${escapeHtml(payload.name)}</p>
        <p><strong>Email:</strong> ${escapeHtml(payload.email)}</p>
        ${payload.subject ? `<p><strong>Subject:</strong> ${escapeHtml(payload.subject)}</p>` : ''}
        <p style="white-space:pre-wrap">${escapeHtml(payload.message)}</p>
      `,
    };

    try {
      if (apiKey) {
        if (!to || !from) throw new Error('Missing CONTACT_TO or CONTACT_FROM');
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ ...message, to: [to], from, reply_to: payload.email }),
          signal: AbortSignal.timeout(10_000),
        });
        const receipt = response.ok ? ((await response.json()) as { id?: string }) : null;
        if (!receipt?.id || typeof receipt.id !== 'string')
          throw new Error('Resend did not accept email');
      } else {
        const transport = this.createTransport();
        if (transport) {
          const receipt = await transport.sendMail({
            ...message,
            to,
            from,
            replyTo: payload.email,
          });
          if (!receipt.accepted?.length) throw new Error('No accepted recipient');
        } else if (this.config.get('NODE_ENV') === 'development') {
          this.logger.warn('Skipping email delivery in development.');
        } else {
          throw new Error('Missing email configuration');
        }
      }
    } catch {
      this.logger.error(
        `Contact delivery failed via ${apiKey ? 'Resend' : 'SMTP'}. Check provider settings and availability.`,
      );
      throw new ServiceUnavailableException('Unable to send your message. Please try again later.');
    }

    return { ok: true, message: 'Thanks for reaching out - I will get back to you soon.' };
  }

  private createTransport(): nodemailer.Transporter | null {
    const host = this.config.get<string>('SMTP_HOST');
    const user = this.config.get<string>('SMTP_USER');
    const pass = this.config.get<string>('SMTP_PASS');

    if (!host || !user || !pass) {
      return null;
    }

    return nodemailer.createTransport({
      host,
      port: Number(this.config.get<string>('SMTP_PORT') ?? 587),
      secure: this.config.get<string>('SMTP_SECURE') === 'true',
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10_000,
      requireTLS: true,
      auth: { user, pass },
    });
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
