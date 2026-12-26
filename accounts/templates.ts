import Mustache from "mustache";

const messages = {
  verify: {
    subject: "Verify your Literalo email",
    body: "Confirm this address to finish registering and open your workspace. This link expires in one hour.",
    action: "Verify email",
  },
  created: {
    subject: "Your Literalo account was created",
    body: "Your account has been created. If you registered with a password, verify your address before signing in.",
    action: "",
  },
  reset: {
    subject: "Reset your Literalo password",
    body: "Choose a new password using the link below. The link expires in 30 minutes and can be used once. If you did not request a reset, ignore this email.",
    action: "Reset password",
  },
  updated: {
    subject: "Your Literalo password was updated",
    body: "Your password has changed. If you did not make this change, request a password reset immediately and review the passkeys on your account.",
    action: "",
  },
};
export type MailKind = keyof typeof messages;
const html = `<!doctype html><html lang="en"><body style="background:#f4f7f6;color:#18332f;font:16px/1.6 Arial,sans-serif;padding:24px">
<main style="max-width:520px;margin:auto;background:white;border-radius:16px;padding:32px">
<strong style="color:#076658">Literalo</strong><h1 style="font-size:23px">{{subject}}</h1>
<p>Hello {{name}},</p><p>{{body}}</p>
{{#url}}<p><a style="display:inline-block;background:#086658;color:white;padding:12px 20px;border-radius:8px;text-decoration:none" href="{{url}}">{{action}}</a></p>
<p style="word-break:break-all;font-size:13px">{{url}}</p>{{/url}}
<hr><small>Account security · Literalo</small></main></body></html>`;
const text = `{{subject}}

Hello {{{name}}},

{{body}}
{{#url}}
{{action}}
{{{url}}}
{{/url}}
Literalo`;
export function renderMail(kind: MailKind, name: string, url: string | null) {
  const data = { ...messages[kind], name, url };
  return {
    subject: data.subject,
    html: Mustache.render(html, data),
    text: Mustache.render(text, data),
  };
}
