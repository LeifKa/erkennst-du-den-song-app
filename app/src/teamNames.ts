// Suggestions for the 🎲 button on the join screen — party teams rarely have
// a name ready when they pick up the phone.

const ADJECTIVES = [
  "Wilde",
  "Laute",
  "Tanzende",
  "Singende",
  "Flinke",
  "Schiefe",
  "Glitzernde",
  "Verpeilte",
  "Coole",
  "Rockende",
  "Summende",
  "Groovende",
];

const NOUNS = [
  "Füchse",
  "Bären",
  "Kassetten",
  "Ohrwürmer",
  "Lautsprecher",
  "Hamster",
  "Schallplatten",
  "Pinguine",
  "Bassisten",
  "Diskokugeln",
  "Kängurus",
  "Mikrofone",
];

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function randomTeamName(): string {
  return `${pick(ADJECTIVES)} ${pick(NOUNS)}`;
}
