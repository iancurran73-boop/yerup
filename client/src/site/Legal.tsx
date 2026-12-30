import { useEffect } from 'react';
import './legal.css';

/* DRAFTS. These pages were written to match how the product works, not by a solicitor.
   Read them, change anything that is not true for you, and have them checked before you take money. */

const UPDATED = '26 December 2026';
const CONTACT = 'hello@yerup.co.uk';

function Privacy() {
  return (
    <>
      <h1>Privacy</h1>
      <p className="lead">Yer Up is run by Ian Curran trading as Yerup, a sole trader in Gateshead, United Kingdom. This page says what we keep, why, and for how long.</p>

      <h2>If you are a singer</h2>
      <p>You do not make an account. When you ask for a song we keep:</p>
      <ul>
        <li>the name you type, the song you ask for, and a duet partner, key change or dedication if you add one;</li>
        <li>a random number stored in your browser, so the page can show you your own requests and your place in the list. It does not identify you and it is not used on any other website.</li>
      </ul>
      <p>The host of the night can see your name and your request. Other singers can see your name once the host has accepted it. When the host ends the night, your name, your requests and that random number are deleted from our systems. A night left open is ended for the host after 24 hours.</p>
      <p>If you tap "Buzz my phone when I am next", your browser gives us an address we can send that one alert to. It is used for nothing else and is deleted when the night ends.</p>
      <p>A dedication is shown only to the host, to read out. It is deleted with your request when the night ends.</p>
      <p>After you sing, the page may offer a picture to post, naming your song and the venue. It is drawn on your own phone and is not sent to us or to the host. Nobody sees it unless you share it yourself.</p>
      <p>The venue's screen shows the names of the singer at the mic and the next few in the list, the same names every singer's page shows.</p>
      <p>If the host runs a race, the name you pick a runner with, or that the host types in for you, shows on the venue's screen and to other people on the race page. On a race night it also shows on the leaderboard, with your points. We keep a scrambled form of your phone's random number with it, so the page knows which runner is yours. All of it is deleted when the host closes the race or ends the night, and within a day at most. We do not take or hold any money for a race. The race uses other people's pictures and recordings, listed in <a href="/race-credits.txt">race credits</a>.</p>
      <p>If the host plays The Last Box and types in a player's name, that name shows on the venue's screen. It is deleted when the host closes the game or ends the night, and within a day at most. The prizes are only words the host types: we do not supply or hold them. The recordings and pictures used are listed in <a href="/boxes-credits.txt">The Last Box credits</a>.</p>
      <p>After a night we keep its numbers for the host: how many requests and singers there were, the busiest hour, and how many times each song title and artist was asked for. A song the host did not have is also kept by title, so they can get it. Song titles and counts from every venue are added together into a list of the most asked-for songs across Yer Up, which other hosts can see once at least three venues are in it. None of this holds any names.</p>
      <p>The singer page sets no advertising or tracking cookies.</p>

      <h2>If you are a presenter or a pub</h2>
      <p>To run your account we keep:</p>
      <ul>
        <li>your email address, the name of your show or pub, your town and your gigs;</li>
        <li>the email address of anyone you add to your account, such as a presenter or bar staff. Tell them before you add them;</li>
        <li>if you signed up through someone's link, which account that was, so they can be given their free month;</li>
        <li>your song list, if you import one;</li>
        <li>your settings, and a record of sign-ins and payments.</li>
      </ul>
      <p>You sign in with a link we email to you. The sign-in is kept in one cookie, which is needed for the site to work.</p>
      <p>Card payments are taken by Stripe. Your card details go to Stripe and never reach our servers. We keep the Stripe customer and subscription references so we know whether your subscription is active.</p>
      <p>We keep account details while your account is open, and delete them within 30 days of you asking us to close it. Records of payments are kept for as long as tax law requires.</p>

      <h2>Why we are allowed to use this</h2>
      <ul>
        <li>For presenters and pubs: to carry out our contract with you.</li>
        <li>For singers: our legitimate interest, and the host's, in running the list for the night you asked to sing at.</li>
        <li>For payment records: a legal duty.</li>
      </ul>

      <h2>Who else handles it</h2>
      <ul>
        <li>Hetzner Online GmbH hosts the service.</li>
        <li>Stripe takes the payments.</li>
        <li>Our email provider sends the sign-in links.</li>
        <li>Fonts are sent from our own server. The one exception is a pub that has paid for its own look: its typeface is loaded from Google Fonts, which sees your IP address when it sends it.</li>
      </ul>
      <p>We do not sell personal information and we do not use it for advertising.</p>

      <h2>Your rights</h2>
      <p>You can ask for a copy of what we hold about you, ask us to correct or delete it, or object to how we use it. Write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. If you are unhappy with the answer you can complain to the Information Commissioner's Office at ico.org.uk.</p>
      <p className="small">Last updated {UPDATED}.</p>
    </>
  );
}

