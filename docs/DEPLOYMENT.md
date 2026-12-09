# Deploy Gather on free plans

The deployment uses a Render Free web service, Supabase Free PostgreSQL and Storage, and Brevo transactional email. The repository includes a Render Blueprint. Docker Compose and Mailpit remain available for local testing.

## 1. Push this version to GitHub

If you downloaded the deployment bundle, open PowerShell in your Downloads folder.

```powershell
git clone -b main .\Gather_Deploy.bundle gather-deploy
cd .\gather-deploy
```

Create an empty GitHub repository named `gather`. If you already have a Gather repository with changes you want to keep, integrate this bundle's commits into your existing clone before pushing. For a new repo, replace `YOUR_USERNAME` and push.

```powershell
git remote set-url origin https://github.com/YOUR_USERNAME/gather.git
git push -u origin main
```

Check that GitHub shows `render.yaml` and `Dockerfile` in the repository root.

## 2. Set up Supabase

1. Create a **Free** project in the [Supabase dashboard](https://supabase.com/dashboard). Save the database password you set.
2. Click **Connect**, select **Session pooler**, and copy the PostgreSQL connection string. Use port `5432`, replace the password placeholder, and append `?sslmode=require` if there is no existing query string. If there is already a query string, add `&sslmode=require` unless the URL already sets an SSL mode. URL-encode reserved characters in the password. This value is `DATABASE_URL`.
3. Copy the project URL for `SUPABASE_URL` and a server-side **Secret key** for `SUPABASE_SECRET_KEY`. Put these in Render's environment settings.
4. In **Storage**, create a **private** bucket named `gather-media`. Keep its upload limit at or above the app's 3 MB limit. Gather serves images at its existing `/media/…` URLs, so the browser never receives the Supabase key.

The app runs its migrations when it starts. The migration enables row-level security on the Gather tables for access paths other than the owning database role.

## 3. Set up confirmation email

1. In [Brevo](https://app.brevo.com/), configure and verify the sender you plan to use. Follow Brevo's sending-domain authentication instructions if needed.
2. Create an API key and enter it in Render as `BREVO_API_KEY`. Enter the sender email as `BREVO_FROM_EMAIL`.

The website URL uses Render's free subdomain. Sender authentication is a separate requirement. Keep Brevo credentials, the database URI, and the Supabase secret out of GitHub and chat.

## 4. Deploy on Render

1. Sign in to the [Render dashboard](https://dashboard.render.com/).
2. Create a **Blueprint**, connect the GitHub repository, and select its `main` branch.
3. Confirm the plan shows one **Free** web service, named `gather-events` by default.
4. Enter the five values from Supabase and Brevo.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Supabase Session pooler URI with SSL |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SECRET_KEY` | Supabase server-side Secret key |
| `BREVO_API_KEY` | Brevo API key |
| `BREVO_FROM_EMAIL` | Configured Brevo sender email |

5. Deploy. Render builds the existing Dockerfile and checks `/api/health`. Open the resulting `onrender.com` URL. The default demo account is disabled on the public deployment. Use **Create an account** to sign up.

## 5. Verify the live deployment

1. Open the live URL and create an organization. Upload a logo or event banner.
2. Create a test event, add a ticket category, and publish it.
3. Open the public link in a private window and submit a registration with an email address you control. Confirm that the receipt and email contain the same registration ID.
4. Find the new entry in the organizer dashboard and export it as CSV.
5. Trigger a Render redeploy and confirm the uploaded image, event, and test registration still appear.

Render Free can take about a minute to wake after 15 minutes of inactivity. Supabase can pause an inactive Free project after roughly a week. Check the live URL before sending it to reviewers. The hosted source keeps local SMTP support, so running the original Docker Compose setup still gives you a working test inbox at `http://localhost:8025`.

## Enable the platform admin on Render

Add `ADMIN_EMAIL` and `ADMIN_PASSWORD` in Render's **Environment** settings, then deploy. The password must be 14–128 characters and the email must differ from any organizer's email. Open `/admin/login` after the service starts. The app creates the admin account on startup. You can rotate its password by changing the environment value and redeploying. Leave the credentials in your hosting environment.

On Render, Gather uses `RENDER_EXTERNAL_URL` for ticket links in email. You can set `PUBLIC_ORIGIN` explicitly if you use a custom domain. The new migration runs at startup and preserves existing organizers, events, and registrations.

### Supabase TLS certificate

If the pooler connection fails with `SELF_SIGNED_CERT_IN_CHAIN`, download the project's CA certificate from Supabase Database Settings. In Render, add it as a Secret File named `supabase-ca.crt`. In `DATABASE_URL`, use `sslmode=verify-full&sslrootcert=/etc/secrets/supabase-ca.crt` as the query string. Save and redeploy.

## Provider references

- [Render Blueprint reference](https://render.com/docs/blueprint-spec) and [free service limits](https://render.com/docs/free)
- [Supabase PostgreSQL connection options](https://supabase.com/docs/guides/database/connecting-to-postgres) and [Storage buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals)
- [Brevo transactional email](https://developers.brevo.com/docs/send-a-transactional-email) and [domain authentication](https://help.brevo.com/hc/en-us/articles/12163873383186-Authenticate-your-domain-with-Brevo-Brevo-code-DKIM-DMARC)
