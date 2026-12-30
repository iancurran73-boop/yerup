# Yer Up

Song requests for karaoke nights and pub DJ nights. Singers scan a QR code and ask from their own phone.
The host accepts or declines in a tap, and everyone sees their place in the list.

## What is in here

| Folder | What |
|---|---|
| `server/` | The server: accounts, sign-in by emailed link, nights, requests, fair rotation, song lists, Stripe, admin |
| `client/src/site/` | The marketing page (`Home.tsx`, built on the Construct "Rota" template in `Rota.tsx`), privacy and terms (`Legal.tsx`) |
| `client/src/singer/` | The page a singer sees at `yerup.co.uk/<name>` |
| `client/src/portal/` | Sign-up, sign-in and the presenter or pub portal: live desk, song list, gigs, QR code, settings, billing |
| `client/src/admin/` | Your admin at `/admin`: accounts, activity, and the studio where a pub's own look is designed |
| `deploy/` | Short runbook for the Hetzner server, the system service file, the Nginx file, and the copy, build and backup scripts |
| `test/` | Unit tests, API tests and browser tests |

## Run it on your Mac

    npm install
    npm run dev

Open http://localhost:5173. With no `.env` file it keeps a small database in `./data`, billing is off,
and sign-in links are printed in the terminal where you ran `npm run dev`.

To use /admin on your Mac, make a `.env` file with one line: `ADMIN_EMAILS=you@example.com`.

## Tests

    npm test              # rotation rules, Stripe events and 45 API checks
    sh test/e2e.sh        # a whole night and the admin, clicked through in a real browser (needs Python and Playwright)

## Put it live

Follow `deploy/DEPLOY.md`.

## Prices, in one place

- `server/core.ts`, `PRICE`: what the portal and admin display.
- Stripe: what is actually charged. The two must match.
- `client/src/site/Rota.tsx`, `plans`: the marketing page.
- `client/src/site/Legal.tsx`: the terms.

## The marketing page's pictures

The page uses three pictures from the design library. `sh scripts/get-pictures.sh` copies them into
`client/public/rota/` so your site serves them itself. Until you run it, they load from the library's website.

## How the pages are served

- `npm run build` also writes the marketing page, privacy and terms as finished HTML in `dist/pages` (`client/src/prerender.tsx`), so search engines can read them without running a script.
- `server/pages.ts` holds each page's title, description and link preview, answers 404 for an address nobody has, and compresses the site's files.
- The link preview picture is `client/public/share.png`, made from `scripts/share-card.html`.
- Added a public page? Add it to `FIXED` in `server/pages.ts` and to `client/public/sitemap.xml`.
- The marketing page has three layouts, all in `client/src/site/Rota.tsx`: phone (under 620px), tablet (620 to 1099px) and desktop.

## A pub's own look (£100 once)

1. The pub pays from Plan and billing in its portal. You get an email and /admin shows "Branding paid, design needed".
2. In /admin choose "Their look" for that pub: colours, typefaces, corners, the style of the sign, a texture, a line of text and their logo.
   The studio warns if a colour pair is hard to read.
3. Switch "Branded page live" on. "Powered by Yer Up" stays at the foot of their page.

If a pub pays you another way, switch "Branding fee paid" on by hand.

## Later additions