function Terms() {
  return (
    <>
      <h1>Terms</h1>
      <p className="lead">These terms are between you, the presenter or pub that subscribes, and Ian Curran trading as Yerup. Singers use Yer Up free of charge and are covered by the house rules at the end.</p>

      <h2>What you get</h2>
      <p>A page with your own QR code where singers ask for songs, and a live desk where you accept or decline them and run the list. Quiz, bingo and the other games are part of Yer Up Pro, which costs more.</p>

      <h2>Price and payment</h2>
      <ul>
        <li>£4.99 a month or £49 a year. VAT is not charged, because the business is not registered for VAT.</li>
        <li>Yer Up Pro is £14.99 a month, or £24.99 a month for up to three venues. You can choose Pro when you sign up, or switch to it later under Plan and billing. For more than one venue, email us and we set it up.</li>
        <li>If you switch to Pro during a paid month, the extra for the rest of that month goes on your next bill. If you pay yearly, Pro is paid monthly from the day you switch, and what is left of your year comes off your Pro bills. If you leave Pro, the games switch off straight away and what is left of that month comes off your next bill.</li>
        <li>Your first month is free, on Pro as well as the £4.99 plan. We take your card details when you sign up and take the first payment when the free month ends, unless you cancel before then.</li>
        <li>After that the subscription renews each month or each year until you cancel.</li>
        <li>If a payment fails we will email you. If it is still unpaid after 7 days, your singer page is switched off until it is paid.</li>
        <li>If we change the price we will email you at least 30 days before your next renewal.</li>
        <li>Early bird price. If your account was opened while the early bird price was offered, we will not raise the price of your subscription for as long as it continues without a break. It applies to the monthly and the yearly price. If you cancel, or your subscription ends because a payment fails and is not put right, and you subscribe again later, you pay the price offered at that time.</li>
      </ul>

      <h2>Cancelling</h2>
      <p>You can cancel at any time from Billing in your account. Your page keeps working until the end of the period you have paid for. We do not refund part of a month or part of a year, unless the law says we must or the service was not available.</p>

      <h2>Your own look, for pubs</h2>
      <p>For a single payment of £100 we design a singer page for your pub alone: your logo, colours, typeface and sign. It stays in place for as long as you subscribe, with "Powered by Yer Up" at the foot of the page. You must have the right to use any logo or picture you send us. Once we have shown you the design the £100 is not refundable.</p>

      <h2>A free month for referring someone</h2>
      <p>Each account has its own link. When a pub or presenter signs up through your link and makes their first payment, you get one month free: the monthly price is taken off your next bill, or 30 days are added if you are on free time. One free month for each account you refer. We may withdraw this for anyone who abuses it, for example by referring themselves.</p>

      <h2>Printed beer mats</h2>
      <p>Where we offer them, you can order beer mats printed with your code and the design saved in your portal. The price shown when you order is one payment and includes delivery to one UK address.</p>
      <ul>
        <li>They are printed to order with your own design, so an order cannot be cancelled or returned once it is placed, unless the mats arrive faulty or not as you designed them.</li>
        <li>Check the preview before you order. We print what you saved.</li>
        <li>We will tell you when they have been sent. Printing and delivery usually take two to three weeks.</li>
      </ul>

      <h2>Your part</h2>
      <ul>
        <li>You are responsible for the music you play and for holding the licences your venue needs, such as TheMusicLicence from PPL PRS. Yer Up plays no music and supplies no tracks.</li>
        <li>You are responsible for what happens at your night, including who you call up and who you decline.</li>
        <li>Do not use Yer Up to break the law, to harass anyone, or to try to break the service.</li>
        <li>Keep your sign-in email secure. Anyone who can read it can sign in as you.</li>
      </ul>

      <h2>Our part</h2>
      <p>We will run the service with reasonable care and fix faults as quickly as we can. We do not promise that it will never be unavailable: it depends on the internet connection in the venue, on phones we do not control, and on our hosting and payment suppliers.</p>
      <p>If we let you down, the most we will pay is the amount you paid us in the 12 months before the problem. We are not liable for lost profit or lost bookings. Nothing in these terms limits liability that the law does not allow us to limit.</p>

      <h2>Ending an account</h2>
      <p>We may suspend or close an account that breaks these terms or is unpaid. You can ask us to close yours and delete your details at any time.</p>

      <h2>House rules for singers</h2>
      <ul>
        <li>Use a name the host can read out.</li>
        <li>The host decides what is accepted and the order people sing in.</li>
        <li>A host can block a phone that sends abuse.</li>
      </ul>

      <h2>Law</h2>
      <p>These terms are governed by the law of England and Wales. Questions: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
      <p className="small">Last updated 27 December 2026.</p>
    </>
  );
}

export default function Legal({ page }: { page?: string }) {
  const terms = page ? page === 'terms' : location.pathname.startsWith('/terms');
  useEffect(() => { document.title = (terms ? 'Terms' : 'Privacy') + ' · Yer Up'; }, [terms]);
  return (
    <div className="legal">
      <header>
        <a className="brand" href="/">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6.5" fill="#d43a1f" /><path d="M7.2 6.4l4.8 6.8 4.8-6.8M12 13.2v4.6" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          Yer Up
        </a>
        <nav aria-label="Site"><a href="/privacy" aria-current={terms ? undefined : 'page'}>Privacy</a><a href="/terms" aria-current={terms ? 'page' : undefined}>Terms</a><a href="/login">Sign in</a></nav>
      </header>
      <main>{terms ? <Terms /> : <Privacy />}</main>
      <footer>© 2026 Ian Curran trading as Yerup</footer>
    </div>
  );
}
