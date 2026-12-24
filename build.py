"""Make the hosted index.html from the app page that lives in Claude.

Usage: python3 build.py app.html index.html
The app itself is not changed: this adds config.js + store.js and swaps a few Claude-only sentences.
(Organization sign-in, codes and the first page live in store.js.)
"""
import sys

src, out = sys.argv[1], sys.argv[2]
s = open(src, encoding='utf-8').read()
# The Portuguese word list (<script id="i18n">) holds both wordings as keys: leave it out of the swaps below.
i18n_a = s.find('<script id="i18n">'); i18n_b = s.find('</script>', i18n_a) + len('</script>') if i18n_a >= 0 else -1
i18n = s[i18n_a:i18n_b] if i18n_a >= 0 else ''
if i18n: s = s[:i18n_a] + '<!--I18N-->' + s[i18n_b:]

SITE = 'https://umbra-productions-development.github.io/Tenno-Runway/'
TITLE = 'Tenno Runway: fashion contests in your dojo'
ABOUT = 'Sign up, get called on stage, vote for the looks you love and see who wins, live.'

EDITS = [
    ('<meta name="viewport" content="width=device-width, initial-scale=1">',
     '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
     '<link rel="manifest" href="manifest.webmanifest">\n<meta name="theme-color" content="#0b1f22">\n<link rel="icon" href="icons/icon-192.png">\n<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">\n<meta name="apple-mobile-web-app-title" content="Runway">\n'
     # what Discord and others show for a link to the site. The picture needs a full address, so change SITE if the site moves.
     f'<meta name="description" content="{ABOUT}">\n<meta property="og:type" content="website">\n<meta property="og:site_name" content="Tenno Runway">\n<meta property="og:title" content="{TITLE}">\n<meta property="og:description" content="{ABOUT}">\n<meta property="og:url" content="{SITE}">\n<meta property="og:image" content="{SITE}icons/preview.png">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="A runway with a star above it, and the words Tenno Runway">\n<meta name="twitter:card" content="summary_large_image">\n'
     '<script src="config.js"></script>\n<script src="store.js"></script>'),
    ('share the page with them with at least Contributor access.',
     'send them their access code. They type it on the first page of this site.'),
    ("'Open the Tenno Runway app, go to **My role** and enter your code.",
     "'Open '+location.href.split('#')[0]+' and type your code on the first page."),
    ("status('Not saving: sign in to claude.ai to keep your contest.')",
     "status('Not saving: open the app from its start page.')"),
    ("Your own code: <code>${codeOk(e.orgCode)?esc(fmtCode(e.orgCode)):'make codes first'}</code>. Keep it: you need it to get back in on another device.",
     "On another device, sign in with your organization name and password."),
    ("""<p class="muted">Use a normal browser window. An OBS Browser Source isn't signed in to Claude, so it can't load the live data.</p>
    <ol>
      <li>On the streaming PC, open this app in its own browser window, signed in, and open <a href="#overlay">Stream overlay</a>.</li>
      <li>Size the window to your stream canvas, for example 1920 x 1080.</li>
      <li>In OBS, add a <b>Window Capture</b> source and pick that window. If it shows black, set Capture Method to <i>Windows 10 (1903 and up)</i>.</li>
      <li>Right-click the source, open <b>Filters</b>, add <b>Chroma Key</b> and set Key Color Type to <i>Green</i>.</li>
      <li>Keep the window open behind others but not minimized, or the capture stops.</li>
    </ol>""",
     """<p class="muted">Use an OBS Browser Source with the overlay link below. The link can only show the overlay: it can't change anything.</p>
    <div id="wfObs"></div>
    <ol>
      <li>Pick the event in the top bar and who the overlay is for, then press <b>Copy</b> on the overlay link. Each event has its own link.</li>
      <li>In OBS, press <b>+</b> under Sources and pick <b>Browser</b>. Paste the link as the URL, and set Width 1920 and Height 1080.</li>
      <li>Drag the source above your game capture in the list. If it doesn't fill the screen, right-click it &gt; Transform &gt; <b>Fit to screen</b>. The background is already see-through.</li>
      <li>If it looks frozen or out of date, open the source's Properties and press <b>Refresh cache of current page</b>.</li>
      <li>If the link ever leaks, press <b>New link</b>: the old one stops working, so paste the new one in OBS.</li>
    </ol>"""),
    ("Overlay window is open, signed in and showing in OBS", "Overlay Browser Source shows the right event in OBS"),
    ("Codes help people find their role; they aren't passwords.",
     "On this site each code is that person's key, so send it only to them.", 2),   # access codes tip, with and without codes
]
for a, b, *want in EDITS:
    n = s.count(a)
    if n != (want[0] if want else 1):
        sys.exit(f'build.py: expected {want[0] if want else 1} match, found {n}: {a[:70]}...  (the app changed: update EDITS)')
    s = s.replace(a, b)

if i18n: s = s.replace('<!--I18N-->', i18n, 1)
open(out, 'w', encoding='utf-8').write(s)
print('wrote', out)
