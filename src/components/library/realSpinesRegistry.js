// Curated offline real book spine images matched cleanly by id or normalized title.
// Kept separate from pure-node bookSpinePalette.js so Vite bundles these .webp files cleanly.
import aCurseForTrueLoveSpine from '../../assets/spines/a-curse-for-true-love.webp';
import aFireEndlessSpine from '../../assets/spines/a-fire-endless.webp';
import aRiverEnchantedSpine from '../../assets/spines/a-river-enchanted.webp';
import alchemisedSpine from '../../assets/spines/alchemised.webp';
import begBorrowOrStealSpine from '../../assets/spines/beg-borrow-or-steal.webp';
import belladonnaSpine from '../../assets/spines/belladonna.webp';
import betterThanTheMoviesSpine from '../../assets/spines/better-than-the-movies.webp';
import bettingOnYouSpine from '../../assets/spines/betting-on-you.webp';
import caravalSpine from '../../assets/spines/caraval.webp';
import crookedKingdomSpine from '../../assets/spines/crooked-kingdom.webp';
import divineRivalsSpine from '../../assets/spines/divine-rivals.webp';
import dontBeInLoveSpine from '../../assets/spines/dont-be-in-love.webp';
import emilyWildesCompendiumOfLostTalesSpine from '../../assets/spines/emily-wildes-compendium-of-lost-tales.webp';
import emilyWildesEncyclopaediaOfFaeriesSpine from '../../assets/spines/emily-wildes-encyclopaedia-of-faeries.webp';
import emilyWildesMapOfTheOtherlandsSpine from '../../assets/spines/emily-wildes-map-of-the-otherlands.webp';
import fakeSkatingSpine from '../../assets/spines/fake-skating.webp';
import finaleSpine from '../../assets/spines/finale.webp';
import foxgloveSpine from '../../assets/spines/foxglove.webp';
import funnyStorySpine from '../../assets/spines/funny-story.webp';
import heartlessHunterSpine from '../../assets/spines/heartless-hunter.webp';
import holdingUpTheUniverseSpine from '../../assets/spines/holding-up-the-universe.webp';
import ifYouCouldSeeTheSunSpine from '../../assets/spines/if-you-could-see-the-sun.webp';
import inYourDreamsSpine from '../../assets/spines/in-your-dreams.webp';
import legendarySpine from '../../assets/spines/legendary.webp';
import loveAndGelatoSpine from '../../assets/spines/love-and-gelato.webp';
import loveAndLuckSpine from '../../assets/spines/love-and-luck.webp';
import loveAndOtherWordsSpine from '../../assets/spines/love-and-other-words.webp';
import loveTheoreticallySpine from '../../assets/spines/love-theoretically.webp';
import lunaAndTheLieSpine from '../../assets/spines/luna-and-the-lie.webp';
import nothingLikeTheMoviesSpine from '../../assets/spines/nothing-like-the-movies.webp';
import onceUponABrokenHeartSpine from '../../assets/spines/once-upon-a-broken-heart.webp';
import oneDarkWindowSpine from '../../assets/spines/one-dark-window.webp';
import pickingDaisiesOnSundaysSpine from '../../assets/spines/picking-daisies-on-sundays.webp';
import practiceMakesPerfectSpine from '../../assets/spines/practice-makes-perfect.webp';
import rebelWitchSpine from '../../assets/spines/rebel-witch.webp';
import ruthlessVowsSpine from '../../assets/spines/ruthless-vows.webp';
import sixOfCrowsSpine from '../../assets/spines/six-of-crows.webp';
import soThisIsLoveSpine from '../../assets/spines/so-this-is-love.webp';
import spectacularSpine from '../../assets/spines/spectacular.webp';
import theBalladOfNeverAfterSpine from '../../assets/spines/the-ballad-of-never-after.webp';
import theCruelPrinceSpine from '../../assets/spines/the-cruel-prince.webp';
import theLoveHypothesisSpine from '../../assets/spines/the-love-hypothesis.webp';
import theQueenOfNothingSpine from '../../assets/spines/the-queen-of-nothing.webp';
import theSevenYearSlipSpine from '../../assets/spines/the-seven-year-slip.webp';
import theSunAndTheStarmakerSpine from '../../assets/spines/the-sun-and-the-starmaker.webp';
import theSwordOfKaigenSpine from '../../assets/spines/the-sword-of-kaigen.webp';
import theWickedKingSpine from '../../assets/spines/the-wicked-king.webp';
import twoTwistedCrownsSpine from '../../assets/spines/two-twisted-crowns.webp';
import wisteriaSpine from '../../assets/spines/wisteria.webp';
import youDeserveEachOtherSpine from '../../assets/spines/you-deserve-each-other.webp';
import yoursTrulySpine from '../../assets/spines/yours-truly.webp';

