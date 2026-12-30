// The landing page for Pro and every game in it. Every picture is the real screen, from a test night.
import { useEffect } from 'react';
import '../styles/game.css';

const GAMES = [
  { id: 'quiz', shot: 'quiz', name: 'Quiz', line: 'Teams answer on their phones. The scores keep themselves.', pts: ['Over 3,000 questions in twelve categories, from music, TV and film to sport, history and science, each one checked against a source', 'You choose the rounds, the questions a round and the seconds to answer', 'One question at a time on your TV, with a countdown', 'Questions rest for weeks before they can come back, so regulars do not hear repeats', 'Add your own questions and picture rounds, typed in or pasted from a spreadsheet'] },
  { id: 'bingo', shot: 'bingo', name: 'Bingo', line: 'Proper UK 90‑ball, with the balls on your TV.', pts: ['Numbers 1 to 90, called by voice from the host’s laptop or at your own pace', 'Use your own bingo books, or print strips of six tickets from Yer Up', 'Play for one line, two lines and a full house', 'Check a winning ticket by typing its number'] },
  { id: 'tunes', shot: 'tunes', name: 'Music bingo', line: 'Bingo with songs in place of numbers.', pts: ['Type in tonight’s songs, or draw them from your imported song list', 'Print the cards: fifteen songs each, every card different', 'You play the songs on your own equipment; Yer Up tells you which is next', 'Each song’s name goes on the TV once the next one starts', 'Check a winning card by typing its number'] },
  { id: 'wheel', shot: 'wheel', name: 'The wheel', line: 'Spin it for forfeits, treats or a winner.', pts: ['Put up to 24 things on it, in your own words', 'The host spins and the whole room watches it land', 'Every result is recorded with its time'] },
  { id: 'draw', shot: 'draw', name: 'Numbers draw', line: 'Your own draw, any size.', pts: ['Choose how many numbers are in the draw and how many come out', 'The balls drop one at a time', 'The last results are kept on record'] },
  { id: 'cards', shot: 'cards', name: 'Higher or lower', line: 'A row of cards and a room shouting at the telly.', pts: ['Three to eight playing cards, turned one at a time on your TV', 'The room calls higher or lower and the host presses it', 'Your Yer Up character on the backs of the cards, or your own logo', 'One change of card a row, aces high, and a pair ends it'] },
  { id: 'race', shot: 'race', name: 'Horse race', line: 'Eight runners, 45 seconds, and a room shouting for its number.', pts: ['A 3D race on your TV with a crowd, a commentator, photo finishes and slow-motion replays', 'Horses, pigs, pantomime horses or grannies on mobility scooters, in sun, rain, snow or under floodlights', 'When it is free to enter, people pick on their phones and tap to cheer', 'Any number can be on the same runner, and any runner can win: the result is drawn at random on our server', 'Run a whole race night, with named races, a leaderboard and a grand final'] },
  { id: 'boxes', shot: 'boxes', name: 'The Last Box', line: 'One player, one box to keep, and an offer that is hard to refuse.', pts: ['Six to 22 boxes, each with a prize you have typed in: a round, a pizza, a beer mat', 'The player keeps one box and opens the rest, a few at a time', 'You make the offers, and the player takes them or plays on', 'Nobody knows what is in a box until it opens, not even you', 'With a voice, a bell and a crowd that groans in the right places'] },
];
const PLANS = [
  { name: 'Presenter', price: '£4.99', note: 'a month', pts: ['Karaoke list and song requests', 'One code for every pub you work', 'Everything on the main page'] },
  { name: 'Venue', price: '£4.99', note: 'a month', pts: ['Everything in Presenter', 'A code that stays with your pub', 'Sign-ins for your bar staff'] },
  { name: 'Pro', price: '£14.99', note: 'a month, presenter or venue', hot: true, pts: ['Everything in your plan', 'Gameshow mode: quiz, bingo, music bingo, the wheel, the numbers draw, higher or lower, the horse race and The Last Box', 'Switch between requests and games in one tap'] },
  { name: 'Venues Pro', price: '£24.99', note: 'a month, up to three sites', pts: ['Pro for up to three venues', 'One bill', 'Each site keeps its own code and screen'] },
];

export default function GameshowPage() {
  useEffect(() => { document.title = 'Gameshow nights · Yer Up Pro'; }, []);
  return (
    <div className="gm gs">
      <header className="gs-nav"><a href="/" className="gs-brand"><i aria-hidden="true">Y</i>Yer Up</a><nav aria-label="Site"><a href="#games">The games</a><a href="#plans">Plans</a><a href="/login">Sign in</a><a className="gs-cta" href="/signup">Start free</a></nav></header>
      <main>
        <section className="gs-hero">
          <h1>Quiz night. Bingo night.<br />Same code, same screen.</h1>
          <p className="gs-lede">Yer Up Pro turns the QR code on your tables into a quiz, a bingo hall, music bingo, a prize wheel, a race night and more. One tap in your portal switches from song requests to gameshow mode, and one tap switches back.</p>
          <div className="gs-acts"><a className="gs-cta big" href="/signup?plan=pro">Start your free month</a><span>Pro is £14.99 a month after your free month. You add a card to start, and nothing is taken for 30 days.</span></div>
          <img className="gs-shot" src="/shots/bingo.webp" width="1280" height="676" alt="The pub TV during a bingo game: the last ball called and the board of ninety numbers." />
        </section>
        <section id="games" className="gs-games">
          {GAMES.map((g, i) => (
            <article key={g.id} className={i % 2 ? 'flip' : ''}>
              <div><p className="gm-lab">{g.name}</p><h2>{g.line}</h2><ul>{g.pts.map((p) => <li key={p}>{p}</li>)}</ul></div>
              <img src={`/shots/${g.shot}.webp`} width="1280" height="676" loading="lazy" alt={`The pub TV showing the ${g.name.toLowerCase()}.`} />
            </article>
          ))}
        </section>
        <section className="gs-fair">
          <h2>Run by you, kept fair by the machine</h2>
          <p>Every number, spin and draw is picked at random on our server and recorded with its time. Yer Up runs the game and never sells tickets, takes stakes or pays prizes. If you play for prizes, the rules for your premises are yours to follow; for bingo in a pub that means adults only, no charge to play beyond the stake, no more than £5 a person a game, and everything staked paid out in prizes.</p>
        </section>
        <section id="plans" className="gs-plans">
          <h2>Start small. Add the games when you want them.</h2>
          <div className="gs-grid">{PLANS.map((p) => <div key={p.name} className={'gs-plan' + (p.hot ? ' hot' : '')}><h3>{p.name}</h3><p className="gs-price"><b>{p.price}</b> {p.note}</p><ul>{p.pts.map((x) => <li key={x}>{x}</li>)}</ul></div>)}</div>
          <p className="gs-small">Choose Pro when you sign up, or switch to it later under Plan and billing. For Venues Pro, email <a href="mailto:hello@yerup.co.uk">hello@yerup.co.uk</a> and we set up your venues. First month free: you add a card to start, and nothing is taken for 30 days. Cancel any time. Singers and players never pay and never sign up. Sold by Ian Curran trading as Yerup; no VAT is charged.</p>
          <a className="gs-cta big" href="/signup">Start your free month</a>
        </section>
      </main>
      <footer className="gs-foot"><span>© 2026 Ian Curran trading as Yerup</span><span><a href="/">Karaoke and requests</a> · <a href="/care-homes">For care homes</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></span></footer>
    </div>
  );
}
