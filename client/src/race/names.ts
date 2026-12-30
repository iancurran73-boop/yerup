import type { Kind } from './rules';

// The bank of horse names. Eight are drawn at random for each race. Keep them under 20 letters so they fit the screen.
export const NAMES = [
  'Last Orders', 'Lock-In Larry', 'Quiz Machine', 'Sticky Carpet', 'Dry Roasted', 'Barred for Life', 'Two Pint Tony', 'Pickled Egg', 'Mine\'s a Pint', 'One for the Road',
  'Cheesy Chips', 'Beer Garden', 'Wobbly Stool', 'Karaoke Kev', 'Mic Drop', 'Off Key Olly', 'Sweet Caroline', 'Encore Une Fois', 'Key Change', 'Duet or Die',
  'Same Again Please', 'Pork Scratching', 'Sunday Roast', 'Extra Gravy', 'Whose Round Is It', 'Wrong Horse', 'Dave\'s Knee', 'Taxi for Brian', 'Kebab o\'Clock', 'Soggy Beermat',
  'Dodgy Darts', 'Bull\'s Eye Betty', 'Treble Twenty', 'Pool Shark', 'Snooker Loopy', 'Fruit Machine', 'Jukebox Jury', 'Happy Hour', 'Half a Shandy', 'Pint of Mild',
  'Landlord\'s Lad', 'Barmaid\'s Wink', 'Bottomless Brunch', 'Hair of the Dog', 'Head First', 'Foam Party', 'Cask Strength', 'Hop Along', 'Barley Moving', 'Malt Whisker',
  'Gin and Bear It', 'Tonic Boom', 'Rum Business', 'Whisky Business', 'Port in a Storm', 'Prosecco Problem', 'Snakebite', 'Cider Press', 'Tequila Mockingbird', 'Ale Mary',
  'Neigh Bother', 'Hoof Hearted', 'Mane Attraction', 'Stable Genius', 'Trotter\'s Trading', 'Usain Colt', 'Al Capony', 'Maple Stirrup', 'Pony Soprano', 'Forrest Jump',
  'Hide and Seek', 'Glue Dodger', 'Night Mare', 'Hay Fever', 'Horse Play', 'Neighbour\'s Fence', 'Long Face', 'Gallop Poll', 'Bit on the Side', 'Rein Man',
  'Nan\'s Favourite', 'Tuppence a Go', 'Unlucky Alf', 'Slow Burner', 'Running Late', 'Bus Replacement', 'Mind the Gap', 'Full English', 'Bubble and Squeak', 'Mushy Peas',
  'Bag for Life', 'Flat Cap Phil', 'Wellies On', 'Drizzle Forecast', 'Bank Holiday', 'Queue Jumper', 'Cup of Tea', 'Biscuit Tin', 'Builder\'s Brew', 'Lucky Pants',
  'No Refunds', 'Third Time Lucky', 'Hold My Pint', 'Bald Eagle', 'Midlife Crisis', 'Wife\'s Tip', 'Husband\'s Fault', 'Disco Knees', 'Dancing Queenie',
];

const GRANNIES = [
  'Turbo Doris', 'Ethel on Wheels', 'Full Throttle Flo', 'Mavis the Menace', 'Speedy Edie', 'Hot Rod Hilda', 'Nitro Norma', 'Reckless Rita', 'Blue Rinse Brenda', 'Maureen McQueen',
  'Vera Vroom', 'Fast Lane Elaine', 'Burnout Betty', 'Gladys Gearstick', 'Dodgem Dot', 'Handbrake Hazel', 'Pearl Harder', 'Bus Pass Barbara', 'Winnie Wheelspin', 'Peggy Pedal',
  'Marjorie Mayhem', 'Beryl the Peril', 'Joyrider Joyce', 'Two Sugars Sue', 'Sheila Skids', 'Iris Overtake', 'Bingo Beryl', 'Agnes Ablaze', 'Irene Machine', 'Phyllis Up',
  'Nora Brakes', 'Custard Cream Jean',
];
const PIGS = [
  'Hamlet', 'Chris P Bacon', 'Frankie Trotter', 'Sir Oinks', 'Pork Chop Suey', 'Swine and Dine', 'Hogwash', 'Kevin Bacon Bap', 'Elvis Pigsley', 'Piggy Stardust',
  'Hammy Davis Jr', 'Crackling Rosie', 'Snout About', 'Notorious PIG', 'Brad Pigg', 'Amy Swinehouse', 'Boris Piglet', 'Gammon Steve', 'Pulled Pork', 'Streaky Pete',
  'Sausage Roland', 'Pigs Might Fly', 'Mud Slinger', 'Trough Luck', 'Rasher Fierce', 'Bubble and Oink', 'The Boar War', 'Hog Roast Harry', 'Truffle Shuffle', 'Pig in a Blanket',
  'Squeal of Fortune', 'Apple Sauce',
];
const PANTO = [
  'Widow Twanky', 'Buttons Undone', 'Oh No It Isn\'t', 'Oh Yes It Is', 'Behind You', 'Dobbin', 'Two Blokes', 'Back End of Bob', 'Front Legs Fred', 'Prince Alarming',
  'Dick Whittled', 'Jack and the Tonic', 'Beanstalker', 'Magic Lamp Shade', 'Puss in Wellies', 'Fairy Liquid', 'Baron Hardup', 'The Ugly Sister', 'Sleeping Duty', 'Snow Joke',
  'Captain Crook', 'Pumpkin Spiced', 'Aladdin Sane', 'Cinder Ella', 'Matinee Mayhem', 'Interval Ice Cream', 'Saggy Middle', 'Split Trousers', 'Stage Left', 'Glitter Ankles',
  'Custard Pie', 'Curtain Call',
];
export const BANK: Record<Kind, string[]> = { horses: NAMES, grannies: GRANNIES, pigs: PIGS, panto: PANTO };
