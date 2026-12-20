# Tenno Runway (hosted)

A static web app for running Warframe fashion contests. No accounts and no game integration.

- `index.html` is the app.
- `store.js` keeps each organization in a Supabase database, polling every few seconds. It also draws the first page.
- `config.js` holds the Supabase project URL and publishable key (both are meant to be public).
- `supabase-setup.sql` creates the database part. Run it in the Supabase SQL Editor (again after each update).

How people get in:
- Organizers press "Start an organization" on the first page and choose a name and a password. An organization holds any number of events.
  On another device they use "Sign in" with the same name and password. The password is stored only as a hash and can't be recovered.
- Judges, staff and contestants type the access code the organizer made for them (My role > Make access codes), like `JDG-7K2M-Q9XR`.
  The first 3 letters only show the role (JDG judge, STF staff, CNT contestant); the other 8 characters are random (40 bits).
  The server decides the role from the stored code, hides everyone else's codes from non-organizers, and a removed person's code stops working at once.
- Limits: 20 wrong codes or 10 wrong passwords per 10 minutes per connection, 3 new organizations a day per connection,
  200 organizations in all. An organization is deleted 30 days after its last change, or right away when an organizer deletes it.
- Stream setup (organizers) shows a read-only overlay link for an OBS Browser Source (`?view=...#overlay-clear`). It can't change anything, and New link cancels the old one.
- Page access per role is applied by the app, not by the database.