function normalizeSpineTitle(raw = '') {
  return String(raw)
    .toLowerCase()
    .replace(/[’‘`']/g, '')
    .replace(/&/g, ' and ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/:.*$/, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CURATED_SPINES = [
  {
    ids: ["15089644"],
    match: ["a curse for true love"],
    imageUrl: aCurseForTrueLoveSpine,
    width: null,
    height: null,
  },
  {
    ids: ["13533959"],
    match: ["a fire endless"],
    imageUrl: aFireEndlessSpine,
    width: null,
    height: null,
  },
  {
    ids: ["12638430"],
    match: ["a river enchanted"],
    imageUrl: aRiverEnchantedSpine,
    width: null,
    height: null,
  },
  {
    ids: ["15137810"],
    match: ["alchemised"],
    imageUrl: alchemisedSpine,
    width: null,
    height: null,
  },
  {
    ids: ["14840894"],
    match: ["beg borrow or steal"],
    imageUrl: begBorrowOrStealSpine,
    width: null,
    height: null,
  },
  {
    ids: ["12905843"],
    match: ["belladonna"],
    imageUrl: belladonnaSpine,
    width: null,
    height: null,
  },
  {
    ids: ["14391695"],
    match: ["better than the movies"],
    imageUrl: betterThanTheMoviesSpine,
    width: null,
    height: null,
  },
  {
    ids: ["13773782"],
    match: ["betting on you"],
    imageUrl: bettingOnYouSpine,
    width: null,
    height: null,
  },
  {
    ids: ["7990753"],
    match: ["caraval"],
    imageUrl: caravalSpine,
    width: null,
    height: null,
  },
  {
    ids: ["12667428"],
    match: ["crooked kingdom"],
    imageUrl: crookedKingdomSpine,
    width: null,
    height: null,
  },
  {
    ids: ["13268161"],
    match: ["divine rivals"],
    imageUrl: divineRivalsSpine,
    width: null,
    height: null,
  },
  {
    ids: ["don't-be-in-love"],
    match: ["dont be in love"],
    imageUrl: dontBeInLoveSpine,
    width: null,
    height: null,
  },
  {
    ids: ["14845203"],
    match: ["emily wildes compendium of lost tales"],
    imageUrl: emilyWildesCompendiumOfLostTalesSpine,
    width: null,
    height: null,
  },
  {
    ids: ["13131596"],
    match: ["emily wildes encyclopaedia of faeries"],
    imageUrl: emilyWildesEncyclopaediaOfFaeriesSpine,
    width: null,
    height: null,
  },
  {
    ids: ["14562407"],
    match: ["emily wildes map of the otherlands"],
    imageUrl: emilyWildesMapOfTheOtherlandsSpine,
    width: null,
    height: null,
  },
  {
    ids: ["15139935"],
    match: ["fake skating"],
    imageUrl: fakeSkatingSpine,
    width: null,
    height: null,
  },
  {
    ids: ["8802288"],
    match: ["finale"],
    imageUrl: finaleSpine,
    width: null,
    height: null,
  },
  {
    ids: ["14374844"],
    match: ["foxglove"],
    imageUrl: foxgloveSpine,
    width: null,
    height: null,
  },
  {
    ids: ["14625690"],
    match: ["funny story"],
    imageUrl: funnyStorySpine,
    width: null,
    height: null,
  },
  {
    ids: ["15115321"],
    match: ["heartless hunter"],
    imageUrl: heartlessHunterSpine,
    width: null,
    height: null,
  },
  {
    ids: ["8841085"],
    match: ["holding up the universe"],
    imageUrl: holdingUpTheUniverseSpine,
    width: null,
    height: null,
  },
  {
    ids: ["12954164"],
    match: ["if you could see the sun"],
    imageUrl: ifYouCouldSeeTheSunSpine,
    width: null,
    height: null,
  },
  {
    ids: ["12366237"],
    match: ["in your dreams"],
    imageUrl: inYourDreamsSpine,
    width: null,
    height: null,
  },
  {
    ids: ["9242465"],
    match: ["legendary"],
    imageUrl: legendarySpine,
    width: null,
    height: null,
  },
  {
    ids: ["8074552"],
    match: ["love and gelato"],
    imageUrl: loveAndGelatoSpine,
    width: null,
    height: null,
  },
  {
    ids: ["9227891"],
    match: ["love and luck"],
    imageUrl: loveAndLuckSpine,
    width: null,
    height: null,
  },
  {
    ids: ["15100497"],
    match: ["love and other words"],
    imageUrl: loveAndOtherWordsSpine,
    width: null,
    height: null,
  },
  {
    ids: ["13264824"],
    match: ["love theoretically"],
    imageUrl: loveTheoreticallySpine,
    width: null,
    height: null,
  },
  {
    ids: ["10326208"],
    match: ["luna and the lie"],
    imageUrl: lunaAndTheLieSpine,
    width: null,
    height: null,
  },
  {
    ids: ["15150672"],
    match: ["nothing like the movies"],
    imageUrl: nothingLikeTheMoviesSpine,
    width: null,
    height: null,
  },
  {
    ids: ["15174244"],
    match: ["once upon a broken heart"],
    imageUrl: onceUponABrokenHeartSpine,
    width: null,
    height: null,
  },
  {
    ids: ["12431959"],
    match: ["one dark window"],
    imageUrl: oneDarkWindowSpine,
    width: null,
    height: null,
  },
  {
    ids: ["15107508"],
    match: ["picking daisies on sundays"],
    imageUrl: pickingDaisiesOnSundaysSpine,
    width: null,
    height: null,
  },
  {
    ids: ["13220855"],
    match: ["practice makes perfect"],
    imageUrl: practiceMakesPerfectSpine,
    width: null,
    height: null,
  },
  {
    ids: ["15166152"],
    match: ["rebel witch"],
    imageUrl: rebelWitchSpine,
    width: null,
    height: null,
  },
  {
    ids: ["14572083"],
    match: ["ruthless vows"],
    imageUrl: ruthlessVowsSpine,
    width: null,
    height: null,
  },
  {
    ids: ["14813307"],
    match: ["six of crows"],
    imageUrl: sixOfCrowsSpine,
    width: null,
    height: null,
  },
  {
    ids: ["10641293"],
    match: ["so this is love"],
    imageUrl: soThisIsLoveSpine,
    width: null,
    height: null,
  },
  {
    ids: ["15155801"],
    match: ["spectacular"],
    imageUrl: spectacularSpine,
    width: null,
    height: null,
  },
  {
    ids: ["15089716"],
    match: ["the ballad of never after"],
    imageUrl: theBalladOfNeverAfterSpine,
    width: null,
    height: null,
  },
  {
    ids: ["8361789"],
    match: ["the cruel prince"],
    imageUrl: theCruelPrinceSpine,
    width: null,
    height: null,
  },
  {
    ids: ["10601402"],
    match: ["the love hypothesis"],
    imageUrl: theLoveHypothesisSpine,
    width: null,
    height: null,
  },
  {
    ids: ["9146990"],
    match: ["the queen of nothing"],
    imageUrl: theQueenOfNothingSpine,
    width: null,
    height: null,
  },
  {
    ids: ["15098632"],
    match: ["the seven year slip"],
    imageUrl: theSevenYearSlipSpine,
    width: null,
    height: null,
  },
  {
    ids: ["15234911"],
    match: ["the sun and the starmaker"],
    imageUrl: theSunAndTheStarmakerSpine,
    width: null,
    height: null,
  },
  {
    ids: ["the-sword-of-kaigen"],
    match: ["the sword of kaigen"],
    imageUrl: theSwordOfKaigenSpine,
    width: null,
    height: null,
  },
  {
    ids: ["8361788"],
    match: ["the wicked king"],
    imageUrl: theWickedKingSpine,
    width: null,
    height: null,
  },
  {
    ids: ["15166099"],
    match: ["two twisted crowns"],
    imageUrl: twoTwistedCrownsSpine,
    width: null,
    height: null,
  },
  {
    ids: ["14680501"],
    match: ["wisteria"],
    imageUrl: wisteriaSpine,
    width: null,
    height: null,
  },
  {
    ids: ["9335238"],
    match: ["you deserve each other"],
    imageUrl: youDeserveEachOtherSpine,
    width: null,
    height: null,
  },
  {
    ids: ["13186198"],
    match: ["yours truly"],
    imageUrl: yoursTrulySpine,
    width: null,
    height: null,
  },
];

const SPINES_BY_ID = new Map();
const SPINES_BY_EXACT_TITLE = new Map();
const SPINES_PREFIX_ENTRIES = [];

for (const entry of CURATED_SPINES) {
  if (Array.isArray(entry.ids)) {
    for (const id of entry.ids) {
      const key = String(id).trim().toLowerCase();
      if (key && !SPINES_BY_ID.has(key)) SPINES_BY_ID.set(key, entry);
    }
  }
  if (Array.isArray(entry.match)) {
    for (const rawKey of entry.match) {
      const key = normalizeSpineTitle(rawKey);
      if (key && !SPINES_BY_EXACT_TITLE.has(key)) SPINES_BY_EXACT_TITLE.set(key, entry);
      if (key) SPINES_PREFIX_ENTRIES.push({ key: `${key} `, entry });
    }
  }
}

export function resolveBookRealSpine(book) {
  if (!book) return null;
  // User explicitly saved a custom uploaded/URL spine photo
  if (book?.spine?.imageUrl) {
    return {
      imageUrl: book.spine.imageUrl,
      width: null,
      height: null,
      isCustom: true,
    };
  }
  // User explicitly disabled curated spine photo via Reset or swatch pick
  if (book?.spine?.disableCuratedSpine) return null;

  const bookId = String(book.id || '').trim().toLowerCase();
  if (bookId) {
    const byId = SPINES_BY_ID.get(bookId);
    if (byId) {
      return {
        imageUrl: byId.imageUrl,
        width: byId.width,
        height: byId.height,
        isCurated: true,
      };
    }
  }

  const norm = normalizeSpineTitle(book.title);
  if (norm) {
    const exact = SPINES_BY_EXACT_TITLE.get(norm);
    if (exact) {
      return {
        imageUrl: exact.imageUrl,
        width: exact.width,
        height: exact.height,
        isCurated: true,
      };
    }
    for (let i = 0; i < SPINES_PREFIX_ENTRIES.length; i += 1) {
      const item = SPINES_PREFIX_ENTRIES[i];
      if (norm.startsWith(item.key)) {
        return {
          imageUrl: item.entry.imageUrl,
          width: item.entry.width,
          height: item.entry.height,
          isCurated: true,
        };
      }
    }
  }
  return null;
}