- **Pub screen**: `yerup.co.uk/<name>/screen` shows who is singing, who is next and the QR code. Open it on the pub TV. The link is in the portal's side menu.
- **"You're next" alerts**: the singer's phone buzzes, sounds and stays awake while their page is open. On Android they can also allow an alert that arrives with the phone locked. An iPhone only allows that for a page added to the Home Screen, so most iPhone singers get the open-page alert.
- **Past nights**: when a night ends, its numbers are emailed to everyone on the account and kept under Past nights. No singer names are kept.
- **Trends**: a dashboard in the portal for the last finished night, 7 days, 30 days and 12 months: singers, requests, songs sung and nights, a chart of singers per day or month, and the ten most asked-for songs and artists. "All of Yer Up" shows the same top tens across every account, but only once three accounts have nights in the period. The admin's Activity page shows them with no such limit.
  - When a night ends, `saveSongCounts` writes one row per song to `song_counts` (title, artist, times asked, times sung). Titles are matched by `songKey`: case, accents, punctuation and a bracketed note are ignored. Two different songs with the same title are counted as one.
  - Singers are added up night by night, so a regular counts once for each night they sing.
  - Nights that ended before this was added are counted from the five songs kept in their report (`backfillSongCounts`, run at start-up).
  - **Make a post** draws a 1080 by 1350 picture in the browser (`client/src/portal/postCard.ts`) for the top ten songs, the top ten artists or the numbers, with a caption to copy. Nothing is uploaded.
  - `PORT=3996 npx tsx test/demo-trends.ts` starts a throwaway server with a year of made-up nights to look at the page (sign in as kaz@example.com).
- **Asked for, and you did not have it**: each "Do not have it" decline counts the song on the Song list tab.
- **Who can sign in**: up to ten people per account, added by email under Settings.
- **Get a free month**: each account has a referral link under Plan and billing. The referrer is credited the first time the referred account pays.
- **Dedications**: a short message with a request, shown only to the host. Switch it off under Settings.
- **A full night**: when opening, the host gives the show's start and finish. `capacity()` in `server/core.ts` works out how many more singers fit: minutes left to the finish, plus the few minutes the show may run over (5 by default), divided by minutes per song (4 by default). Everyone still to sing counts: waiting for an answer, in the list, or at the mic. When that many are in, a new request is refused with the account's "list is full" message, the singer page shows a FULL sign in place of the form, and the pub screen says the list is full. People already in keep their place. The list reopens by itself if someone drops out. On the desk the host sees "Room for N more" or "List full", and can press "Let more in" for the rest of the night. Minutes per song, the minutes over, the message and the on/off switch are under Settings. With no finish time the list never closes by itself. Times are read as UK time.
- **The cast (mascots)**: an account can pick one character under Settings, or none (the default). It then shows on the singer page (top right, changing pose when you are next or have just sung), the share card, the Trends posts and the pub screen, and the whole cast is on the marketing page.
  - The drawings are our own SVGs in `client/src/mascots/<id>/` (`idle`, `yer-up`, `cheer`, `icon`), with names and stories in `client/src/mascots/cast.json`. To add a character, add a folder and an entry; nothing else changes.
  - Every drawing uses `#15130F` for the body and `#FFFDF6` for the face, so `tint()` in `client/src/lib/mascots.tsx` can swap them for a pub's own colours. Keep to those two plus the accents.
  - Each SVG is loaded only when a page needs it.
  - Fixed placements, whatever an account has chosen: Clack beside the marketing headline, on the sign-in and sign-up cards, and in the film; Watts by the pricing heading; the whole cast in the closing scene; Pipes on the singer side's "Nothing at this address" page.
- **Film reminder**: the singer who is next sees "Want it on film? Get a friend filming before you go up." The same words go in their phone alert. Yer Up records nothing.
- **Share card**: after a song is marked done, the singer's page offers a 1080 by 1350 picture, "I sang [song] at [place]", in the account's colour or the pub's own look. It is drawn in the singer's browser (`client/src/singer/shareCard.ts`) and never uploaded. Share uses the phone's share sheet where the browser offers it; otherwise the picture is saved. One switch under Settings turns both off.

## Added after the review through other people's eyes

