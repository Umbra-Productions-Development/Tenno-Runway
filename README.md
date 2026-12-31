# Tenno Runway (hosted)

A static web app for running Warframe fashion contests. No accounts and no game integration.

- `index.html` is the app.
- `store.js` keeps each organization in a Supabase database, polling every few seconds. It also draws the first page.
- `config.js` holds the Supabase project URL and publishable key (both are meant to be public).
- Short code to watch: the viewers' link also has a code like `RUN-4K2M`, typed on the first page. It opens the same read-only page and stops when the link is turned off.
- Link previews: `build.py` writes the site address, title and `icons/preview.png` into the page. If you move the site, change `SITE` in `build.py` and build again.
- A surprise theme stays in the database until the host reveals it: contestants, judges, crew and viewers only receive "Surprise theme" and free or paid. Hosts and co-hosts see it.
- Rule breaks are decided by the host or by crew with the Rules job, never by a judge or by someone who judges or enters that category.
- A finished event (Wrap up > Finish the event) is read-only in the database too, except for hosts, who can tick prizes and open it again.
- `manifest.webmanifest` and `icons/` are the home screen app.
- `supabase-setup.sql` creates the database part. Run it in the Supabase SQL Editor (again after each update; events are kept).
  To start with an empty database, follow the "TO START CLEAN" line near its top.

How people get in:
- Hosts press "Start an organization" on the first page and choose a name and a password. An organization holds any number of events.
  On another device they use "Sign in" with the same name and password. The password is stored only as a hash.
- Recovery code: shown once when an organization starts (existing ones make theirs under My role > Password). "Forgot the password?" on the first page
  takes it and sets a new password; it works once and a new one is shown. Hosts can also change the password there and sign out other devices.
- Judges, crew and contestants type the access code the host made for them (My role > Make access codes), like `JDG-7K2M-Q9XR`.
  The first 3 letters only show the role (JDG judge, STF crew, CNT contestant); the other 8 characters are random (40 bits).
  The server decides the role from the stored code, hides everyone else's codes from everyone but hosts, and a removed person's code stops working at once
  (their screen says "Your role was removed").
- Limits: 20 wrong codes or 10 wrong passwords per 10 minutes per connection, and 200 organizations in all.
  An organization is deleted 30 days after its last change, or right away when a host deletes it (the X next to it under My role > On this device).
- The start page (join with a code, sign in, or start an organization) lives at `#welcome`. The bare site address goes there when the device has no organization or code yet, otherwise straight to the app.
  Clicking "Tenno Runway" in the top bar opens it; Back to the app, Esc or the browser's Back return to the page you were on. Changing the language keeps the page.
- Each browser tab has its own access: open the start page in a new tab (Ctrl + click, or the middle button on "Tenno Runway"; on a phone, long press on Start page in the `···` menu) and use another code there;
  the first tab doesn't change. A reload or a duplicated tab keeps that tab's access, and page links opened in a new tab keep it too. A new tab on the plain site address opens with the access picked last.
  Removing an access from the device signs it out in every tab of that browser.
