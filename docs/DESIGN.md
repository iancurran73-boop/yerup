# How Yer Up looks and talks
- **Type**: Inter Tight in the portal, the phone's own font on the singer page. Headings 800 weight, text 400 to 700.
- **Colour, portal** (`client/src/styles/desk.css`): pale board `#ECEAE4`, white cards, ink `#15130F`, one hot colour `#FF7A5C` or the pub's own. Use the variables.
- **Colour, singer page** (`client/src/styles/singer.css`): the ground is the pub's colour, black type, and your place in the list on a black sign.
- **Shape**: cards 20px corners, buttons fully round and at least 44px tall. Spacing mostly 10, 14, 18 and 22px.
- **Motion**: about 250ms on a press, with the `--spring` curve. Respect reduced motion.
- **Empty**: say what to do first ("Open them when you are set up and ready").
- **Error**: say what to do next, never "oops" or a code.
- **Buttons**: a verb and a thing: "Open requests", "Call the next singer", "Let more in".
- **Words**: plain British English, short, for someone mid-show.

# Words we never use
"Queue management", "users", "submit", "invalid". Say the list, singers, ask, and what is wrong. (guess)

# Copy these, they are right (guess)
- the live desk: `client/src/portal/Portal.tsx`
- the singer's page: `client/src/singer/Singer.tsx`
- the pub screen: `client/src/singer/Screen.tsx`

# Check
- a pub picks its own colours, so any new text on them needs 4.5 to 1 contrast. The studio in /admin warns below that
- the marketing page has three layouts in `client/src/site/Rota.tsx`. Check all three