- **New requests make a sound** on the desk and show as a count in the tab's title. "Sound on / Sound off" sits at the top of the desk and is remembered on that computer.
- **Undo**: calling the next singer, removing someone or declining a request can be put back for one minute, from a bar at the top of the desk.
- **The same song twice**: a new request is flagged when the song is already in the list, has already been sung tonight, or is waiting from someone else.
- **Practice night**: "Open a practice night" on the closed desk. Made-up singers ask for songs; nothing is counted, nothing goes to Trends or the wanted list, no email is sent, and it is wiped when ended.
- **Lost signal**: the singer page and the desk both say when they have dropped off, and catch up by themselves.
- **Honest alert wording**: where a phone cannot be alerted with the page closed (every iPhone), the singer is told to keep the page open and listen for their name.
- **Sign-ins last 60 days from the last use**, and the admin can make a one-use sign-in link for a host whose email has not arrived (see `deploy/DEPLOY.md`).
- **The marketing page shows the real desk, a real singer's phone and the real pub screen.** Rebuild those three pictures after a change to how they look: `sh scripts/marketing-shots.sh`. It also lists everything included, shows one price and one add-on, answers the common questions and gives a contact address.
- **Disco and mixed nights**: when opening a night the host picks Karaoke, Disco requests or Both. A disco request is a song to play, with an optional dedication only the host sees. The guest sees SENT, then SOON (coming up), then NOW when the host taps "Playing now"; there is no numbered place and the host plays them in any order. On a mixed night the guest chooses "I want to sing" or "Just play it", and the desk keeps a singer list and a list to play. The pub screen shows Now playing and Coming up on a disco night.
- **Free prize draw**: Settings, "Prize draw", with an optional prize to show. Every song sung tonight is one entry, so more songs mean more chances (on a disco night, every song played). "Draw a winner" on the desk picks one with the server's secure random number; the winner's phone and the pub screen say so for three minutes, and "Draw again" picks someone who has not won. The bar sets its own terms under Settings: one entry a song or one each, the most entries one person can have, when the draw is, whether singers are told beforehand, whether someone can win twice in a night, and whether songs played on request count on a mixed night. Entry is only ever by singing, never by paying: keep it that way, or it stops being a free draw. The winner's name is deleted with the rest when the night ends.
- **Backups off the server** and **an uptime check**: both in `deploy/DEPLOY.md`. Both need you to do something once.

## Posters, table cards and beer mats

Every subscriber designs their own print in the portal's QR code tab: headline, message, colour, and for presenters the venue.
Three sizes: an A4 poster, four table cards on A4, and four 94 mm beer mats on A4. The code always prints black on white.

## Selling printed beer mats

Hidden until you switch it on. To switch it on, create a one-off price in Stripe and set three lines in `.env`:
`STRIPE_PRICE_BEERMATS`, `BEERMATS_PRICE` (pounds, as shown in the portal) and `BEERMATS_QTY`. The two amounts must match.

The offer then appears as a tick box when someone adds their card at sign-up, and as a button in their QR code tab.
Stripe collects a UK delivery address. You get an email, and the order appears in /admin under Activity, where you mark it as sent.
For the artwork, use "Open their portal" on the order, then QR code, Beer mats, Print, Save as PDF.

Check your printing cost first. Quotes found in December 2026 for 500 full-colour 94 mm mats were well above £35.

## Adding accounts yourself

/admin, Accounts, "Add an account": a pub or presenter with free access for 30 days, 90 days, a year or with no end date, and no card.
They sign in at /login with the email address you entered. Free access ends on its date. "+30 free days" and "No end date" change it later.

## The early bird price

The site, the sign-up page and the terms promise that anyone who joins at the early bird price keeps it for as long as their subscription continues. Every account made while `EARLY_BIRD` is not `off` is marked, and its billing page says so.

To end the offer and raise the price for new sign-ups, in this order:
1. Set `EARLY_BIRD=off` in `/opt/yerup/.env` and restart, so new accounts are no longer marked.
2. In Stripe, make NEW prices for the new amount. Do not edit or archive-and-replace the prices existing subscribers are on: they stay on their old price, which is the promise being kept.
3. Put the new price ids in `STRIPE_PRICE_MONTHLY` and `STRIPE_PRICE_YEARLY`, change `PRICE` in `server/core.ts`, and ask for the early bird wording to be taken off the marketing page, the sign-up page and the pricing answers.

