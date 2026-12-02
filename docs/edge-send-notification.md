# Edge function: `send-notification`

Deploy a Supabase Edge Function named `send-notification` and set secrets:

- `RESEND_API_KEY` (email)
- `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_WHATSAPP_FROM` (WhatsApp)

Minimal handler body the app posts:

```json
{
  "channel": "email" | "whatsapp",
  "to": "recipient",
  "subject": "optional",
  "body": "message",
  "alertType": "low_stock"
}
```

Until the function exists, live mode queues rows in `outbound_messages` with `status = queued` for a worker to pick up.
