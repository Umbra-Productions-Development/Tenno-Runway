# Fashion contest wardrobe (hosted)

A static web app for running a Warframe fashion contest event. No accounts and no game integration.

- `index.html` is the app.
- `store.js` saves each event to a Supabase database, polling every few seconds.
- `config.js` holds the Supabase project URL and publishable key (both are meant to be public).
- `supabase-setup.sql` creates the database part. Run it once in the Supabase SQL Editor.

Each event has its own private link (`?e=` plus a long code). Anyone with the link can open that event,
so share it only with judges and crew. Event data is deleted 7 days after its last change, or right away
when the organizer ends the event. Starting a new event needs the host password set in the SQL.
