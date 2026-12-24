import { existsSync } from 'node:fs';
import { EmailTemplate } from 'src/common/constants/enums/enums';
import {
  EmailPayload,
  EmailUser,
} from 'src/common/constants/interfaces/interface';
import { ConfigService } from 'src/config/config.service';
import { EmailService } from './email.service';

// The fields of the nodemailer message these tests read
interface SentMail {
  html: string;
  text: string;
  attachments: { cid: string; path: string }[];
}

// Renders the real template and returns the message instead of sending it
async function render(
  template: EmailTemplate,
  user: Partial<EmailUser> = {},
  payload?: EmailPayload,
  config: Record<string, string> = {
    API_HOSTED_URL: 'https://api.example.com',
  },
): Promise<SentMail> {
  const service = new EmailService({
    get: (key: string) => config[key] ?? '',
  } as unknown as ConfigService);
  const sent: SentMail[] = [];
  jest.spyOn(service, 'newTransport').mockReturnValue({
    sendMail: (mail: SentMail) => Promise.resolve(sent.push(mail)),
  } as never);

  await service.sendEmail(
    template,
    { email: 'player@example.com', ...user },
    payload,
  );

  return sent[0];
}

const code = { code: '435121', minutes: 10 };

describe('EmailService templates', () => {
  it.each([
    [EmailTemplate.SEND_OTP, code],
    [EmailTemplate.FORGOT_PASSWORD, code],
    [EmailTemplate.RESET_PASSWORD, undefined],
  ])('%s carries the logo inside the message', async (template, payload) => {
    const { html, attachments } = await render(template, {}, payload);

    expect(html).toContain('src="cid:logo"');
    expect(attachments).toHaveLength(1);
    expect(attachments[0].cid).toBe('logo');
    expect(existsSync(attachments[0].path)).toBe(true);
  });

  it.each([EmailTemplate.SEND_OTP, EmailTemplate.FORGOT_PASSWORD])(
    '%s shows the code as one unbroken number with its lifetime',
    async (template) => {
      const { html, text } = await render(
        template,
        {},
        { code: '435121', minutes: 7 },
      );

      expect(html.replace(/<[^>]+>/g, '')).toContain('435121');
      expect(text).toMatch(/\b435121\b/);
      expect(text).toContain('Expires in 7 minutes');
    },
  );

  it('leaves the expiry line out when the lifetime is unknown', async () => {
    const { text } = await render(
      EmailTemplate.SEND_OTP,
      {},
      { code: '435121' },
    );

    expect(text).not.toContain('Expires');
  });

  it('keeps image references out of the plain-text part', async () => {
    const { text } = await render(EmailTemplate.SEND_OTP, {}, code);

    expect(text).not.toContain('cid:');
  });

  it('greets by first name, escaped, or with "there" when it is unknown', async () => {
    const named = await render(
      EmailTemplate.RESET_PASSWORD,
      { firstName: '<b>Sara</b>' },
      undefined,
    );
    const unnamed = await render(EmailTemplate.RESET_PASSWORD);

    expect(named.html).toContain('Hi &lt;b&gt;Sara&lt;/b&gt;,');
    expect(unnamed.html).toContain('Hi there,');
  });

  it('loads the artwork from the hosted API, with or without a trailing slash', async () => {
    for (const url of ['https://api.example.com', 'https://api.example.com/']) {
      const { html } = await render(EmailTemplate.SEND_OTP, {}, code, {
        API_HOSTED_URL: url,
      });

      expect(html).toContain(
        'background="https://api.example.com/email/felt.png"',
      );
    }
  });

  it('falls back to plain green when the hosted URL is not configured', async () => {
    const { html } = await render(EmailTemplate.SEND_OTP, {}, code, {});

    expect(html).not.toContain('background="');
    expect(html).toContain('bgcolor="#143428"');
  });

  // Gmail drops the whole style attribute or <style> block that contains url()
  it('has no url() in its CSS', async () => {
    const { html } = await render(EmailTemplate.SEND_OTP, {}, code);

    expect(html).not.toMatch(/url\(/i);
  });
});
