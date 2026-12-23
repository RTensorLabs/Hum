"use strict";
// Decides which YouTube recording is the one a Spotify song names. The rules are the same as in the Android app's
// SpotifyRecordingMatch.kt, and both read their words from song-title-words.json.
const createSongMatching = vocabulary => {
  const letters = {ø: "o", ł: "l", đ: "d", ß: "ss", æ: "ae", œ: "oe", ı: "i", "&": " and "};
  const quote = /[「『]([^」』]+)[」』]/, bracket = /\(([^()]*)\)/, dash = /\s+(?:[-–—]+|\|)\s+/, composerLead = /^([^:()|]+?)(?::|\s[-–—])\s+(\S.*)$/;
  const guestTail = /\s(?:feat\.?|ft\.?|featuring)\s+(.*)$/i, guestTag = /^\s*(?:feat\.?|ft\.?|featuring|with)\s+(.*)$/i, filmTag = /^\s*from\s+(.*)$/i;
  // "x" and "y" join two names only when another name follows: "Lil Nas X & Jack Harlow".
  const names = /\s+(?:feat\.?|ft\.?|and|with|[xy](?=\s+[\p{L}\p{N}])(?!\s+(?:feat\.?|ft\.?|and|with|[xy])\s))\s+|[,;&/、，]/iu;
  const year = /^(?:19|20)\d\d$/, ordinal = /^\d+(?:st|nd|rd|th)$/, roman = /^(?=.)(x{0,3})(ix|iv|v?i{0,3})$/, numbered = /\d/;
  // Share of a song's length the two services may differ by, and its bounds in milliseconds.
  const tolerance = (share, least, most) => length => Math.max(least, Math.min(most, length * share));
  const lengthOfSame = tolerance(0.02, 2500, 6000), lengthOfRelabelled = tolerance(0.03, 4000, 8000);
  const toTheSecond = 2000; // YouTube Music gives whole seconds.
  const otherCut = 0.25; // The same song by the same artist, shorter or longer.
  const likeness = 0.9, labelStep = 1, unsaidStep = 3, cutStep = 10, missingArtistStep = 0.1, secondStep = 0.01, extraArtistStep = 0.5;

  const plain = value => {
    const text = String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]+/g, "").toLowerCase().replace(/[\u0300-\u036f\u200b-\u200f\u2060\ufe00-\ufe0f\ufeff]+/g, "")
      .replace(/['’‘`´ʼ]/g, "").replace(/(?<=\p{L})\$(?=\p{L})/gu, "s").replace(/(?<=\p{L})!(?=\p{L})/gu, "i")
      .replace(/(?<![\p{L}\p{N}])(?:\p{L}\.){2,}/gu, initials => initials.replaceAll(".", "") + " ");
    return text.replace(/[øłđßæœı&]/g, letter => letters[letter]).replace(/[^\p{L}\p{N}\p{M}]+/gu, " ").trim();
  };
  // A name made only of signs ("$$$", "!!!") is compared as it is written.
  const text = value => plain(value) || String(value || "").trim().toLowerCase();
  const split = value => value.split(" ").filter(Boolean);
  const set = words => new Set(words.map(plain));
  const parts = new Map(Object.entries(vocabulary.parts)), numbers = new Map(vocabulary.numbers.map((word, at) => [word, String(at)]));
  const fromRoman = word => {
    const values = {i: 1, v: 5, x: 10};
    return [...word].reduce((sum, letter, at) => sum + (values[letter] < (values[word[at + 1]] || 0) ? -values[letter] : values[letter]), 0);
  };
  /** The words of a title, with "Pt. II", "Part Two" and "part 2" all read as "part2". */
  const titleWords = value => {
    const said = split(value), result = [];
    for (let at = 0; at < said.length; at++) {
      const next = said[at + 1], part = next && parts.get(said[at]);
      const count = part && (/^\d+$/.test(next) ? String(Number(next)) : numbers.get(next) || (roman.test(next) ? String(fromRoman(next)) : null));
      if (count) { result.push(part + count); at++; } else result.push(said[at] === "n" ? "and" : said[at]);
    }
    return result;
  };
  const labels = set(vocabulary.labels), silent = set(vocabulary.silentLabels), decoration = set(vocabulary.decoration), named = set(vocabulary.named);
  const imitation = set(vocabulary.imitation), sameActWords = set(vocabulary.sameActWords), fillers = set(vocabulary.fillers), sections = set(vocabulary.sections);
  const sameLabel = new Map(Object.entries(vocabulary.sameLabel).map(([word, label]) => [plain(word), label]));
  // Scripts written without spaces: the word can be anywhere in the text.
  const unspaced = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;
  const terms = [];
  const addTerm = (term, kind) => { const value = plain(term); if (value) terms.push({value, kind, words: split(value), anywhere: unspaced.test(value)}); };
  for (const [kind, list] of Object.entries(vocabulary.kinds)) for (const term of list) addTerm(term, kind);
  // Every language, by its English and its own name, from the system: "(Hindi)" or "- Spanish Version" is a recording of its own.
  const alphabet = [..."abcdefghijklmnopqrstuvwxyz"], english = new Intl.DisplayNames(["en"], {type: "language", fallback: "none"});
  for (const code of alphabet.flatMap(a => alphabet.map(b => a + b))) {
    const name = english.of(code);
    if (!name || !/^\p{L}{3,}$/u.test(name)) continue;
    addTerm(name, "language " + code);
    const own = new Intl.DisplayNames([code], {type: "language", fallback: "none"}).of(code);
    if (own && /^[\p{L}\p{M}]{3,}$/u.test(own) && own.toLowerCase() !== name.toLowerCase()) addTerm(own, "language " + code);
  }
  terms.sort((a, b) => b.words.length - a.words.length);
  const kindWords = new Set(terms.filter(term => term.words.length === 1).map(term => term.value));
  const tellsApart = word => numbered.test(word) || roman.test(word) || kindWords.has(word) || named.has(word);

  const artists = value => String(value || "").split(names).map(name => text(name).replace(/ topic$/, "").replace(/^the /, "").trim()).filter(Boolean);
  const spelling = (a, b) => { // Edit distance, for "color" and "colour".
    let row = Array.from({length: b.length + 1}, (_, at) => at);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    return row[b.length];
  };
  const near = (a, b) => !tellsApart(a) && !tellsApart(b) && Math.min(a.length, b.length) >= 5 && spelling(a, b) <= 1;
  /** The words only one of the two has. */
  const leftover = (a, b) => {
    const x = [...a], y = [...b];
    for (let at = x.length - 1; at >= 0; at--) { const same = y.indexOf(x[at]); if (same >= 0) { x.splice(at, 1); y.splice(same, 1); } }
    let respelled = false;
    for (let at = x.length - 1; at >= 0; at--) { const same = y.findIndex(word => near(x[at], word)); if (same >= 0) { x.splice(at, 1); y.splice(same, 1); respelled = true; } }
    const real = list => list.filter(word => !fillers.has(word));
    return {mine: real(x), theirs: real(y), respelled};
  };

  /** "same", "respelled", "unsaid" when one has a word more than the other, or null for two different names. */
  const compared = (a, b) => {
    if (a.join("") === b.join("")) return "same";
    const {mine, theirs, respelled} = leftover(a, b), only = [...mine, ...theirs], all = a.length + b.length;
    if (!only.length) return respelled ? "respelled" : "same";
    return mine.length && theirs.length || only.some(tellsApart) || (all - only.length) / all < likeness ? null : "unsaid";
  };

  // Classical titles: "Debussy: Suite bergamasque, L. 75: 3. Clair de lune" is the work, its number in a catalogue, and the movement.
  const movementNumber = /(?::|\s[-–—])\s+(\d{1,2}|[ivx]+)\.\s+(?=\S)/gi, nickname = /["“”„]([^"“”„]+)["“”„]/g;
  const catalogues = new Map([...vocabulary.shortCatalogues.map(word => [word, word]), ...Object.entries(vocabulary.catalogues)]);
  const catalogueNumber = new RegExp(`(?:,\\s*(${[...catalogues.keys()].join("|")})|\\s(${Object.keys(vocabulary.catalogues).join("|")}))\\.?\\s*((?:[ivx]+[a-z]?:)?\\d+[a-z]?(?:/\\d+)?)(?![\\p{L}\\p{N}])`, "giu");
  const movementWords = set(vocabulary.movements);
  /** Whether a movement's name says which piece it is: every sonata has an "Allegro". */
  const tellsPiece = words => words.some(word => !movementWords.has(word) && !sections.has(word) && !fillers.has(word) && !numbered.test(word));

  const read = raw => {
    const catalogue = new Map(), nicknames = [];
    let numberedMovement = false;
    raw = String(raw || "").replace(movementNumber, (_, number) => { numberedMovement = true; return `: no ${number} `; })
      .replace(catalogueNumber, (_, after, anywhere, number) => { catalogue.set(catalogues.get((after || anywhere).toLowerCase()), number.toLowerCase()); return ""; });
    if (numberedMovement || catalogue.size) raw = raw.replace(nickname, (_, name) => { nicknames.push(name); return " "; });
    const guests = [], films = [], kinds = new Set(), details = [], label = new Set(), subtitle = [], tagged = [], tags = [];
    const withoutGuest = value => {
      const found = guestTail.exec(value);
      if (found) guests.push(...artists(found[1]));
      return found ? value.slice(0, found.index) : value;
    };
    let rest = raw.replace(/[（［【〔〈《[]/g, "(").replace(/[）］】〕〉》\]]/g, ")").replace(/\bm\/v\b/gi, "mv").trim();
    // "(Everything I Do) I Do It for You": brackets at the start belong to the name.
    const first = bracket.exec(rest);
    if (first?.index === 0 && plain(rest.slice(first[0].length).replace(bracket, ""))) rest = first[1] + " " + rest.slice(first[0].length);
    for (let found; (found = bracket.exec(rest));) {
      if (!plain(rest.replace(found[0], ""))) break; // Nothing else is left: the name itself is in brackets.
      tags.push(found[1]); rest = rest.slice(0, found.index) + " " + rest.slice(found.index + found[0].length);
    }
    const [lead, ...more] = rest.split(dash);
    const name = withoutGuest(lead).trim().replace(/\s+/g, " "), core = titleWords(text(name));
    const work = name.lastIndexOf(": "), movement = work < 0 ? core : titleWords(text(name.slice(work + 2)));
    if (work >= 0 && /^no\d+$/.test(movement[0] || "")) movement.shift();
    for (const tag of [...tags, ...nicknames, ...more].map(withoutGuest)) {
      const guest = guestTag.exec(tag);
      if (guest) { if (split(plain(guest[1])).some(word => !decoration.has(word))) guests.push(...artists(guest[1])); continue; }
      for (const piece of tag.split(/[/;|]/)) {
        const film = filmTag.exec(piece);
        if (film) { if (plain(film[1])) films.push(titleWords(plain(film[1]))); continue; }
        let said = titleWords(plain(piece)).filter(word => !decoration.has(word));
        const decorated = said.length < titleWords(plain(piece)).length;
        if (!said.length || said.every(word => /^\d+$/.test(word) && !year.test(word)) && decorated) continue;
        const found = new Set();
        for (const term of terms) {
          if (term.anywhere) {
            if (said.some(word => word.includes(term.value))) { found.add(term.kind); said = said.filter(word => !word.includes(term.value)); }
            continue;
          }
          const at = said.findIndex((_, index) => term.words.every((word, offset) => said[index + offset] === word));
          if (at >= 0) { found.add(term.kind); said.splice(at, term.words.length); }
        }
        const hasLabel = said.some(word => labels.has(word)), isNamed = said.some(word => named.has(word));
        const other = said.filter(word => !labels.has(word) && !named.has(word) && !fillers.has(word));
        if (found.size) {
          for (const kind of found) kinds.add(kind);
          details.push(...other); tagged.push(...found, ...other);
        } else if (other.every(word => hasLabel && (year.test(word) || ordinal.test(word)))) {
          for (const word of said) if (!silent.has(word) && !fillers.has(word)) label.add(sameLabel.get(word) || word);
        } else {
          const counted = other.filter(word => numbered.test(word) && !year.test(word)), unknown = other.filter(word => !counted.includes(word));
          for (const word of counted) kinds.add(word);
          if (isNamed && unknown.length) { kinds.add("version"); details.push(...unknown); } else subtitle.push(...unknown);
          tagged.push(...other, ...(isNamed ? said.filter(word => named.has(word) && !silent.has(word)) : []));
        }
      }
    }
    return {name, core, movement, hasWork: work >= 0, catalogue, guests, films, kinds: [...kinds].sort().join(), details, subtitle, label: [...label].sort().join(), whole: [...core.map(word => terms.find(term => term.value === word)?.kind || word), ...tagged].filter(word => !silent.has(word) && !fillers.has(word)).sort()};
  };

  const sameWords = (a, b) => a.replaceAll(" ", "") === b.replaceAll(" ", "");
  /** "Dave Brubeck" and "The Dave Brubeck Quartet", but never a tribute act. */
  const sameAct = (a, b, respelled = true) => {
    if (sameWords(a, b)) return true;
    const [small, large] = [split(a), split(b)].sort((x, y) => x.length - y.length);
    const alike = (x, y) => { let at = 0; while (at < x.length && x[at] === y[at]) at++; return x === y || near(x, y) || at >= 5 && at >= Math.min(x.length, y.length) * 0.75; };
    if (small.length === large.length) return respelled && small.every((word, at) => alike(word, large[at]));
    return small.length >= 2 && small.every(word => large.includes(word)) && large.every(word => small.includes(word) || sameActWords.has(word));
  };
  const said = song => ` ${text(song.title + " " + (song.artist || ""))} `;
  /** How far a song is from the item: null when it is another recording, 0 when both services say the same, more for each thing only one says. */
  const distance = (item, song) => {
    const length = Number(item.durationMs), apart = Math.abs(length - Number(song.durationMs));
    if (!(length > 0) || !(Number(song.durationMs) > 0) || apart > Math.max(length * otherCut, lengthOfRelabelled(length))) return null;
    const a = read(item.title), b = read(song.title);
    let steps = a.label === b.label ? 0 : labelStep, unsaid = false, respelled = false, shortened = false, withoutWork = false;
    if ([...a.catalogue].some(([kind, number]) => b.catalogue.has(kind) && b.catalogue.get(kind) !== number)) return null;
    if (a.whole.join(" ") !== b.whole.join(" ")) {
      if (a.kinds !== b.kinds) return null;
      // The names alone, or all the words when one title uses a dash where the other has none.
      let name = compared(a.core, b.core), rest = [leftover(a.details, b.details), leftover(a.subtitle, b.subtitle)];
      if (!name && a.hasWork !== b.hasWork && tellsPiece(a.movement) && compared(a.movement, b.movement) === "same") { name = "same"; shortened = withoutWork = true; }
      if (!name) { name = compared(a.whole, b.whole); rest = []; }
      if (!name) return null;
      if (name === "unsaid") unsaid = true; else if (name === "respelled") { respelled = true; steps += labelStep; }
      // Which remix, which concert, which subtitle: two different answers are two recordings, one answer leaves a doubt.
      if (rest.some(({mine, theirs}) => mine.length && theirs.length)) return null;
      if (rest.some(({mine, theirs}) => mine.length || theirs.length)) unsaid = true;
    }
    if ([...a.catalogue.keys()].sort().join() !== [...b.catalogue.keys()].sort().join()) shortened = true;
    if (a.films.length && b.films.length && !a.films.some(x => b.films.some(y => { const {mine, theirs} = leftover(x, y); return !mine.length || !theirs.length; }))) return null;
    const saidA = said(item), saidB = said(song), missing = (list, where) => list.some(name => !where.includes(` ${name} `));
    if (missing(b.guests, saidA) || missing(split(text(song.artist)).filter(word => imitation.has(word)), saidA)) return null;
    if (missing(a.guests, saidB)) unsaid = true;
    const mine = artists(item.artist), theirs = artists(song.artist), everyone = [...mine, ...a.guests], credited = [...theirs, ...b.guests];
    const absent = mine.filter(x => !credited.some(y => sameAct(x, y))), extra = theirs.filter(y => !everyone.some(x => sameAct(x, y)));
    // One shared name is not enough: every performance of a symphony credits its composer.
    if (absent.length === mine.length || absent.length && extra.length) return null;
    // Without its work or catalogue number a piece is only known by who plays it; the composer, named first, may be left out too.
    if (shortened && (extra.length || absent.some(name => withoutWork || name !== mine[0]))) return null;
    if (!theirs.some(name => sameWords(name, mine[0]))) steps += labelStep;
    // A letter apart can be a spelling ("color") or another name altogether ("Stars" and "Scars", "Prince" and "Princess").
    if (!mine.some(x => credited.some(y => sameAct(x, y, false)))) respelled = true;
    if (absent.length || extra.length) steps += extra.length ? extraArtistStep : Math.min(extraArtistStep, absent.length * missingArtistStep);
    const most = unsaid ? toTheSecond : shortened || steps >= labelStep ? lengthOfRelabelled(length) : lengthOfSame(length);
    // Of two that are otherwise alike, the one closer in length.
    if (apart <= most) return steps + Math.floor(apart / 1000) * secondStep + (unsaid || respelled || shortened ? unsaidStep : 0);
    // Not this very recording, but the artist's own song in another length.
    if (unsaid || respelled || shortened || a.kinds || absent.length || extra.length || apart > length * otherCut || a.core.every(word => sections.has(word))) return null;
    return cutStep * (1 + apart / length) + steps;
  };
  // Videos are often titled "Artist - Song", or "Artist「Song」" in Japan.
  const withoutArtist = song => {
    const title = String(song.title || ""), by = artists(song.artist);
    const isArtist = value => { const named = artists(value); return named.length > 0 && named.every(name => by.includes(name)); };
    const quoted = quote.exec(title), after = quoted && plain(title.slice(quoted.index + quoted[0].length));
    if (quoted && isArtist(title.slice(0, quoted.index)) && split(after).every(word => decoration.has(word))) return {...song, title: quoted[1]};
    const lead = dash.exec(title);
    return lead && isArtist(title.slice(0, lead.index)) ? {...song, title: title.slice(lead.index + lead[0].length)} : song;
  };
  /** "Debussy" and "J.S. Bach" for "Claude Debussy" and "Johann Sebastian Bach". */
  const isComposer = (lead, artist) => {
    const said = split(plain(lead)), full = split(artist), first = said.slice(0, -1), others = full.slice(0, -1);
    return said.length > 0 && said.at(-1) === full.at(-1) && (first.every(word => others.includes(word)) || first.join("") === others.map(word => word[0]).join(""));
  };
  /** The composer is an artist on one service and the start of the title on the other. Only for a performer both name: a stranger's upload is not the artist's. */
  const withoutComposer = (song, other) => {
    const found = composerLead.exec(String(song.title || "")), own = artists(song.artist), theirs = artists(other.artist);
    const composer = found && [...own, ...theirs].find(name => isComposer(found[1], name));
    if (!composer || !own.some(x => x !== composer && theirs.some(y => y !== composer && sameAct(x, y)))) return song;
    return {...song, title: found[2], artist: own.includes(composer) ? song.artist : `${song.artist}, ${composer}`};
  };
  /** The recording to play for the item: the closest one, and of equals the one listed first. `sure` when nothing speaks against it. */
  const closest = (item, candidates) => {
    let found, least = Infinity;
    for (const song of candidates) {
      const named = withoutArtist(song), steps = distance(withoutComposer(item, named), withoutComposer(named, item)) ?? Infinity;
      if (steps < least) { least = steps; found = song; }
    }
    return found && {song: found, sure: least < unsaidStep, exact: least < labelStep};
  };
  /** A second, shorter search for when the full title and every artist found nothing. */
  const plainQuery = item => (read(item.title).name + " " + String(item.artist || "").split(", ")[0]).trim();
  return {distance, closest, best: (item, candidates) => closest(item, candidates)?.song, plainQuery, read};
};
