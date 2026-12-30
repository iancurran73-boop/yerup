// The landing page for care homes and day centres: the games on the lounge TV, for £4.99 a month. Every picture is the real screen.
import { useEffect } from 'react';
import '../styles/game.css';

const GAMES = [
  { id: 'bingo', shot: 'bingo', name: 'Bingo', line: 'Big numbers on the lounge TV, called at your pace.', pts: ['UK 90-ball, read out by voice or by you', 'Slow the calls right down, or call each one yourself', 'Use your own bingo books, or print tickets from Yer Up', 'Type the numbers on a claimed line to check it'] },
  { id: 'quiz', shot: 'quiz', name: 'Quiz', line: 'One question at a time, answered out loud.', pts: ['Over 3,000 checked questions on music, TV, film, history and more', 'No phones needed: show the answer after each question and let the room shout', 'Add your own rounds with your own photos: the town in the 1960s, staff baby pictures, local landmarks', 'You choose the number of questions and how long each one stays up'] },
  { id: 'tunes', shot: 'bingo', name: 'Music bingo', line: 'Bingo with the songs they know.', pts: ['Type in your own list of songs and print the cards', 'Play the songs on your own player; Yer Up tells you which is next', 'Each song’s name goes on the TV after it has played'] },
  { id: 'cards', shot: 'cards', name: 'Higher or lower', line: 'A row of cards and a room calling out.', pts: ['Three to eight playing cards, turned one at a time', 'Everyone calls higher or lower together', 'Put your home’s own logo on the backs of the cards'] },
  { id: 'race', shot: 'race', name: 'Horse race', line: 'A day at the races, in 45 seconds.', pts: ['Everyone picks one of eight horses and you type in who has which', 'A 3D race on the TV with a commentator, and any horse can win', 'Swap the horses for pigs, pantomime horses or grannies on mobility scooters', 'Run as many as you like, with new names every time'] },
];

export default function CarePage() {
  useEffect(() => { document.title = 'Games for care homes · Yer Up'; }, []);
  return (
    <div className="gm gs">
      <header className="gs-nav"><a href="/" className="gs-brand"><i aria-hidden="true">Y</i>Yer Up</a><nav aria-label="Site"><a href="#games">The games</a><a href="#price">Price</a><a href="/login">Sign in</a><a className="gs-cta" href="mailto:hello@yerup.co.uk?subject=Yer%20Up%20for%20our%20care%20home">Ask about it</a></nav></header>
      <main>
        <section className="gs-hero">
          <p className="gm-lab">Yer Up for care homes and day centres</p>
          <h1>Bingo, quizzes and cards<br />on the lounge TV.</h1>
          <p className="gs-lede">The games pubs run on Yer Up, set up for an afternoon in the lounge. One laptop or tablet runs them, the TV shows them, and residents need nothing in their hands but a bingo ticket.</p>
          <div className="gs-acts"><a className="gs-cta big" href="mailto:hello@yerup.co.uk?subject=Yer%20Up%20for%20our%20care%20home">Ask about a care home account</a><span>£4.99 a month for care homes. Nothing to install.</span></div>
          <img className="gs-shot" src="/shots/bingo.webp" width="1280" height="676" alt="A TV during a bingo game: the last ball called and the board of ninety numbers." />
        </section>
        <section id="games" className="gs-games">
          {GAMES.map((g, i) => (
            <article key={g.id} className={i % 2 ? 'flip' : ''}>
              <div><p className="gm-lab">{g.name}</p><h2>{g.line}</h2><ul>{g.pts.map((p) => <li key={p}>{p}</li>)}</ul></div>
              {g.id !== 'tunes' && <img src={`/shots/${g.shot}.webp`} width="1280" height="676" loading="lazy" alt={`A TV showing ${g.name.toLowerCase()}.`} />}
            </article>
          ))}
        </section>
        <section className="gs-fair" id="price">
          <h2>£4.99 a month, to give something back</h2>
          <p>Care homes and day centres get every game for £4.99 a month, where a pub pays £14.99. Tell us about your home and we will set the account up for you, with a first month to try it at no cost. Yer Up runs the games and never takes stakes or pays prizes; if you play for prizes, the rules for your home are yours to follow.</p>
          <p><a className="gs-cta big" href="mailto:hello@yerup.co.uk?subject=Yer%20Up%20for%20our%20care%20home">Email hello@yerup.co.uk</a></p>
        </section>
      </main>
      <footer className="gs-foot"><span>© 2026 Ian Curran trading as Yerup</span><span><a href="/">Karaoke and requests</a> · <a href="/gameshow">Gameshow nights for pubs</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></span></footer>
    </div>
  );
}
