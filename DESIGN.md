# Yer Up design system

Written from the code on 26 December 2026. This is the look as built. Anyone (or any AI assistant) changing a
screen reads this first and keeps to it. Where the code and this file disagree, fix one of them the same day.

## What Yer Up is, in one line

The night's host, on the customer's phone and the pub's TV: karaoke lists and song requests, and with Pro a quiz,
bingo, music bingo, a prize wheel, a numbers draw, higher or lower, The Last Box and a horse race.

## Who uses each surface, and where

| Surface | Who | Where they are | So the design must |
|---|---|---|---|
| Singer page `/:slug` | A customer, one hand, a drink in the other | A dark, loud pub, on their own phone | Be readable at a glance, one action per screen, thumb-sized controls |
| Live desk `/portal` | The host, mid-show | A laptop or tablet beside the decks | Put the singer list first, never hide a control, survive bad wifi |
| Pub screen `/:slug/screen` | The whole room | Read from five to ten metres | Use very large type, few words, high contrast |
| Gameshow screens | Players and the room | TV and phones together | Show one thing at a time |
| Marketing `/`, `/gameshow`, `/care-homes` | A landlord, presenter or care home manager | Phone first, often from Facebook | Say what it is and what it costs on the first screen |

## Colour

One hot colour, black, and warm off-whites. No second accent.

| Token | Value | Used for |
|---|---|---|
| Coral (`--g`, `--a`, `--acc`) | `#FF7A5C` | The singer page ground, the main button in the portal, the light on the game stage |
| Marketing red (`--hot`) | `#d43a1f` | Buttons and the brand line on the marketing page only (it sits on pale grounds, where coral is too light for text) |
| Ink | `#15130F` (portal), `#000` (singer), `#1a1918` (marketing) | Text, dark panels, the flap sign |
| Cream | `#FFFDF6` | Text on dark panels, input fields on coral |
| Board | `#ECEAE4` | The portal background |
| Card | `#fff` with a `#dcd8ce` line | Portal cards |
| Muted text | `#5d584e` (portal), `#5f5b57` (marketing) | Secondary text. Never lighter than this on a pale ground |
| Game stage | `#0d0d12` with the coral glow from above | Gameshow TV and phone screens |
| Right / wrong | `#3ddc91` / `#ff6b6b` | Quiz answers only, always with a word or a mark as well |

A pub that pays for its own look replaces coral, ink and the typeface on its singer page, posters and TV. Every
component therefore takes its colours from the variables, never from a literal value.

Rules: body text reaches 4.5 to 1 against its ground, large text 3 to 1. Colour is never the only signal.

## Type

| Face | Where | How |
|---|---|---|
| Inter Tight (variable) | Singer page, portal, TV, games | Headings 800, tracking -0.02 to -0.03em. Body 500 to 600 at 15 to 17px |
| Geist (variable) | Marketing pages, legal pages | Headings 500, tight tracking, the second line of a heading in grey |
| Geist Mono | Times and codes only (a clock, a web address on the TV) | Never as decoration |

All three are served from our own server (`client/src/styles/fonts.css`, Fontsource packages, SIL Open Font
Licence). Only a pub's bespoke typeface is fetched from Google Fonts, by name.

Rules: nothing under 12px. Body text on a phone is 16px or more. Headings are balanced (`text-wrap:balance`).
No labels in tracked capitals above headings; the only capitals are signs read at a distance (the TV's
"Now singing").

## Shape, depth and motion

- Corners: 16px on cards, 12px on fields, full pills on buttons and tabs. The singer page's panels are 26px.
- Depth: a 1px line or a single soft shadow, never both.
- The flap sign (the black split-flap board that shows a singer's place) is the signature. Nothing else on a
  screen competes with it.
- Motion answers an action: a press springs (`cubic-bezier(.3,1.25,.45,1)`), a new request lands, the flaps
  turn. Every animation is switched off under `prefers-reduced-motion`.
- The six mascots (Clack leads) appear once per screen at most, and stay off the live desk.

## Controls

- Every tap target is at least 44 by 44px on a phone or tablet.
- Every control has hover, focus (a visible ring), pressed and disabled states. On the live desk a wrong press can be undone for a minute.
- Buttons name what they do: "Send to Kaz", "Done. Call the next singer".
- Errors say what happened and what to do next.

## Words

Plain UK English, sentence case, no exclamation marks except the name itself. No invented numbers, quotes or
logos: a figure on the marketing pages is one we can show (3,012 checked quiz questions, £4.99 a month).
The site never mentions where a venue's backing tracks come from.

## Checking a change

`sh scripts/marketing-shots.sh` rebuilds the real screens used on the marketing page. Before shipping any
screen change: look at it at 390px and 1440px wide, tab through it with the keyboard, and run `npm test`.
