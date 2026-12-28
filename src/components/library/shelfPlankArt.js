// Hand-painted edge-to-edge architectural bookshelf plank & vertical cabinet pillar textures.
import shelfBrassImg from '../../assets/decor/shelves/shelf-brass.webp';
import shelfWalnutImg from '../../assets/decor/shelves/shelf-walnut.webp';
import shelfOakImg from '../../assets/decor/shelves/shelf-oak.webp';
import shelfEspressoImg from '../../assets/decor/shelves/shelf-espresso.webp';
import shelfCreamImg from '../../assets/decor/shelves/shelf-cream.webp';

import pillarBrassImg from '../../assets/decor/shelves/pillar-brass.webp';
import pillarWalnutImg from '../../assets/decor/shelves/pillar-walnut.webp';
import pillarOakImg from '../../assets/decor/shelves/pillar-oak.webp';
import pillarEspressoImg from '../../assets/decor/shelves/pillar-espresso.webp';
import pillarCreamImg from '../../assets/decor/shelves/pillar-cream.webp';

export const SHELF_PLANK_ART = Object.freeze({
  brass: { src: shelfBrassImg, pillar: pillarBrassImg, fit: 'fill', isLightWood: false },
  walnut: { src: shelfWalnutImg, pillar: pillarWalnutImg, fit: 'cover', isLightWood: false },
  oak: { src: shelfOakImg, pillar: pillarOakImg, fit: 'cover', isLightWood: true },
  espresso: { src: shelfEspressoImg, pillar: pillarEspressoImg, fit: 'fill', isLightWood: false },
  cream: { src: shelfCreamImg, pillar: pillarCreamImg, fit: 'cover', isLightWood: true },
});

export function resolveShelfPlankArt(finishId, diaryTheme = 'night') {
  if (finishId && SHELF_PLANK_ART[finishId]) return SHELF_PLANK_ART[finishId];
  if (diaryTheme === 'paper') return SHELF_PLANK_ART.oak;
  if (diaryTheme === 'pop') return SHELF_PLANK_ART.cream;
  return SHELF_PLANK_ART.brass;
}