## Before you take money

- `client/src/site/Legal.tsx` holds draft privacy and terms pages. They match how the product works, and no solicitor has read them.
- Check whether you need to pay the ICO data protection fee. The ICO's website has a short self-assessment. Yer Up holds subscribers' email addresses, and singers' names for one night.
- Check the name on the UK trade mark register.

## Security

`sh test/redteam.sh` attacks two throwaway copies of the server (one in developer mode, one set up like the live site) and checks about 75 things an outsider, a singer, a rival account or a member of bar staff might try. Run it after any change to the server.

What it relies on:

- **Sign-in** is by emailed link. The token sits after the `#` in the link, so it is never sent to the server in a web address, never written to access logs, and cannot be used up by a mail scanner opening the link. The sign-in page swaps it for a session, once. Sessions are random, stored hashed, and carried in an `HttpOnly`, `SameSite=Lax`, `Secure` cookie.
- **Live mode** (secure cookies, the cross-site check, https-only header) switches on when `NODE_ENV=production` or `APP_URL` starts with `https://`. A sign-in link is only ever handed back to the page on `localhost` with no email set up.
- **Accounts are separate.** Every portal route works from the signed-in account's id; nothing takes an account id from the browser.
- **The owner** is the first sign-in on an account. Only the owner (or the admin) can add or remove people or reach billing, and the owner cannot be removed. Other logins can run the desk and change settings.
- **Text from outside** goes through `clean()` (no control characters, no angle brackets, cut to length) and every database query uses parameters. Email addresses must be plain (`isEmail`).
- **Limits**: sign-in links, sign-ups, requests per phone and per address, unanswered requests per night (150), live connections per address, and a per-address ceiling on the public pages. They are set high enough for a full pub sharing one wifi address.
- **Headers**: a content security policy that allows only our own scripts, https-only (HSTS) in live mode, no framing by other sites, no content sniffing. Uploaded logos are served with scripts switched off, and an SVG carrying anything but a drawing is refused.
- **Phone alerts** are only sent to the real push services (Google, Apple, Mozilla, Microsoft).
- **Payments**: Stripe's notices are checked against its signature, and each is acted on once.
- The server listens on `127.0.0.1` in live mode, so only Nginx can reach it.

Known limits: the rude-word filter is basic; limits are held in memory, so they reset when the service restarts; there is one admin level; and a determined flood from many addresses needs dealing with at Nginx or the host's firewall, not here.


## Pro and gameshow mode

Pro (£14.99 a month, for a presenter or a venue) adds gameshow mode. People buy it by card at sign-up or under Plan and billing, once `STRIPE_PRICE_PRO` is set. You can also give it by hand in /admin.

- The host opens Gameshow in the portal and switches from presenter mode to gameshow mode. The QR code then opens the quiz instead of song requests, and the TV screen shows the quiz. Switching back restores requests.
- The host picks categories (one per round), the number of rounds, questions a round, seconds to answer, and how many weeks a question rests before it can come back. Teams join on one phone each, answer multiple choice, and the scores keep themselves. Ties are split by speed.
- The right answers are shown at the end, or after each question if the host ticks that box.
- Ending a quiz deletes its teams and answers. Only the note of which questions that account has asked is kept, so they are not repeated.
- The question bank is server/quiz/bank.json. Every question in it has been checked against a source. Picture clues are in client/public/quiz/.
- Yer Up takes no entry money and pays no prizes. The winner is decided by score.

### The other games

In the Gameshow tab the host picks which game the QR code and the TV show: quiz, bingo, music bingo, the wheel, the numbers draw, higher or lower, The Last Box or the horse race.

