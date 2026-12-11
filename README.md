# AY Security website + management system

- `public/` – the public site (aysecurityny.com)
  - `/admin` – office: leads, clients, tickets, quotes, invoices, products, inventory, camera monitoring, technicians, reviews,
    job briefing (instructions, step checklist, equipment list), daily schedule per technician (route + WhatsApp), warehouse prep,
    technician map + live status, timesheet (travel / on-site time), stock per location (warehouse + each technician vehicle), client job report
  - `/tech` – technician app (jobs, instructions, checklist, Waze/Google navigation, today's route, "arrived", photos, install stage, stock out);
    technicians marked as storekeeper also get the equipment-prep screen (hand-over takes items out of stock)
  - `/portal` – client area (system status, service requests, quotes, invoices, reviews)
  - `/pay` – invoice page with card payment
- `netlify/functions/api.mjs` – the API (data in Netlify Blobs)
- `netlify/functions/monitor.mjs` – checks client recorders every 10 minutes
- `netlify/lib/core.mjs` – shared code

Netlify environment variables:
- `ADMIN_PASSWORD` – password for /admin
- `ADMIN_SECRET` – any long random text
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` – card payments (webhook URL: /api/stripe-webhook,
  events: checkout.session.completed, customer.subscription.deleted, invoice.payment_failed)
