import { LIMITS } from "@watchalong/shared";

const ADJECTIVES = [
  "Sleepy", "Cosmic", "Spicy", "Sneaky", "Turbo", "Chill", "Salty", "Lucky", "Hyper", "Fuzzy",
  "Crispy", "Mighty", "Silent", "Golden", "Wobbly", "Feral", "Clutch", "Cozy", "Grumpy", "Electric",
  "Midnight", "Neon", "Lazy", "Bouncy", "Rogue", "Velvet", "Toasty", "Frosty", "Zesty", "Snacky",
];

const NOUNS = [
  "Goblin", "Panda", "Otter", "Falcon", "Noodle", "Potato", "Raccoon", "Wizard", "Taco", "Penguin",
  "Gremlin", "Llama", "Pigeon", "Dragon", "Muffin", "Ninja", "Capybara", "Koala", "Pickle", "Yeti",
  "Mango", "Comet", "Walrus", "Badger", "Nugget", "Phoenix", "Sloth", "Biscuit", "Hamster", "Kraken",
];

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

/** A fun two-word name like "Sleepy Goblin", different from `previous` when possible. */
export function randomName(previous?: string): string {
  for (let i = 0; i < 10; i++) {
    const name = `${pick(ADJECTIVES)} ${pick(NOUNS)}`;
    if (name.length <= LIMITS.nameMax && name !== previous) return name;
  }
  return pick(NOUNS);
}
