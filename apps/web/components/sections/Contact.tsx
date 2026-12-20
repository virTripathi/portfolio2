'use client';

import { useState, useEffect, type FormEvent } from 'react';
import isEmail from 'validator/lib/isEmail';
import { contactLimits, type Profile } from '@portfolio/types';
import { Section } from '@/components/Section';
import { Reveal } from '@/components/Reveal';
import { Icon } from '@/components/Icon';
import { sendContactMessage } from '@/lib/api';

type Status = 'idle' | 'submitting' | 'success' | 'error';

export function Contact({ profile, enabled }: { profile: Profile; enabled: boolean }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [status, setStatus] = useState<Status>('idle');
  const [errors, setErrors] = useState<Partial<Record<'name' | 'email' | 'message', string>>>({});
  const [feedback, setFeedback] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (status === 'submitting') return;
    const data = new FormData(form);

    const payload = {
      name: String(data.get('name') ?? '').trim(),
      email: String(data.get('email') ?? '').trim(),
      message: String(data.get('message') ?? '').trim(),
      company: String(data.get('company') ?? ''), // honeypot
    };

    const errors: Partial<Record<'name' | 'email' | 'message', string>> = {};
    for (const field of ['name', 'message'] as const) {
      const { min, max } = contactLimits[field];
      const length = Array.from(payload[field]).length;
      if (length < min || length > max) errors[field] = `Enter ${min} to ${max} characters.`;
    }
    if (!isEmail(payload.email) || payload.email.length > contactLimits.email.max) {
      errors.email = 'Enter a valid email address.';
    }
    setErrors(errors);
    const first = Object.keys(errors)[0];
    if (first) {
      setStatus('error');
      setFeedback('Please check the highlighted fields.');
      form.querySelector<HTMLElement>(`#${first}`)?.focus();
      return;
    }

    setStatus('submitting');
    setFeedback('');
    try {
      const res = await sendContactMessage(payload);
      setStatus('success');
      setFeedback(res.message);
      form.reset();
    } catch (err) {
      setStatus('error');
      setFeedback(err instanceof Error ? err.message : 'Something went wrong.');
    }
  }

  return (
    <Section
      id="contact"
      tag="Contact />"
      title="Let's build something"
      description="Have a role, a project, or just want to say hi? My inbox is open."
    >
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_1.3fr]">
        <Reveal from="left">
          <div className="space-y-5">
            <p className="text-slate-300">
              The fastest way to reach me is by email.
              {enabled && ready ? ' You can also use the form.' : ''}
            </p>
            <a
              href={`mailto:${profile.email}`}
              className="flex items-center gap-3 text-lg font-medium text-white transition-colors hover:text-accent"
            >
              <Icon name="mail" className="text-accent" />
              <span className="min-w-0 [overflow-wrap:anywhere]">{profile.email}</span>
            </a>
            {profile.phone ? (
              <a
                href={`tel:${profile.phone}`}
                className="flex items-center gap-3 text-slate-300 transition-colors hover:text-accent"
              >
                <Icon name="phone" className="text-accent" />
                {profile.phone}
              </a>
            ) : null}
            <div className="flex items-center gap-4 pt-2">
              {profile.socials.map((s) => (
                <a
                  key={s.label}
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={s.label}
                  className="text-slate-400 transition-colors hover:text-accent"
                >
                  <Icon name={s.icon} width={22} height={22} />
                </a>
              ))}
            </div>
          </div>
        </Reveal>

        {enabled && ready ? (
          <Reveal from="right" delay={0.1}>
            <form method="post" onSubmit={handleSubmit} className="card space-y-4 p-6" noValidate>
              <fieldset disabled={status === 'submitting'} className="min-w-0 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field name="name" label="Name" placeholder="Jane Doe" error={errors.name} />
                  <Field
                    name="email"
                    label="Email"
                    placeholder="jane@company.com"
                    error={errors.email}
                  />
                </div>
                <input
                  type="text"
                  name="company"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="hidden"
                />
                <Field
                  name="message"
                  label="Message"
                  placeholder="Tell me about your project or opportunity..."
                  error={errors.message}
                />
              </fieldset>

              <button
                type="submit"
                disabled={status === 'submitting'}
                data-cursor="link"
                className="btn-primary w-full justify-center disabled:cursor-not-allowed disabled:opacity-60"
              >
                {status === 'submitting' ? 'Sending...' : 'Send message'}
              </button>

              {feedback ? (
                <p
                  role="status"
                  className={`text-sm ${status === 'success' ? 'text-accent' : 'text-rose-400'}`}
                >
                  {feedback}
                </p>
              ) : null}
            </form>
          </Reveal>
        ) : null}
      </div>
    </Section>
  );
}

function Field({
  name,
  label,
  placeholder,
  error,
}: {
  name: 'name' | 'email' | 'message';
  label: string;
  placeholder: string;
  error?: string;
}) {
  const props = {
    id: name,
    name,
    placeholder,
    required: true,
    'aria-invalid': !!error,
    'aria-describedby': error ? name + '-error' : undefined,
    className:
      'w-full rounded-xl border border-white/20 bg-white/[0.02] px-4 py-3 text-base text-white placeholder:text-slate-400 focus:outline-accent aria-invalid:border-rose-400',
  };
  return (
    <div className="min-w-0">
      <label htmlFor={name} className="mb-1.5 block text-sm text-slate-300">
        {label}
      </label>
      {name === 'message' ? (
        <textarea {...props} rows={5} />
      ) : (
        <input {...props} type={name === 'email' ? 'email' : 'text'} autoComplete={name} />
      )}
      {error && (
        <p id={name + '-error'} className="mt-1 text-sm text-rose-300">
          {error}
        </p>
      )}
    </div>
  );
}
