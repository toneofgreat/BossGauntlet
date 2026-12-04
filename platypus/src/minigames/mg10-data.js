// mg10-data.js - MINIGAME 10 "THE CURSED GARDEN": the numbers and the words (MINIGAMES.md Part B, M10). Pure data,
// no THREE, no DOM: mg10.js (the game), mg10-garden.js (the art) and tools/playtest-mg10.cjs (the bot) all read it.

// the eight cursed platypus plants: seed price, grow seconds, sell price, short label (trick buttons), shop icon,
// and the colours the art builds them from (body, accent, leaf)
export const PLANTS = [
  { name: "Grumble Sprout", short: "Sprout", seed: 5, grow: 6, sell: 12, icon: "\u{1F331}", body: 0x9ccf5a, acc: 0x6c9a2e, leaf: 0x5fae3a },
  { name: "Shrieking Turnipus", short: "Turnip", seed: 20, grow: 10, sell: 45, icon: "\u{1F9C5}", body: 0xf1e6f0, acc: 0xb04aa8, leaf: 0x4fa34a },
  { name: "Bill-Lily", short: "Lily", seed: 60, grow: 14, sell: 130, icon: "\u{1FAB7}", body: 0xffb0d0, acc: 0xffe27a, leaf: 0x3f9e5a },
  { name: "Tail Cactus", short: "Cactus", seed: 150, grow: 18, sell: 330, icon: "\u{1F335}", body: 0x5cb86a, acc: 0xffd2e8, leaf: 0x3d8f4c },
  { name: "Venom Rose", short: "Rose", seed: 400, grow: 24, sell: 850, icon: "\u{1F339}", body: 0x9a4ad8, acc: 0x5ef08a, leaf: 0x2f7a44 },
  { name: "Moon Melonpus", short: "Melon", seed: 1000, grow: 30, sell: 2100, icon: "\u{1F348}", body: 0xcfe8ff, acc: 0x8fb4ff, leaf: 0x4c8f6a },
  { name: "Pumpkin King Platypus", short: "Pumpkin", seed: 2500, grow: 36, sell: 5200, icon: "\u{1F383}", body: 0xff9a2e, acc: 0xffd84d, leaf: 0x3f8a3a },
  { name: "The Golden Cursed Platyfig Tree", short: "Platyfig", seed: 6000, grow: 42, sell: 12500, icon: "\u{1F333}", body: 0xffcf3a, acc: 0x8a5a2a, leaf: 0xe8c040 },
];

export const WIN_PRICE = 40000;
export const START = { coins: 10, plots: 4, seeds: [3, 0, 0, 0, 0, 0, 0, 0] };
// plots 5..12, bought in this order
export const PLOT_PRICES = [40, 120, 300, 700, 1500, 3000, 6000, 10000];
// the 12 plots in a 4 x 3 grid (col, row; row 0 = the back). The first four are open; the rest open in this order.
export const PLOT_ORDER = [5, 6, 9, 10, 4, 7, 8, 11, 1, 2, 0, 3];
export const EXTRAS = {
  sprinkler: { name: "Sprinkler", price: 1500, icon: "\u{1F4A6}", desc: "Everything grows 1.5x faster" },
  sign: { name: "Fancy Sign", price: 600, icon: "\u{1FAA7}", desc: "Customers come twice as often (and 5 can queue)" },
  can: { name: "Golden Watering Can", price: 2000, icon: "\u{1FAA3}", desc: "3 uses: a growing plant is ripe at once" },
};
export const CUSTOMER_EVERY = [3, 1.5];   // seconds between customers (plain sign / fancy sign)
export const QUEUE_MAX = [3, 5];

export const CUSTOMERS = ["Gary", "Grandma Velma", "Sir Reginald", "Bort the Robot", "Lady Spoon", "A Very Small Horse"];

// what the customers say (any customer may say any line of the plant they buy; never the same line twice in a row)
export const LINES = [
  ["It grumbled at me. I like it already.", "My cat makes the same face when I say no.", "Does it bite? … It bit. I'll take two.", "Is it grumbling in Italian?",
    "It frowned at the sun. The sun frowned back."],
  ["AAAAH! Oh, sorry, that was the turnip.", "Perfect for waking up my grandpa.", "It screams in tune! That's a B flat!", "I'll call it Kevin. Kevin, please stop screaming.",
    "It screamed so loud my hat flew off. Worth it."],
  ["It quacked. Lilies don't quack. I love it.", "It smells like a pond and a birthday cake.", "It just winked at me with its bill.", "I'm putting it in my bath. For company.",
    "It's humming the platypus song. There is a platypus song?"],
  ["It slapped me with its tail. Ten out of ten.", "Prickly AND flappy? Take my money!", "It's doing a little dance. Is that a dance?", "My hamster is going to be SO jealous.",
    "It wiggled its tail at me. We are best friends now."],
  ["Roses are red, this one is purple and hissing.", "It has tiny ankle spurs! Cute and terrifying.", "It sang me a lullaby. I'm scared and sleepy.", "I'll give it to my brother. He'll never see it coming.",
    "It smells like danger and strawberries."],
  ["It glows at night and whispers about cheese.", "Is it a melon? Is it a platypus? YES.", "It floated off my hand! Come back, Melonpus!", "It says it's from the moon. I believe it.",
    "It does a little moonwalk. Of course it does."],
  ["It wears a crown. I must bow. Yes, Your Squashiness.", "It told me to call it Your Majesty. So I did.", "It wants a tiny castle. I'm building it one.", "It laughed a big pumpkin laugh. HO HO SQUASH!",
    "It just knighted my sock."],
  ["It's golden, it's cursed, it's PERFECT.", "Every fig has a little bill! Every! Single! One!", "My house will be haunted, but fancy.", "It told me my future. My future is… platypus.",
    "I sold my car for this. I regret nothing."],
];
// a customer's own little flourish before the line (who says it is shown as the bubble's name)
export const NO_STOCK_LINE = "Ooh, a garden! I'll wait for something cursed and cute.";
