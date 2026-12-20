import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { ContactPayload, ContactResponse } from '@portfolio/types';

@Injectable()
export class ContactService {
  private readonly logger = new Logger(ContactService.name);

  constructor(private readonly config: ConfigService) {}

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
        if (!response.ok) throw new Error(`Resend HTTP ${response.status}`);
      } else {
        const transport = this.createTransport();
        if (transport) {
          await transport.sendMail({ ...message, to, from, replyTo: payload.email });
        } else if (this.config.get('NODE_ENV') === 'development') {
          this.logger.warn('Skipping email delivery in development.');
        } else {
          throw new Error('Missing email configuration');
        }
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Contact delivery failed: ${reason}`);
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
      connectionTimeout: 10_000,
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