- Bingo is UK 90-ball. Each game has its own tickets: set the game up, then press Print tickets (strips of six, one strip to a page). The host calls each number, or sets it to call by itself, and the laptop can speak the calls. A ticket is checked by typing its number, such as 12-4. Tickets are worked out from the game, not stored, so ending a game ends its tickets.
- The wheel takes up to 24 items in the host's own words. The host spins it; spins are never sold.
- The numbers draw picks so many numbers from so many, shown one ball at a time. Yer Up only draws numbers. It does not sell tickets or hold money.
- Music bingo: the host pastes 30 to 100 songs (or draws them from the imported song list) and plays them on their own equipment. Yer Up makes the printed cards (fifteen songs each, worked out from the game's seed and the card number, so a reprint matches), tells the host which song is next, names each song on the TV once the next one starts, and checks a card by its number. It plays no music.
- Bingo can be set up for the venue's own tickets. Yer Up then only calls and shows the numbers, and the host can type the numbers from a claimed line to check them.
- A host can add their own quiz questions, one at a time with an optional picture (PNG, JPG or WebP under 900 KB, kept in the uploads folder) or pasted in bulk as `question | right | wrong | wrong | wrong`. They show as the category "Your own questions" and only that account's quizzes can use them. A quiz runs with no teams joined, for a room that answers out loud.
- Higher or lower deals a row of three to eight playing cards and turns the first. The room calls higher or lower and the host presses it. Aces are high, the same value twice is wrong, and the card showing can be changed once a row. The backs of the cards carry the account's Yer Up character, or the venue's own picture (PNG, JPG or WebP under 600 KB, uploaded in the Gameshow tab and kept in the uploads folder). Cards not yet turned never leave the server.
- Every call, spin and draw is picked at random on the server and the results are kept in a record the host can open.
- Prize rules are the venue's to follow. The portal reminds the host of the bingo rules for pubs: adults only, no charge to play beyond the stake, no more than £5 a person a game, everything staked paid out.

### The Last Box

The Last Box: one player, 6 to 22 boxes, and a prize the host has typed into every one. The player keeps a box, opens the others round by round, and turns down offers until two are left. It is run from the Gameshow tab. The code is in `client/src/boxes/` and `server/boxes.ts`.

- The server shuffles the prizes when the host starts a game, and never sends what is in a box until that box is opened. The host's desk is told a moment after the TV shows it.
- The host sets the number of boxes, the prizes, the name of the game, who makes the offers, how many boxes are opened between offers, and whether the player may swap at the end. All of it is kept for next time. The player's name goes when the game is closed or the night ends, and after 12 hours at most.
- Prizes are listed from worst to best. That order decides which side of the screen they are on and whether the crowd claps or groans.
- `show.ts` holds the timing of every step. The picture (`scene3d.ts`), the captions and the sound (`sound.ts`) all follow it. `rules.ts` has the few times the server needs too.
- The voice is computer-generated from a northern English speaker's openly licensed recordings; how, and the credit it needs, is in `client/public/race-credits.txt`. The words, and where each sits in `audio/host.mp3`, are in `lines.ts`, so new lines have to be generated and added to both.
- It is drawn in 3D with three.js. `game/steady.ts` works out before the game is on show how fine a picture the screen can manage, and only changes it as the camera cuts. A game that starts in 3D stays in 3D. A screen that can't manage it gets flat boxes from the start.
- The game's name, look and words are Yer Up's own: keep it that way, because the well-known television version belongs to someone else.
- Yer Up takes no money and holds no prizes. The desk tells hosts to keep it free to play.

### The horse race

Eight horses, grannies on mobility scooters, pigs or pantomime horses race on the TV for about 45 seconds, run from the Gameshow tab. The code is in `client/src/race/` (drawing, sound, how the race unfolds) and `server/race.ts`.

- The server draws the finishing order at random when the host starts the race. Every horse has a one in eight chance, whatever it looks like on the way round.
- The order is not sent anywhere before the off. The host's desk and people's phones are told the winner only once the TV has shown it, after any photo finish and the slow-motion replay. How long those take is in `rules.ts`, which the server, desk, TV and phones all share.
- Any number of people can be on one runner. The host types names in, with commas between them, or people pick on their own phones. A shared prize in pounds is divided for them. Names go when the race is closed or the night ends, and after 12 hours at most.
- Yer Up takes no money, on purpose. Picking on phones is for races that are free to enter. The Gambling Commission says the exemptions for race nights and pub gaming can't be run remotely, so the desk tells a host who charges to turn phone picking off. Before adding any kind of payment, ask the Commission.
- Tapping to cheer fills a meter on the TV. It never touches the result. Cheers are held in memory and never saved.
- About 45 races in 100 are photo finishes: the server decides, and only the gap between the first two changes.
- A race night is three to eight races with their own names, runners and weather. The first three score 5, 3 and 1 for everyone on them, and the final counts double. The leaderboard goes with the names.
- Weather and jumps are for show. Nobody ever falls: a runner may clip a fence and stumble.
- A commentator calls the race out loud, always by number and never by name, in the same voice as The Last Box. The words, and where each sits in `audio/commentator.mp3`, are in `caller.ts`; `model.ts` decides what is said and when. New lines have to be recorded and added to both files.
- The hoofs and crowd are recordings (`sound.ts`). Browsers only allow sound after a tap, so tap Sound on once on the TV.
- The race downloads about 7 MB of pictures and sound the first time. The browser keeps them after that.
- Everything borrowed is credited in `client/public/race-credits.txt`, linked from the privacy page. The horse's licence requires that credit, so keep it.
- The race is drawn in 3D with three.js (`scene3d.ts` for the course and cameras, `horse3d.ts` for the horses, `rider3d.ts` for the jockeys, `granny3d.ts`, `pig3d.ts` and `panto3d.ts` for the rest). It picks its picture quality the same way as The Last Box. A screen that can't manage 3D gets the flat drawing in `draw.ts`.
- `horse.glb` is by henrysteve973, CC BY 4.0. Its source is in `horse-model.txt`. Its gallop doesn't join up from the last drawing to the first, so `closeLoop` in `horse3d.ts` rebuilds it as a smooth loop.
- The banks of names, one for each kind of runner, are in `client/src/race/names.ts`. Eight are drawn for each race, never the ones just used. Add or remove any you like.
- The host sets the prize for each race. A plain number is shown in pounds.
- Colours and silks are in `client/src/race/horses.ts`.
- A phone that scans the code during a race sees who has which horse, and the result only after the TV.
- `three` is the one package these two games added. It draws the 3D pictures, and only a screen showing one of them downloads it.

### Plans

Set in /admin with the plan field on an account: standard (Presenter or Venue, £4.99), pro (£14.99) or venues (Venues Pro, £24.99 for up to three sites). For Venues Pro, switch Pro on for each of the customer's sites, up to three. 

Pro by card (added 27 December 2026):

- The plan follows the Stripe price on the subscription. `STRIPE_PRICE_PRO` switches Pro on; `STRIPE_PRICE_VENUES` does the same for Venues Pro. A price the server does not know changes nothing about the plan.
- Pro given by hand in /admin is not billed as Pro and is never taken away by Stripe. The Accounts page marks those accounts "Set by hand, not billed as Pro". To bill one, change its price to the Pro price in Stripe.
- Venues Pro is not sold on the site. Change the customer's price to the Venues price in Stripe, then set up their other venues in /admin.
- Changing plan on the free month keeps its end date and takes no payment. After that, Stripe puts the part-month on the next bill.
- Going back to the standard plan uses `STRIPE_PRICE_MONTHLY`. If that price ever goes up, early bird customers who leave Pro need moving to the old price by hand.
- `npx tsx test/billing.ts` checks all this against a pretend Stripe on this machine. No real payment is made.

The landing page for these is /gameshow.

## Added on 23 December 2026 (second build)

- **No-shows.** On the live desk the singer who has been called has a "Not here" button. The first time they drop two places and their phone is told; the second time they come off the list. Undo works.
- **Only take requests from the room.** A setting. Each night gets a 3-digit code, shown on the host's desk and on the TV when the screen is opened from the host's own sign-in. A phone types it once, with its first request. A screen opened by anyone else does not show the code.
- **The desk without a connection.** The desk keeps its last list on the laptop. While the connection is down, Call next, Accept, Decline, Remove and Not here still work: each press is kept, the list on screen moves on, and the presses are sent in order when the connection returns. The service worker keeps the portal page and its files, so a refresh with no connection still opens the desk. New requests cannot arrive until the connection is back.
- **Posters.** The QR designer has templates for karaoke, song requests, quiz night, bingo night, music bingo and games night, for the A4 poster, table cards and beer mats. Every line stays editable, and there is a new small line above the headline.
- **Help and ideas.** A portal tab where a customer reports a problem or puts an idea in the "Ask Clack" box. Admin has "Tickets and ideas": reply (emailed to the account), set where it stands, and for an idea record the decision (bespoke and quoted, add for everyone, add as a paid extra, not for now) and a price. New tickets are emailed to `ADMIN_EMAILS`.
- **Care homes.** A "Care home" plan in admin gives an account the games and opens it straight into gameshow mode. `/care-homes` is its landing page. The price is £4.99 a month, set by Ian on 23 December 2026; unlike Pro, it is switched on by hand in admin and is not billed through Stripe yet. Bingo can call every 15 or 20 seconds.
- **Quiz bank.** 3,012 checked questions in twelve categories: Music 299, TV 299, Sport 298, Film 293, History 291, General knowledge 284, Science and nature 264, Pop culture 199, Britain and the North 197, Geography 196, Food and drink 196, Books, art and theatre 196. Every question was checked against a source by a second reader before it went in; none was found wrong, a few in each hundred were reworded where a detail was loose, and questions that repeated one already in the bank (word for word or reworded) were taken out, which is why the categories are not round hundreds. Ten Music questions carry a drawn picture clue.
- **Song titles and the word filter.** A requested title is now checked a word at a time, so "Push It" is no longer refused. A host's own music bingo list and own quiz questions are not word-filtered.

## Added on 26 December 2026 (design pass)

A polish pass over every surface, using the rules in ten public design-skill repositories as a checklist.
The look, colours, mascots and behaviour are unchanged. `DESIGN.md` at the top of the project now records the
look as built; read it before changing a screen.

- **Fonts are our own files.** Inter Tight, Geist and Geist Mono are bundled from the Fontsource packages
  (`client/src/styles/fonts.css`), so the standard pages make no request to Google, and the desk keeps its
  typeface when it is working without wifi. Only a pub's bespoke typeface is still loaded from Google Fonts.
  The privacy notice says so. `npm ci` on the server installs the three packages.
- **Home page.** The small numbered capital-letter labels above each heading are gone, and the price note by
  the main button is in ordinary type. The pricing section has a third card, Yer Up Pro at £14.99 a month,
  whose button opens `/gameshow`. There is no yearly price for Pro, so the card shows the monthly price under
  both settings of the switch.
- **Gameshow and care home pages.** Each game's picture now sits in the wide column on every row. The quiz
  line gives the real number of questions. The nav has the logo mark.
- **Portal.** The live desk's singer list has the widest column, so a song title stays on one line. On a
  phone the tabs are one row that scrolls sideways, so the desk starts near the top of the screen. The mascot
  picker and the colour swatches no longer leave one item on a row of its own.
- **Touch sizes.** Every tap target measured on a phone is now at least 44 by 44px.
- **Sign-up line and share picture** mention quiz and bingo as well as karaoke. `scripts/share-card.html` is
  the source of `client/public/share.png`.
- **Small things.** Selection colour, balanced headings, a focus ring on the film.