- Settings (bottom of the side menu, the `···` menu on phones, the gear on the viewers' link) keeps language, theme and colors on that device only (`tr-lang`, `tr-theme`, `tr-palette`). The start page and the sign-up page keep their own EN | PT switch.
- Stream setup (hosts) shows a read-only overlay link for an OBS Browser Source (`?view=...#overlay-clear`). It can't change anything, and New link cancels the old one.
  "Overlay for" above the link adds one card for a role (`&for=j` judges, `p` contestants, `cam` camera, `que` queue helper, `ush` usher), so each OBS source can show a different role.
  The link also carries the language (`&lang=pt` or `en`): the overlay in OBS uses the language the page had when the link was copied.
- One person, one code: everyone in an event with the same in-game name is one person (for example a judge who also runs camera).
  Their code opens all their roles; its 3 letters show the main one (judge, then crew, then contestant). Nobody judges a category they enter.
- Permissions per person (pencil next to their name on People): Check-in, Times and phases, People, Run the show, Categories and item rules, Co-host.
  Each one is never (red), role default (grey) or always (green). Red wins over the person's roles, in the database too (re-run `supabase-setup.sql`, version 7). Co-host includes the others
  (everything the host can do, codes included, except deleting the organization).
- The database checks every save, not only the app: each code can change only what its roles' pages (My role > What each role sees)
  and its permissions allow. A judge saves only their own scores, never in a locked category or one they enter.
  Nobody changes their own roles or names. Hosts and co-hosts see the codes and the Audit log; others don't.
- Check-in: contestants check themselves in under My role; ushers and queue helpers (unless Check-in is red for them) and anyone with the Check-in power
  can mark people Here. From Twitch chat, `!here` checks in the chatter: contestant, judge or crew (Twitch name = in-game name) and mods can type `!checkin Name`:
  Stream setup > Streamer.bot has a ready-made C# code with the event's private check-in key (New key cancels the old one).
  The database checks this too (wf_checkin_key, wf_checkin, column wf_rooms.chk): re-run `supabase-setup.sql` after this update.
- Viewers' link (Audience screen > Viewers' link, host and co-hosts): `?show=...` opens only the Audience screen of one event. No code, read-only, and it can be turned off.
- Who receives what is decided by the database, not by the page: contestants, viewers and the overlay get averages only; a judge gets the others' scores
  once a category is locked (or when Event > Place and timings opens them); notes reach the contestant with the final results, without the judge's name.
- Two people can run the show: each save says which copy it was made from, and the database refuses one made from an older copy, so the app joins both changes.
  In automatic mode another host or co-host device carries on when the one running the show goes quiet for about 15 seconds.
- Sign-up link (People > Sign-up link, host and co-hosts): `?join=...` opens a small page where contestants type their in-game name and pick categories.
  Nothing shows to others until the host accepts; then that phone gets its own access code by itself. Sign-ups close when the show starts, at a set time, or when turned off;
  places per category are optional (full ones have a waiting list). 30 sign-ups per hour per connection. Access codes keep working as before.
- Audience votes (Event > Audience votes): viewers rate looks from 0 to 10 and pick one favourite, on the Audience screen or in the Twitch chat with `!vote 8.5` and `!favourite A3`
  (ready-made C# code in Stream setup > Streamer.bot, with the same private key as check-in). One vote per chat user, or per device on the viewers' link.
  It gives two extra winners and never touches the judges' scores.
- Categories are shared by every event of the organization, and new events start with all of them. An event can keep its own version, or have a category only it uses
  (stored in the event itself, `event.own`); the database scores each event with its own version.
- When a judge has to leave, finished and locked categories keep their scores. In an unfinished one they stop counting, for everyone and in the database too (`run.left`, `run.jx`, `run.panel`).
- Viewers get no scores for the last 3 looks (Event > Place and timings > Viewers see the scores), and no audience average reaches a judge before the category is locked.
- Prizes, event rules and what happens with a tie are part of the event (`event.rules`, `event.awards`, `event.tie`), so people see them before they sign up. The tie rule locks when the show starts.
- A judge can sit one look out; the database leaves them out of that average. Award votes and tie picks are only seen by the host and by who made them until the host settles them.
- Places never skip: a shared 2nd place is followed by a 3rd.
- Without connection, votes and scores wait on the device and are sent later. The database refuses what was closed or locked in the meantime.
- Practice show (New event > Practice show): made-up people and judges that score by themselves. Delete practice removes everything it made.
- Backup: Results > Export > Backup saves an event as a file; New event > From a backup adds it back as a new event, without access codes.
- `manifest.webmanifest` and `icons/` let phones keep the app on the home screen. The app needs a connection to open; what you do while it drops is kept and sent later.

After an update: publish the site files first, then run `supabase-setup.sql` in Supabase. The new site also works on the older database, with the new parts off.

## Files

- `src/app.html` is the source of the app; `python build.py src/app.html index.html` makes `index.html`. Never edit `index.html` by hand.
- `tests/` plays the show before an update, with the real `supabase-setup.sql` in a throwaway database on your own computer. It never touches the live one.
  Needs Node.js and Chrome or Edge, and `supabase-setup.sql` next to `index.html`. In `tests`: `npm install` once, then `npm test` (about five minutes), or `npm test -- db` for one part.
