# CLENQI Auth Email Templates

These responsive, table-based HTML templates use the production CLENQI wordmark:
https://clenqi.pages.dev/branding/clenqi-logo.png

## Supabase Auth template mapping

Open **Supabase Dashboard → Authentication → Email Templates** and paste the matching HTML file into each template's body. Set these subjects:

| Supabase template | Subject |
| --- | --- |
| Confirm signup | Verify your email address · CLENQI |
| Invite user | You’re invited to CLENQI |
| Reset password | Reset your CLENQI password |
| Magic link | Your secure CLENQI sign-in link |
| Change email address | Confirm your new CLENQI email |
| Reauthentication | Your CLENQI verification code |
| Password changed notification | Your CLENQI password was changed |
| Email changed notification | Your CLENQI email address was changed |

The sender display name is configured separately under **Authentication → SMTP Settings → Sender name**. Set it to **CLENQI**; changing template HTML alone does not change the SMTP sender name.

The hosted Supabase connector available to this repository can inspect project/database state but does not expose the hosted Auth Email Templates / SMTP configuration write operation. These files are therefore prepared and published for the dashboard's template editor; do not claim the hosted Auth settings have been changed until those settings are saved there.

## Variables
Supabase template variables such as `{{ .ConfirmationURL }}`, `{{ .Token }}`, `{{ .Email }}`, `{{ .NewEmail }}`, and `{{ .OldEmail }}` are retained in the appropriate templates.
