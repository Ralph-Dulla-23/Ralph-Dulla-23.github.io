import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { BsStarFill, BsHeartFill } from 'react-icons/bs';
import { getBookCoverUrl, getBookSpineStyle, getBookStableId } from './bookSpinePalette';
import { resolveBookRealSpine } from './realSpinesRegistry';
import { resolveBookRealCover } from './realCoversRegistry';
import { resolveShelfPlankArt } from './shelfPlankArt';
import { getBookClusterKey, resolveBookSeries } from '../../data/bookSeries';
import { DiaryBookCover } from '../ui/DiaryBookCover';
import { hasImageFailed, markImageFailed } from '../../lib/imageCache';
import { SHELF_PLANK_FINISHES, useDiaryTheme } from '../../context/DiaryThemeContext';

// Hand-painted transparent WebP botanical & dark-academia shelf illustrations (100% offline bundled)
import urnPalmImg from '../../assets/decor/urn-palm.webp';
import hangingVinePothosImg from '../../assets/decor/hanging-vine-pothos.webp';
import hangingVineIvyImg from '../../assets/decor/hanging-vine-ivy.webp';
import horizontalWireVineImg from '../../assets/decor/horizontal-wire-vine.webp';
import hangingShelfLightsImg from '../../assets/decor/hanging-shelf-lights.webp';
import pottedFernImg from '../../assets/decor/potted-fern.webp';
import studyCandleImg from '../../assets/decor/study-candle.webp';
import vintageLampImg from '../../assets/decor/vintage-lamp.webp';
import brassHourglassImg from '../../assets/decor/brass-hourglass.webp';
import ceramicMugImg from '../../assets/decor/ceramic-mug.webp';
import libraryCatImg from '../../assets/decor/library-cat.webp';
import libraryOwlImg from '../../assets/decor/library-owl.webp';
import bookCoverTextureImg from '../../assets/decor/book-cover-texture.webp';

function PaintedShelfSprite({
  src,
  height,
  maxWidth,
  intrinsicWidth,
  intrinsicHeight,
  glow = false,
  glowOffsetTop = '12%',
  sway = false,
  loading = 'lazy',
}) {
  return (
    <div
      aria-hidden="true"
      className="shrink-0 relative pointer-events-none select-none flex items-end justify-center"
      style={{ height: `${height}px`, maxWidth: maxWidth ? `${maxWidth}px` : undefined }}
    >
      {glow && (
        <div
          className="diary-decor-glow absolute left-1/2 -translate-x-1/2 rounded-full"
          style={{
            top: glowOffsetTop,
            width: `${Math.round(height * 1.15)}px`,
            height: `${Math.round(height * 0.9)}px`,
            background: 'radial-gradient(circle, var(--t-lamp), transparent 70%)',
          }}
        />
      )}
      <img
        src={src}
        alt=""
        width={intrinsicWidth}
        height={intrinsicHeight}
        loading={loading}
        decoding="async"
        className={`relative block h-full w-auto object-contain ${sway ? 'diary-decor-sway' : ''}`}
        style={{
          transformOrigin: sway ? '50% 78%' : undefined,
        }}
      />
    </div>
  );
}

PaintedShelfSprite.propTypes = {
  src: PropTypes.string.isRequired,
  height: PropTypes.number.isRequired,
  maxWidth: PropTypes.number,
  intrinsicWidth: PropTypes.number,
  intrinsicHeight: PropTypes.number,
  glow: PropTypes.bool,
  glowOffsetTop: PropTypes.string,
  sway: PropTypes.bool,
  loading: PropTypes.oneOf(['lazy', 'eager']),
};

export function ShelfPlantDecor({ compact = false }) {
  return (
    <PaintedShelfSprite
      src={urnPalmImg}
      height={compact ? 94 : 118}
      maxWidth={compact ? 74 : 94}
      intrinsicWidth={205}
      intrinsicHeight={280}
      sway
    />
  );
}

ShelfPlantDecor.propTypes = { compact: PropTypes.bool };

const EDISON_BULBS = Object.freeze([
  { left: '14%', top: '24%', dur: '3.9s', delay: '-0.4s' },
  { left: '31%', top: '44%', dur: '4.7s', delay: '-1.8s' },
  { left: '50%', top: '54%', dur: '4.2s', delay: '-3.1s' },
  { left: '69%', top: '44%', dur: '5.1s', delay: '-1.1s' },
  { left: '86%', top: '24%', dur: '4.4s', delay: '-2.6s' },
]);

const CAT_HEARTS = Object.freeze([
  { id: 'h1', left: '34%', dx: '-6px', dxEnd: '-14px', delay: '0ms', glyph: '♥' },
  { id: 'h2', left: '52%', dx: '5px', dxEnd: '10px', delay: '120ms', glyph: '✦' },
  { id: 'h3', left: '66%', dx: '10px', dxEnd: '18px', delay: '230ms', glyph: '♥' },
]);

const CABINET_MOTE_SEEDS = Object.freeze([
  { left: '12%', top: '24%', size: 2, dur: '11.4s', delay: '-2.1s' },
  { left: '29%', top: '62%', size: 3, dur: '13.8s', delay: '-6.4s' },
  { left: '46%', top: '38%', size: 2, dur: '9.6s', delay: '-4.2s' },
  { left: '63%', top: '76%', size: 3, dur: '14.5s', delay: '-9.1s' },
  { left: '78%', top: '30%', size: 2, dur: '10.8s', delay: '-1.5s' },
  { left: '89%', top: '68%', size: 2.5, dur: '12.6s', delay: '-7.8s' },
  { left: '21%', top: '84%', size: 2, dur: '14.9s', delay: '-5.3s' },
  { left: '54%', top: '16%', size: 3, dur: '11.9s', delay: '-8.6s' },
]);

const FINISHED_MOTES = Object.freeze([
  { left: '16%', size: 3, delay: '0ms' },
  { left: '34%', size: 2.5, delay: '90ms' },
  { left: '52%', size: 3.5, delay: '170ms' },
  { left: '70%', size: 2.5, delay: '250ms' },
  { left: '84%', size: 3, delay: '330ms' },
]);

function matchesBookId(book, targetId) {
  if (targetId == null || targetId === '') return false;
  const target = String(targetId);
  return getBookStableId(book) === target || (book?.id != null && String(book.id) === target);
}

export const ShelfAmbientMotes = React.memo(function ShelfAmbientMotes({ count = 6 }) {
  const safeCount = Math.max(0, Math.min(CABINET_MOTE_SEEDS.length, Number(count) || 0));
  if (safeCount === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden z-[5]"
    >
      {CABINET_MOTE_SEEDS.slice(0, safeCount).map((mote, idx) => (
        <span
          key={idx}
          className="diary-cabinet-mote absolute rounded-full"
          style={{
            left: mote.left,
            top: mote.top,
            width: `${mote.size}px`,
            height: `${mote.size}px`,
            background: 'var(--t-mote)',
            '--mote-dur': mote.dur,
            '--mote-delay': mote.delay,
          }}
        />
      ))}
    </div>
  );
});

ShelfAmbientMotes.propTypes = {
  count: PropTypes.number,
};

export function ShelfHangingVineDecor({ side = 'left', variant = 0 }) {
  const isRight = side === 'right';
  const isIvy = variant % 2 === 1;
  const swayClass = isIvy ? 'diary-vine-sway-alt' : 'diary-vine-sway';
  const vineSrc = isIvy ? hangingVineIvyImg : hangingVinePothosImg;
  const [brushState, setBrushState] = useState({ count: 0, active: false });
  const brushTimerRef = useRef(null);

  useEffect(() => () => {
    if (brushTimerRef.current) clearTimeout(brushTimerRef.current);
  }, []);

  const handleBrush = () => {
    setBrushState((prev) => ({ count: prev.count + 1, active: true }));
    if (brushTimerRef.current) clearTimeout(brushTimerRef.current);
    brushTimerRef.current = setTimeout(() => {
      setBrushState((prev) => ({ ...prev, active: false }));
      brushTimerRef.current = null;
    }, 780);
  };

  return (
    <div
      className="pointer-events-none select-none absolute z-10"
      style={{
        top: isIvy ? 'calc(100% - 10px)' : 'calc(100% - 4px)',
        left: isRight ? undefined : '0px',
        right: isRight ? '0px' : undefined,
      }}
    >
      <div style={isRight ? { transform: 'scaleX(-1)' } : undefined}>
        <img
          key={brushState.active ? `vine-brush-${brushState.count}` : 'vine-rest'}
          src={vineSrc}
          alt=""
          width={isIvy ? 189 : 261}
          height={260}
          loading="lazy"
          decoding="async"
          className={`pointer-events-none block w-auto object-contain ${
            brushState.active ? 'diary-vine-brush' : swayClass
          }`}
          style={{
            height: isIvy ? '108px' : '98px',
            maxWidth: '116px',
          }}
        />
      </div>
      <button
        type="button"
        onClick={handleBrush}
        aria-label="Brush hanging vine"
        title="Brush hanging vine"
        className="pointer-events-auto cursor-pointer absolute top-0 w-[52px] h-[64px] bg-transparent border-0 p-0 focus-visible:outline-2 focus-visible:outline-offset-2"
        style={{
          left: isRight ? undefined : '0px',
          right: isRight ? '0px' : undefined,
          minWidth: '44px',
          minHeight: '44px',
          touchAction: 'manipulation',
        }}
      />
    </div>
  );
}

ShelfHangingVineDecor.propTypes = {
  side: PropTypes.oneOf(['left', 'right']),
  variant: PropTypes.number,
};

export function ShelfHorizontalWireVine({ variant = 0, loading = 'lazy' }) {
  const mirrored = variant % 2 === 1;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute left-0 right-0 z-10 overflow-visible"
      style={{ top: 'calc(100% - 7px)' }}
    >
      <div style={mirrored ? { transform: 'scaleX(-1)' } : undefined}>
        <img
          src={horizontalWireVineImg}
          alt=""
          width={820}
          height={170}
          loading={loading}
          decoding="async"
          className="diary-wire-sway block w-full object-fill"
          style={{
            height: 'clamp(74px, 19vw, 112px)',
          }}
        />
      </div>
    </div>
  );
}

ShelfHorizontalWireVine.propTypes = {
  variant: PropTypes.number,
  loading: PropTypes.oneOf(['lazy', 'eager']),
};

export function ShelfHangingLights({ variant = 0, loading = 'lazy' }) {
  const mirrored = variant % 2 === 1;
  const [waveState, setWaveState] = useState({ count: 0, active: false });
  const waveTimerRef = useRef(null);

  useEffect(() => () => {
    if (waveTimerRef.current) clearTimeout(waveTimerRef.current);
  }, []);

  const handleSparkle = () => {
    setWaveState((prev) => ({ count: prev.count + 1, active: true }));
    if (waveTimerRef.current) clearTimeout(waveTimerRef.current);
    waveTimerRef.current = setTimeout(() => {
      setWaveState((prev) => ({ ...prev, active: false }));
      waveTimerRef.current = null;
    }, 900);
  };

  return (
    <div
      className="pointer-events-none select-none absolute left-0 right-0 z-20 overflow-visible"
      style={{ top: 'calc(100% - 6px)' }}
    >
      <div
        className="relative w-full"
        style={{ height: 'clamp(56px, 14.5vw, 88px)' }}
      >
        <img
          src={hangingShelfLightsImg}
          alt=""
          width={820}
          height={123}
          loading={loading}
          decoding="async"
          className="diary-lights-twinkle pointer-events-none block w-full h-full object-fill"
          style={{
            transform: mirrored ? 'scaleX(-1)' : undefined,
            animationDelay: `${(variant % 3) * -1.4}s`,
          }}
        />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          {EDISON_BULBS.map((bulb, idx) => (
            <span
              key={waveState.active ? `wave-${waveState.count}-${idx}` : `halo-${idx}`}
              className={`absolute rounded-full ${
                waveState.active ? 'diary-bulb-wave' : 'diary-bulb-halo'
              }`}
              style={{
                left: bulb.left,
                top: bulb.top,
                width: '18px',
                height: '18px',
                marginLeft: '-9px',
                marginTop: '-9px',
                background:
                  'radial-gradient(circle, rgba(255, 244, 210, 0.92) 0%, var(--t-lamp) 48%, transparent 74%)',
                '--bulb-dur': bulb.dur,
                '--bulb-delay': bulb.delay,
                '--wave-delay': `${idx * 75}ms`,
              }}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={handleSparkle}
          aria-label="Sparkle fairy lights"
          title="Sparkle fairy lights"
          className="pointer-events-auto cursor-pointer absolute top-0 inset-x-0 min-h-[44px] bg-transparent border-0 p-0 focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{ touchAction: 'manipulation' }}
        />
      </div>
    </div>
  );
}

ShelfHangingLights.propTypes = {
  variant: PropTypes.number,
  loading: PropTypes.oneOf(['lazy', 'eager']),
};

export function ShelfLampDecor() {
  const [isLit, setIsLit] = useState(true);
  const [tugState, setTugState] = useState({ count: 0, active: false });
  const tugTimerRef = useRef(null);

  useEffect(() => () => {
    if (tugTimerRef.current) clearTimeout(tugTimerRef.current);
  }, []);

  const handleToggle = () => {
    setIsLit((prev) => !prev);
    setTugState((prev) => ({ count: prev.count + 1, active: true }));
    if (tugTimerRef.current) clearTimeout(tugTimerRef.current);
    tugTimerRef.current = setTimeout(() => {
      setTugState((prev) => ({ ...prev, active: false }));
      tugTimerRef.current = null;
    }, 340);
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-pressed={isLit}
      aria-label={isLit ? 'Turn off shelf lamp' : 'Turn on shelf lamp'}
      title="Pull lamp chain"
      className="shrink-0 relative select-none flex items-end justify-center cursor-pointer bg-transparent border-0 p-0 focus-visible:outline-2 focus-visible:outline-offset-2"
      style={{
        height: '116px',
        maxWidth: '74px',
        minWidth: '44px',
        minHeight: '44px',
        touchAction: 'manipulation',
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full"
        style={{
          top: '-4%',
          width: '136px',
          height: '120px',
          opacity: isLit ? 1 : 0,
          transition: 'opacity 420ms ease',
        }}
      >
        <div
          className="diary-decor-glow w-full h-full rounded-full"
          style={{
            background: 'radial-gradient(ellipse at 50% 25%, var(--t-lamp), transparent 72%)',
          }}
        />
      </div>
      <img
        key={tugState.active ? `lamp-tug-${tugState.count}` : 'lamp-rest'}
        src={vintageLampImg}
        alt=""
        width={148}
        height={270}
        loading="lazy"
        decoding="async"
        className={`relative block h-full w-auto object-contain ${
          tugState.active ? 'diary-shelf-lamp-tug' : ''
        }`}
      />
    </button>
  );
}

export function ShelfCandleDecor() {
  const [isLit, setIsLit] = useState(true);
  const [smokeState, setSmokeState] = useState({ count: 0, active: false });
  const [relightState, setRelightState] = useState({ count: 0, active: false });
  const smokeTimerRef = useRef(null);
  const relightTimerRef = useRef(null);

  useEffect(() => () => {
    if (smokeTimerRef.current) clearTimeout(smokeTimerRef.current);
    if (relightTimerRef.current) clearTimeout(relightTimerRef.current);
  }, []);

  const handleToggle = () => {
    const next = !isLit;
    setIsLit(next);
    if (next) {
      if (smokeTimerRef.current) {
        clearTimeout(smokeTimerRef.current);
        smokeTimerRef.current = null;
      }
      setSmokeState((s) => ({ ...s, active: false }));
      setRelightState((r) => ({ count: r.count + 1, active: true }));
      if (relightTimerRef.current) clearTimeout(relightTimerRef.current);
      relightTimerRef.current = setTimeout(() => {
        setRelightState((r) => ({ ...r, active: false }));
        relightTimerRef.current = null;
      }, 540);
    } else {
      if (relightTimerRef.current) {
        clearTimeout(relightTimerRef.current);
        relightTimerRef.current = null;
      }
      setRelightState((r) => ({ ...r, active: false }));
      setSmokeState((s) => ({ count: s.count + 1, active: true }));
      if (smokeTimerRef.current) clearTimeout(smokeTimerRef.current);
      smokeTimerRef.current = setTimeout(() => {
        setSmokeState((s) => ({ ...s, active: false }));
        smokeTimerRef.current = null;
      }, 1800);
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-pressed={isLit}
      aria-label={isLit ? 'Snuff shelf candle' : 'Relight shelf candle'}
      title={isLit ? 'Snuff candle' : 'Relight candle'}
      className="shrink-0 relative select-none flex items-end justify-center cursor-pointer bg-transparent border-0 p-0 focus-visible:outline-2 focus-visible:outline-offset-2"
      style={{
        height: '86px',
        maxWidth: '86px',
        minWidth: '44px',
        minHeight: '44px',
        touchAction: 'manipulation',
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full"
        style={{
          top: '-14%',
          width: '99px',
          height: '77px',
          opacity: isLit ? 1 : 0,
          transition: 'opacity 360ms ease',
        }}
      >
        <div
          className="diary-decor-glow w-full h-full rounded-full"
          style={{
            background: 'radial-gradient(circle, var(--t-lamp), transparent 70%)',
          }}
        />
      </div>
      <img
        src={studyCandleImg}
        alt=""
        width={207}
        height={230}
        loading="lazy"
        decoding="async"
        className="relative block h-full w-auto object-contain"
      />
      {isLit && (
        <span
          aria-hidden="true"
          className="diary-candle-flame pointer-events-none absolute rounded-full"
          style={{
            top: '4%',
            left: '47%',
            width: '8px',
            height: '13px',
            marginLeft: '-4px',
            background:
              'radial-gradient(ellipse at 50% 62%, #FFF9E2 0%, #F7C86A 48%, rgba(232, 138, 46, 0.08) 100%)',
            boxShadow: '0 0 8px 2px var(--t-lamp)',
          }}
        />
      )}
      {isLit && relightState.active && (
        <span
          key={relightState.count}
          aria-hidden="true"
          className="diary-candle-relight pointer-events-none absolute rounded-full"
          style={{
            top: '-8%',
            left: '47%',
            width: '36px',
            height: '36px',
            background: 'radial-gradient(circle, var(--t-lamp), transparent 70%)',
          }}
        />
      )}
      {smokeState.active && (
        <svg
          key={smokeState.count}
          aria-hidden="true"
          viewBox="0 0 24 44"
          className="diary-candle-smoke pointer-events-none absolute w-[18px] h-[34px] overflow-visible"
          style={{ top: '-22px', left: '47%', marginLeft: '-9px' }}
          fill="none"
        >
          <path
            d="M12 42 C10 34, 16 28, 12 20 C8 13, 15 7, 11 1"
            stroke="var(--t-muted)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeOpacity="0.72"
          />
        </svg>
      )}
    </button>
  );
}

export function ShelfCatDecor({ height = 60 }) {
  const [petBurst, setPetBurst] = useState({ count: 0, active: false });
  const petTimerRef = useRef(null);

  useEffect(() => () => {
    if (petTimerRef.current) clearTimeout(petTimerRef.current);
  }, []);

  const handlePet = () => {
    setPetBurst((prev) => ({ count: prev.count + 1, active: true }));
    if (petTimerRef.current) clearTimeout(petTimerRef.current);
    petTimerRef.current = setTimeout(() => {
      setPetBurst((prev) => ({ ...prev, active: false }));
      petTimerRef.current = null;
    }, 1300);
  };

  return (
    <button
      type="button"
      aria-label="Pet the library cat"
      title="Pet the library cat"
      onClick={handlePet}
      className="shrink-0 relative select-none flex items-end justify-center cursor-pointer bg-transparent border-0 p-0 focus-visible:outline-2 focus-visible:outline-offset-2"
      style={{
        height: `${height}px`,
        maxWidth: '96px',
        minWidth: '44px',
        minHeight: '44px',
        touchAction: 'manipulation',
      }}
    >
      {!petBurst.active && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-2 right-[18%] diary-font-head text-[10px] italic font-semibold diary-cat-zzz"
          style={{ color: 'var(--t-muted)' }}
        >
          z
        </span>
      )}
      {petBurst.active && (
        <span
          key={petBurst.count}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-visible"
        >
          {CAT_HEARTS.map((heart) => (
            <span
              key={heart.id}
              className="diary-cat-heart absolute top-0 text-[10px] leading-none"
              style={{
                left: heart.left,
                color: 'var(--t-accent)',
                '--heart-dx': heart.dx,
                '--heart-dx-end': heart.dxEnd,
                '--heart-delay': heart.delay,
              }}
            >
              {heart.glyph}
            </span>
          ))}
        </span>
      )}
      <img
        key={petBurst.active ? `cat-pet-${petBurst.count}` : 'cat-breathe'}
        src={libraryCatImg}
        alt=""
        width={250}
        height={159}
        loading="lazy"
        decoding="async"
        className={`relative block h-full w-auto object-contain ${
          petBurst.active ? 'diary-cat-pet' : 'diary-cat-breathe'
        }`}
        style={{
          transformOrigin: '50% 92%',
        }}
      />
    </button>
  );
}

ShelfCatDecor.propTypes = { height: PropTypes.number };

function formatStackTitle(raw = '') {
  return String(raw)
    .replace(/\([^)]*\)/g, '')
    .replace(/:.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function ShelfBookStackDecor({ sampleBooks = [] }) {
  const titles = sampleBooks.slice(0, 3).map((b) => ({
    title: formatStackTitle(b.title),
    author: b.author || '',
  }));
  const layers = [
    {
      bg: 'linear-gradient(180deg, #9C765D 0%, #805C45 55%, #654531 100%)',
      ink: '#FBF3E2',
      title: titles[0]?.title || 'Quiet Reads',
      w: 126,
    },
    {
      bg: 'linear-gradient(180deg, #3D5248 0%, #2C3D35 55%, #1E2B25 100%)',
      ink: '#FAF0DC',
      title: titles[1]?.title || 'Night Chapters',
      w: 134,
    },
    {
      bg: 'linear-gradient(180deg, #5F353A 0%, #48262A 55%, #33191D 100%)',
      ink: '#FAF0DC',
      title: titles[2]?.title || 'Bookmarked',
      w: 140,
    },
  ];
  return (
    <div
      aria-hidden="true"
      className="shrink-0 flex flex-col items-center justify-end pointer-events-none select-none"
    >
      {layers.map((layer, idx) => {
        const fontSize =
          layer.title.length > 20 ? '8px' : layer.title.length > 14 ? '9px' : '10px';
        return (
          <div
            key={`${layer.title}-${idx}`}
            className="relative h-[22px] px-2 rounded-[3px] flex items-center justify-between gap-1 overflow-hidden"
            style={{
              width: `${layer.w}px`,
              background: layer.bg,
              color: layer.ink,
              borderTop: '1px solid rgba(255, 234, 194, 0.24)',
              borderBottom: '2px solid rgba(16, 10, 6, 0.45)',
              boxShadow:
                'inset 4px 0 6px rgba(0,0,0,0.3), inset -4px 0 6px rgba(0,0,0,0.3)',
            }}
          >
            <img
              src={bookCoverTextureImg}
              alt=""
              width={276}
              height={454}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 w-full h-full object-cover opacity-20"
            />
            <span className="relative z-10 w-[1.5px] h-3 opacity-60 shrink-0 rounded-full" style={{ background: '#DFBA74' }} />
            <span
              className="relative z-10 diary-font-head font-semibold leading-none text-center flex-1 min-w-0 truncate tracking-tight drop-shadow-sm"
              style={{ fontSize }}
            >
              {layer.title}
            </span>
            <span className="relative z-10 w-[1.5px] h-3 opacity-60 shrink-0 rounded-full" style={{ background: '#DFBA74' }} />
          </div>
        );
      })}
    </div>
  );
}

ShelfBookStackDecor.propTypes = { sampleBooks: PropTypes.array };

export function ShelfBookTreeDecor() {
  const tiers = [
    { w: 30, bg: 'linear-gradient(90deg, #8B4E53, #AE686E 25%, #733E42)' },
    { w: 42, bg: 'linear-gradient(90deg, #3C5E53, #527B6D 25%, #2E4A41)' },
    { w: 54, bg: 'linear-gradient(90deg, #C7BCA7, #DFD6C4 25%, #A79C88)' },
    { w: 66, bg: 'linear-gradient(90deg, #2D5C62, #3F7980 25%, #21454A)' },
    { w: 78, bg: 'linear-gradient(90deg, #8F5A5E, #B0757A 25%, #6E4347)' },
    { w: 90, bg: 'linear-gradient(90deg, #625C4A, #7D7661 25%, #4A4538)' },
  ];
  return (
    <div
      aria-hidden="true"
      className="shrink-0 flex flex-col items-center justify-end pointer-events-none select-none"
    >
      <BsStarFill className="w-4 h-4 mb-0.5" style={{ color: '#D7B060' }} />
      {tiers.map((tier, idx) => (
        <div
          key={idx}
          className="h-[13px] rounded-[2px] relative overflow-hidden"
          style={{
            width: `${tier.w}px`,
            background: tier.bg,
            boxShadow: 'inset 0 -2px 0 rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.18)',
          }}
        >
          <span
            className="block absolute inset-y-[3px] left-[6px] right-[6px] rounded-[1px] opacity-25"
            style={{ background: '#F7EFE0' }}
          />
        </div>
      ))}
    </div>
  );
}

export function ShelfReadingClockDecor({ totalBooks }) {
  const year = new Date().getFullYear();
  return (
    <div
      aria-hidden="true"
      className="shrink-0 flex flex-col items-center pointer-events-none select-none"
    >
      <div
        className="relative w-[100px] h-[74px] rounded-[12px] p-[4px] flex flex-col"
        style={{
          background: 'linear-gradient(155deg, #CFA963 0%, #8F6830 48%, #5E401A 100%)',
          boxShadow: 'inset 0 1px 1px rgba(255, 240, 200, 0.45)',
        }}
      >
        <div
          className="relative flex-1 rounded-[8px] px-2.5 py-2 flex flex-col justify-between overflow-hidden"
          style={{
            background: 'linear-gradient(160deg, #271E19 0%, #19120F 65%, #110C0A 100%)',
            color: '#F6E8CC',
            boxShadow: 'inset 0 2px 6px rgba(0, 0, 0, 0.72)',
          }}
        >
          <img
            src={bookCoverTextureImg}
            alt=""
            width={276}
            height={454}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover opacity-15"
          />
          <div className="relative z-10 flex items-center justify-between text-[7.5px] font-bold uppercase tracking-[0.14em]" style={{ color: '#DFBA74' }}>
            <span>Library</span>
            <span>{year}</span>
          </div>
          <div className="relative z-10 diary-font-head diary-tabular text-[24px] font-bold leading-none text-center" style={{ color: '#FAF0DC' }}>
            {totalBooks}
          </div>
          <div className="relative z-10 text-[9px] font-semibold text-center leading-none truncate opacity-80" style={{ color: '#DFBA74' }}>
            {totalBooks === 1 ? 'volume' : 'volumes'}
          </div>
        </div>
      </div>
      {/* Small brass plaque stand feet */}
      <div className="w-[78px] flex justify-between px-1">
        <span className="w-3 h-[3px] rounded-b-sm" style={{ background: 'linear-gradient(180deg, #A98240, #5B3E17)' }} />
        <span className="w-3 h-[3px] rounded-b-sm" style={{ background: 'linear-gradient(180deg, #A98240, #5B3E17)' }} />
      </div>
    </div>
  );
}

ShelfReadingClockDecor.propTypes = { totalBooks: PropTypes.number.isRequired };

export function ShelfPlankBar({ finish, plankStyle, fullBleed = false, loading = 'lazy' }) {
  const { diaryTheme } = useDiaryTheme();
  const art = resolveShelfPlankArt(finish?.id, diaryTheme);

  return (
    <div
      className="diary-shelf-plank-wrap relative w-full overflow-hidden"
      aria-hidden="true"
      style={{
        height: '25px',
        borderRadius: fullBleed ? '0px' : '4px',
        boxShadow:
          '0 9px 18px rgba(0, 0, 0, 0.46), 0 2px 4px rgba(0, 0, 0, 0.38), inset 0 1px 0 rgba(255, 240, 206, 0.28)',
        ...(!art?.src ? plankStyle : undefined),
      }}
    >
      {art?.src ? (
        <img
          src={art.src}
          alt=""
          loading={loading}
          decoding="async"
          className={`block w-full h-full pointer-events-none select-none ${
            art.fit === 'fill' ? 'object-fill' : 'object-cover object-center'
          }`}
        />
      ) : (
        <div className="diary-shelf-plank w-full h-full" style={plankStyle} />
      )}
      {/* Subtle contact ledge shadow where book bottoms meet the shelf */}
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-[4px]"
        style={{
          background:
            'linear-gradient(180deg, rgba(0, 0, 0, 0.28) 0%, rgba(255, 236, 198, 0.14) 65%, transparent 100%)',
        }}
      />
      {/* Bottom bevel depth */}
      <span
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px]"
        style={{
          background: 'linear-gradient(180deg, transparent 0%, rgba(0, 0, 0, 0.42) 100%)',
        }}
      />
    </div>
  );
}

ShelfPlankBar.propTypes = {
  finish: PropTypes.object,
  plankStyle: PropTypes.object,
  fullBleed: PropTypes.bool,
  loading: PropTypes.oneOf(['lazy', 'eager']),
};

function renderDecorItem(propId, { rowBooks, totalBooks }) {
  switch (propId) {
    case 'plant':
      return <ShelfPlantDecor key="plant" />;
    case 'fern':
      return <PaintedShelfSprite key="fern" src={pottedFernImg} height={102} maxWidth={102} intrinsicWidth={261} intrinsicHeight={260} sway />;
    case 'candle':
      return <ShelfCandleDecor key="candle" />;
    case 'lamp':
      return <ShelfLampDecor key="lamp" />;
    case 'hourglass':
      return <PaintedShelfSprite key="hourglass" src={brassHourglassImg} height={90} maxWidth={60} intrinsicWidth={144} intrinsicHeight={230} />;
    case 'teacup':
      return <PaintedShelfSprite key="teacup" src={ceramicMugImg} height={60} maxWidth={82} intrinsicWidth={230} intrinsicHeight={175} />;
    case 'cat':
      return <ShelfCatDecor key="cat" />;
    case 'owl':
      return <PaintedShelfSprite key="owl" src={libraryOwlImg} height={86} maxWidth={54} intrinsicWidth={122} intrinsicHeight={230} />;
    case 'booktree':
      return <ShelfBookTreeDecor key="booktree" />;
    case 'stack':
      return <ShelfBookStackDecor key="stack" sampleBooks={rowBooks} />;
    case 'clock':
      return <ShelfReadingClockDecor key="clock" totalBooks={totalBooks} />;
    default:
      return null;
  }
}

const PREVIEW_IMAGES = {
  plant: urnPalmImg,
  fern: pottedFernImg,
  candle: studyCandleImg,
  lamp: vintageLampImg,
  hourglass: brassHourglassImg,
  teacup: ceramicMugImg,
  cat: libraryCatImg,
  owl: libraryOwlImg,
};

export function ShelfDecorPreview({ propId }) {
  if (PREVIEW_IMAGES[propId]) {
    return (
      <img
        src={PREVIEW_IMAGES[propId]}
        alt=""
        width={32}
        height={32}
        loading="lazy"
        decoding="async"
        aria-hidden="true"
        className="w-8 h-8 object-contain"
      />
    );
  }
  if (propId === 'booktree') {
    return (
      <div className="w-7 flex flex-col items-center gap-[1.5px]" aria-hidden="true">
        <BsStarFill className="w-2.5 h-2.5" style={{ color: '#D7B060' }} />
        <span className="block w-3.5 h-1 rounded-[1px]" style={{ background: '#4F7A6D' }} />
        <span className="block w-5 h-1 rounded-[1px]" style={{ background: '#3A7078' }} />
        <span className="block w-6 h-1 rounded-[1px]" style={{ background: '#9F6469' }} />
      </div>
    );
  }
  if (propId === 'stack') {
    return (
      <div className="w-7 flex flex-col items-center gap-[1px]" aria-hidden="true">
        <span className="block w-5 h-1.5 rounded-[1px]" style={{ background: '#A88E7F' }} />
        <span className="block w-6 h-1.5 rounded-[1px]" style={{ background: '#3C474C' }} />
        <span className="block w-7 h-1.5 rounded-[1px]" style={{ background: '#6C767D' }} />
      </div>
    );
  }
  if (propId === 'clock') {
    return (
      <div
        aria-hidden="true"
        className="w-7 h-5 rounded-md flex items-center justify-center text-[9px] font-bold"
        style={{ background: '#1B2730', color: '#F6EBDA', border: '1px solid rgba(232, 168, 76, 0.5)' }}
      >
        51
      </div>
    );
  }
  return null;
}

ShelfDecorPreview.propTypes = {
  propId: PropTypes.string.isRequired,
};

const DECOR_WIDTHS = Object.freeze({
  plant: 74,
  fern: 84,
  candle: 76,
  lamp: 68,
  hourglass: 56,
  teacup: 72,
  cat: 80,
  owl: 54,
  booktree: 90,
  stack: 142,
  clock: 102,
});

function getBookRenderWidth(book, isCovers) {
  if (isCovers) return 88;
  const realSpine = resolveBookRealSpine(book);
  const spine = getBookSpineStyle(book);
  return realSpine?.width || spine.width;
}

function packBooksIntoPlanks(items, { containerWidth, isCovers, activeProps, startPlankIndex }) {
  if (!items.length) return [];
  const innerWidth = Math.max(240, containerWidth - 20);
  const tightGap = isCovers ? 10 : 2;
  const groupGap = isCovers ? 14 : 7;

  // Count authors in this row so multi-book authors stay grouped cleanly
  const authorCounts = new Map();
  for (const book of items) {
    const ak = resolveBookSeries(book).authorGroup.toLowerCase();
    if (ak) authorCounts.set(ak, (authorCounts.get(ak) || 0) + 1);
  }

  // Group consecutive items that share a series/author cluster into indivisible units (when small enough to fit a plank)
  const units = [];
  for (const book of items) {
    const clusterKey = getBookClusterKey(book, authorCounts);
    const width = getBookRenderWidth(book, isCovers);
    const prev = units[units.length - 1];
    if (clusterKey && prev && prev.clusterKey === clusterKey) {
      prev.books.push(book);
      prev.width += tightGap + width;
    } else {
      units.push({ clusterKey, books: [book], width });
    }
  }

  const planks = [];
  let uIdx = 0;

  while (uIdx < units.length) {
    const plankNumber = startPlankIndex + planks.length;
    const primaryProp =
      activeProps.length > 0 ? activeProps[plankNumber % activeProps.length] : null;
    const decorReserve = primaryProp ? (DECOR_WIDTHS[primaryProp] || 84) + 12 : 0;
    const budget = Math.max(isCovers ? 90 : 120, innerWidth - decorReserve);

    const plankBooks = [];
    const gapsBefore = [];
    let usedWidth = 0;
    let prevClusterKey = null;

    while (uIdx < units.length) {
      const unit = units[uIdx];
      const gapBetweenUnits =
        plankBooks.length === 0
          ? 0
          : unit.clusterKey || prevClusterKey
            ? groupGap
            : tightGap;

      // If this entire series/cluster fits on the current plank, add it whole!
      if (usedWidth + gapBetweenUnits + unit.width <= budget) {
        unit.books.forEach((b, idx) => {
          plankBooks.push(b);
          gapsBefore.push(idx === 0 ? gapBetweenUnits : tightGap);
        });
        usedWidth += gapBetweenUnits + unit.width;
        prevClusterKey = unit.clusterKey;
        uIdx += 1;
        continue;
      }

      // If the plank already has books and the whole cluster will fit cleanly on the NEXT plank, keep the series unbroken!
      if (plankBooks.length > 0 && unit.width <= budget) {
        break;
      }

      // Oversized cluster (wider than a single plank) or first item on an empty plank: pack book-by-book
      let packedAny = false;
      const remaining = [];
      for (let i = 0; i < unit.books.length; i += 1) {
        const b = unit.books[i];
        const w = getBookRenderWidth(b, isCovers);
        const gap = plankBooks.length === 0 ? 0 : i === 0 ? gapBetweenUnits : tightGap;
        if (plankBooks.length > 0 && usedWidth + gap + w > budget) {
          remaining.push(...unit.books.slice(i));
          break;
        }
        plankBooks.push(b);
        gapsBefore.push(gap);
        usedWidth += gap + w;
        packedAny = true;
      }
      if (remaining.length > 0) {
        const remWidth = remaining.reduce(
          (sum, b, idx) => sum + getBookRenderWidth(b, isCovers) + (idx > 0 ? tightGap : 0),
          0,
        );
        units[uIdx] = { clusterKey: unit.clusterKey, books: remaining, width: remWidth };
      } else {
        uIdx += 1;
      }
      if (!packedAny || remaining.length > 0) break;
    }

    planks.push({
      books: plankBooks,
      gapsBefore,
      usedWidth,
      remainingWidth: Math.max(0, innerWidth - usedWidth),
    });
  }

  return planks;
}

function FinishedBookCelebration({ isCovers = false }) {
  return (
    <>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 -translate-x-1/2 z-30"
        style={{ top: isCovers ? '8px' : '6px' }}
      >
        <span
          className="diary-wax-seal-stamp flex items-center justify-center rounded-full"
          style={{
            width: isCovers ? '20px' : '16px',
            height: isCovers ? '20px' : '16px',
            background:
              'radial-gradient(circle at 35% 30%, #FFF3C4 0%, #E3B652 46%, #A67422 86%, #754E12 100%)',
            boxShadow:
              '0 2px 6px rgba(0, 0, 0, 0.45), inset 0 1px 1px rgba(255, 250, 224, 0.72)',
            border: '1px solid rgba(255, 236, 179, 0.65)',
          }}
        >
          <BsStarFill
            className={isCovers ? 'w-2.5 h-2.5' : 'w-2 h-2'}
            style={{ color: '#4A2E07' }}
          />
        </span>
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-4 overflow-visible z-30"
      >
        {FINISHED_MOTES.map((mote, idx) => (
          <span
            key={idx}
            className="diary-finished-mote absolute top-1 rounded-full"
            style={{
              left: mote.left,
              width: `${mote.size}px`,
              height: `${mote.size}px`,
              background: 'var(--t-mote, #F5CA6A)',
              boxShadow: '0 0 6px 1px var(--t-lamp)',
              '--mote-delay': mote.delay,
            }}
          />
        ))}
      </span>
    </>
  );
}

FinishedBookCelebration.propTypes = {
  isCovers: PropTypes.bool,
};

function getPullClass(pullState) {
  if (pullState === 'pulled') return 'diary-book-pulled';
  if (pullState === 'neighbor-left') return 'diary-book-neighbor-left';
  if (pullState === 'neighbor-right') return 'diary-book-neighbor-right';
  return '';
}

const SpineBookButton = React.memo(function SpineBookButton({
  book,
  delay,
  animateEnter = false,
  loading = 'lazy',
  spineStyle = 'cover-wrap',
  pullState = null,
  onPickBook,
}) {
  const spine = getBookSpineStyle(book);
  const realSpine = resolveBookRealSpine(book);
  const realSpineUrl = realSpine?.imageUrl || '';
  const coverUrl = resolveBookRealCover(book) || getBookCoverUrl(book, 'M');
  const [failedSpineUrl, setFailedSpineUrl] = useState('');
  const [failedUrl, setFailedUrl] = useState('');
  const authorLastName = (book.author || '').trim().split(/\s+/).slice(-1)[0] || '';
  const isReading = book.status === 'reading' || book.status === 'rereading';
  const hasRealSpinePhoto =
    Boolean(realSpineUrl) && failedSpineUrl !== realSpineUrl && !hasImageFailed(realSpineUrl);
  const useCoverArt =
    !hasRealSpinePhoto &&
    spineStyle !== 'cloth' &&
    Boolean(coverUrl) &&
    failedUrl !== coverUrl &&
    !hasImageFailed(coverUrl);
  const showLettering = !hasRealSpinePhoto && !(useCoverArt && spineStyle === 'cover-clean');
  const displayWidth = realSpine?.width || spine.width;
  const displayHeight = realSpine?.height || spine.height;
  const pullClass = getPullClass(pullState);

  return (
    <button
      type="button"
      onClick={() => onPickBook(book)}
      aria-label={`${book.title} by ${book.author || 'Unknown author'}`}
      className={`diary-book-tactile ${animateEnter ? 'diary-spine-enter ' : ''}relative shrink-0 flex flex-col items-center justify-between overflow-hidden ${pullClass}`}
      style={{
        width: `${displayWidth}px`,
        height: `${displayHeight}px`,
        borderRadius: hasRealSpinePhoto ? '2px 2px 1px 1px' : '4px 5px 1px 1px',
        background: hasRealSpinePhoto ? '#221710' : spine.background,
        color: useCoverArt ? '#FFF8EC' : spine.ink,
        boxShadow: hasRealSpinePhoto
          ? 'inset -1.5px 0 2px rgba(0,0,0,0.3), inset 1px 0 1.5px rgba(255,255,255,0.16), 1px 0 3px rgba(0,0,0,0.34)'
          : 'inset -4px 0 0 rgba(0,0,0,0.22), inset 2px 0 3px rgba(255,255,255,0.14), 2px 0 6px rgba(0,0,0,0.26)',
        animationDelay: animateEnter && delay > 0 ? `${delay}ms` : undefined,
      }}
    >
      {/* Full top-to-bottom real physical book spine photo */}
      {hasRealSpinePhoto && (
        <img
          src={realSpineUrl}
          alt=""
          aria-hidden="true"
          width={displayWidth}
          height={displayHeight}
          loading={loading}
          decoding="async"
          onError={() => {
            markImageFailed(realSpineUrl);
            setFailedSpineUrl(realSpineUrl);
          }}
          onLoad={(e) => {
            if (e.currentTarget.naturalWidth <= 1 || e.currentTarget.naturalHeight <= 1) {
              markImageFailed(realSpineUrl);
              setFailedSpineUrl(realSpineUrl);
            }
          }}
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
        />
      )}

      {/* Real cover art wrapped onto spine: soft atmospheric tint in Cover art mode so lettering never clashes */}
      {useCoverArt && (
        <>
          <img
            src={coverUrl}
            alt=""
            aria-hidden="true"
            width={displayWidth}
            height={displayHeight}
            loading={loading}
            decoding="async"
            onError={() => {
              markImageFailed(coverUrl);
              setFailedUrl(coverUrl);
            }}
            onLoad={(e) => {
              if (e.currentTarget.naturalWidth <= 1 || e.currentTarget.naturalHeight <= 1) {
                markImageFailed(coverUrl);
                setFailedUrl(coverUrl);
              }
            }}
            className="absolute inset-0 w-full h-full object-cover object-left pointer-events-none select-none"
            style={
              spineStyle === 'cover-wrap'
                ? { opacity: 0.34, transform: 'scale(1.22)' }
                : undefined
            }
          />
          <span
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                spineStyle === 'cover-wrap'
                  ? 'linear-gradient(180deg, rgba(16,11,8,0.52) 0%, rgba(16,11,8,0.34) 30%, rgba(16,11,8,0.38) 72%, rgba(16,11,8,0.6) 100%)'
                  : 'linear-gradient(180deg, rgba(16,11,8,0.22) 0%, rgba(16,11,8,0.06) 50%, rgba(16,11,8,0.3) 100%)',
            }}
          />
        </>
      )}

      {/* Subtle 3D hardcover hinge crease & edge shadow on photo/cover spines */}
      {(hasRealSpinePhoto || useCoverArt) && (
        <span
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background: hasRealSpinePhoto
              ? 'linear-gradient(90deg, rgba(0,0,0,0.15) 0%, rgba(255,255,255,0.1) 9%, transparent 24%, transparent 84%, rgba(0,0,0,0.2) 100%)'
              : 'linear-gradient(90deg, rgba(0,0,0,0.34) 0%, rgba(255,255,255,0.2) 10%, rgba(0,0,0,0.12) 22%, transparent 45%, rgba(0,0,0,0.08) 78%, rgba(0,0,0,0.4) 100%)',
          }}
        />
      )}

      {isReading && (
        <span
          aria-hidden="true"
          className="absolute top-0 right-1.5 w-[7px] h-[16px] z-20"
          style={{
            background: '#C43B3B',
            clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 78%, 0 100%)',
          }}
        />
      )}

      {showLettering && (
        <>
          {spine.bandStyle === 'classic' && (
            <span aria-hidden="true" className="relative z-10 w-full h-[2px] mt-2 opacity-60 shrink-0" style={{ background: 'currentColor' }} />
          )}
          {spine.bandStyle === 'modern' && (
            <span aria-hidden="true" className="relative z-10 w-2 h-2 rounded-full mt-2 opacity-80 shrink-0" style={{ background: 'currentColor' }} />
          )}

          <span
            className="relative z-10 flex-1 min-h-0 flex items-center justify-center py-1.5 px-0.5 text-center font-semibold overflow-hidden"
            style={{
              writingMode: 'vertical-rl',
              fontFamily: spine.fontFamily,
              fontSize: spine.isThick ? '12px' : '11px',
              lineHeight: 1.12,
              background: !useCoverArt && spine.bandStyle === 'band' ? 'rgba(0,0,0,0.22)' : 'transparent',
              textShadow: useCoverArt ? '0 1px 3px rgba(0,0,0,0.85)' : undefined,
            }}
          >
            <span className={spine.isThick ? 'line-clamp-2' : 'whitespace-nowrap overflow-hidden text-ellipsis max-h-full'}>
              {book.title}
            </span>
          </span>

          {book.favorite ? (
            <span className="relative z-10 pb-1.5 opacity-95 shrink-0" aria-label="Favorite">
              <BsHeartFill className="w-2.5 h-2.5 drop-shadow" />
            </span>
          ) : authorLastName && spine.height >= 126 ? (
            <span
              className="relative z-10 text-[8px] font-bold uppercase tracking-wider opacity-80 pb-1.5 truncate max-w-full px-0.5 shrink-0"
              style={useCoverArt ? { textShadow: '0 1px 2px rgba(0,0,0,0.85)' } : undefined}
            >
              {authorLastName.slice(0, 5)}
            </span>
          ) : null}

          {spine.bandStyle === 'classic' && (
            <span aria-hidden="true" className="relative z-10 w-full h-[2px] mb-1.5 opacity-60 shrink-0" style={{ background: 'currentColor' }} />
          )}
        </>
      )}
    </button>
  );
});

SpineBookButton.propTypes = {
  book: PropTypes.object.isRequired,
  delay: PropTypes.number.isRequired,
  animateEnter: PropTypes.bool,
  loading: PropTypes.oneOf(['lazy', 'eager']),
  spineStyle: PropTypes.oneOf(['cover-wrap', 'cover-clean', 'cloth']),
  pullState: PropTypes.oneOf(['pulled', 'neighbor-left', 'neighbor-right', null]),
  onPickBook: PropTypes.func.isRequired,
};

const CoverBookButton = React.memo(function CoverBookButton({
  book,
  delay,
  animateEnter = false,
  loading = 'lazy',
  pullState = null,
  onPickBook,
}) {
  const pullClass = getPullClass(pullState);
  return (
    <button
      type="button"
      onClick={() => onPickBook(book)}
      aria-label={`${book.title} by ${book.author || 'Unknown author'}`}
      className={`diary-book-tactile ${animateEnter ? 'diary-spine-enter ' : ''}relative shrink-0 text-left ${pullClass}`}
      style={{
        animationDelay: animateEnter && delay > 0 ? `${delay}ms` : undefined,
        ...(pullState === 'pulled'
          ? { transform: 'translate3d(0, -10px, 0) scale(1.03)', zIndex: 25 }
          : undefined),
      }}
    >
      <DiaryBookCover book={book} width={88} height={130} loading={loading} compact />
      {book.favorite && (
        <span
          className="absolute top-1.5 left-3 pointer-events-none"
          style={{ color: 'var(--t-favorite)' }}
          aria-label="Favorite"
        >
          <BsHeartFill className="w-3 h-3" />
        </span>
      )}
      {Number(book.rating) > 0 && (
        <span
          className="absolute bottom-2 right-2.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full flex items-center gap-0.5 pointer-events-none"
          style={{ background: 'var(--t-badge-bg)', color: 'var(--t-badge-ink)' }}
        >
          <BsStarFill className="w-2 h-2" style={{ color: 'var(--t-star)' }} aria-hidden="true" />
          {book.rating}
        </span>
      )}
    </button>
  );
});

CoverBookButton.propTypes = {
  book: PropTypes.object.isRequired,
  delay: PropTypes.number.isRequired,
  animateEnter: PropTypes.bool,
  loading: PropTypes.oneOf(['lazy', 'eager']),
  pullState: PropTypes.oneOf(['pulled', 'neighbor-left', 'neighbor-right', null]),
  onPickBook: PropTypes.func.isRequired,
};

function PlankViewportGate({ initiallyActive = false, className = '', children }) {
  const ref = useRef(null);
  const [isNear, setIsNear] = useState(
    () => initiallyActive || typeof IntersectionObserver === 'undefined',
  );

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setIsNear(entry.isIntersecting);
      },
      { rootMargin: '220px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`${className}${isNear ? '' : ' diary-plank-paused'}`}
    >
      {children}
    </div>
  );
}

PlankViewportGate.propTypes = {
  initiallyActive: PropTypes.bool,
  className: PropTypes.string,
  children: PropTypes.node.isRequired,
};

function estimateInitialShelfWidth() {
  if (typeof window === 'undefined') return 344;
  const maxContainer = Math.min(896, window.innerWidth || 390);
  const pillarTotal = maxContainer >= 640 ? 44 : 30;
  return Math.max(240, Math.round(maxContainer - pillarTotal));
}

export const TactileShelf = React.memo(function TactileShelf({
  rows,
  viewMode = 'spines',
  showDecor = true,
  layout = 'bookcase',
  plankFinish = 'brass',
  decorProps = ['plant', 'stack', 'clock', 'booktree', 'candle', 'lamp', 'fern', 'cat'],
  hangingVines = true,
  vineStyle = 'wire',
  hangingLights = true,
  spineStyle = 'cover-wrap',
  decorPlacement = 'alternating',
  totalBookCount = 0,
  activeBookId = null,
  recentlyFinishedId = null,
  onPickBook,
}) {
  const { diaryTheme } = useDiaryTheme();
  const shelfRef = useRef(null);
  const [shelfWidth, setShelfWidth] = useState(estimateInitialShelfWidth);

  useLayoutEffect(() => {
    const el = shelfRef.current;
    if (!el) return undefined;
    const updateWidth = () => {
      const next = Math.round(el.getBoundingClientRect().width);
      if (next >= 200) setShelfWidth((prev) => (Math.abs(prev - next) >= 4 ? next : prev));
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isCovers = viewMode === 'covers';
  const isBookcase = layout !== 'carousel';
  const finish = SHELF_PLANK_FINISHES[plankFinish] || SHELF_PLANK_FINISHES.brass;
  const cabinetArt = resolveShelfPlankArt(finish.id, diaryTheme);
  const plankStyle = finish.background
    ? { background: finish.background, border: finish.border || undefined }
    : undefined;

  const activeProps = useMemo(
    () => (showDecor && Array.isArray(decorProps) ? decorProps : []),
    [showDecor, decorProps],
  );
  const resolvedVineStyle = !showDecor ? 'off' : vineStyle || (hangingVines ? 'wire' : 'off');
  const showWireVine = resolvedVineStyle === 'wire';
  const showCornerVines = resolvedVineStyle === 'corners';
  const showLights = Boolean(showDecor && hangingLights);
  const hasUnderPlankDecor = showWireVine || showCornerVines || showLights;
  const preparedRows = useMemo(() => {
    const visibleRows = rows.filter((row) => row.books.length > 0);
    return visibleRows.reduce((acc, row) => {
      const startOffset = acc.length ? acc[acc.length - 1].endOffset : 0;
      const planks = isBookcase
        ? packBooksIntoPlanks(row.books, {
            containerWidth: shelfWidth,
            isCovers,
            activeProps,
            startPlankIndex: startOffset,
          })
        : [{ books: row.books, usedWidth: 0, remainingWidth: 0 }];
      acc.push({ row, planks, startOffset, endOffset: startOffset + planks.length });
      return acc;
    }, []);
  }, [rows, isBookcase, shelfWidth, isCovers, activeProps]);

  const sectionGapClass =
    showWireVine || showLights
      ? 'space-y-16 sm:space-y-20'
      : showCornerVines
        ? 'space-y-14 sm:space-y-16'
        : 'space-y-8';
  const plankGapClass =
    showWireVine || showLights
      ? 'space-y-16 sm:space-y-20'
      : showCornerVines
        ? 'space-y-14 sm:space-y-16'
        : 'space-y-6';

  return (
    <div className="relative -mx-4 sm:-mx-6 overflow-hidden rounded-[6px]">
      {/* Recessed bookcase cabinet interior back-panel planking & alcove shadow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: cabinetArt?.isLightWood
            ? 'repeating-linear-gradient(90deg, rgba(60, 40, 20, 0.05) 0 1px, transparent 1px 44px)'
            : 'repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.22) 0 1px, rgba(255, 224, 175, 0.025) 1px 2px, transparent 2px 46px)',
        }}
      />
      {/* GPU-cheap directional edge alcove vignettes (replaces full-height 4-sided blurred inset box-shadow) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20">
        <span
          className="absolute inset-y-0 left-0 w-5"
          style={{
            background: cabinetArt?.isLightWood
              ? 'linear-gradient(90deg, rgba(45, 28, 14, 0.22), transparent)'
              : 'linear-gradient(90deg, rgba(0, 0, 0, 0.48), transparent)',
          }}
        />
        <span
          className="absolute inset-y-0 right-0 w-5"
          style={{
            background: cabinetArt?.isLightWood
              ? 'linear-gradient(270deg, rgba(45, 28, 14, 0.22), transparent)'
              : 'linear-gradient(270deg, rgba(0, 0, 0, 0.48), transparent)',
          }}
        />
        <span
          className="absolute inset-x-0 top-0 h-5"
          style={{
            background: cabinetArt?.isLightWood
              ? 'linear-gradient(180deg, rgba(45, 28, 14, 0.2), transparent)'
              : 'linear-gradient(180deg, rgba(0, 0, 0, 0.46), transparent)',
          }}
        />
        <span
          className="absolute inset-x-0 bottom-0 h-5"
          style={{
            background: cabinetArt?.isLightWood
              ? 'linear-gradient(0deg, rgba(45, 28, 14, 0.18), transparent)'
              : 'linear-gradient(0deg, rgba(0, 0, 0, 0.42), transparent)',
          }}
        />
      </div>

      {/* Top carved wooden cabinet crown cornice */}
      <div
        aria-hidden="true"
        className="relative z-30 h-[15px] sm:h-[18px] w-full overflow-hidden"
        style={{
          boxShadow: '0 8px 18px rgba(0, 0, 0, 0.56), inset 0 1px 0 rgba(255, 240, 206, 0.32)',
        }}
      >
        {cabinetArt?.src && (
          <img
            src={cabinetArt.src}
            alt=""
            loading="eager"
            decoding="async"
            className="block w-full h-full object-cover object-top"
          />
        )}
      </div>

      {/* Continuous Left & Right carved wooden bookcase cabinet side walls (stiles) */}
      {cabinetArt?.pillar && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-[14px] sm:top-[17px] bottom-0 left-0 w-[15px] sm:w-[22px] z-30"
            style={{
              backgroundImage: `url(${cabinetArt.pillar})`,
              backgroundSize: '100% 340px',
              backgroundRepeat: 'repeat-y',
              boxShadow: '4px 0 14px rgba(0, 0, 0, 0.58), inset -1px 0 0 rgba(255, 236, 198, 0.2)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-[14px] sm:top-[17px] bottom-0 right-0 w-[15px] sm:w-[22px] z-30"
            style={{
              backgroundImage: `url(${cabinetArt.pillar})`,
              backgroundSize: '100% 340px',
              backgroundRepeat: 'repeat-y',
              transform: 'scaleX(-1)',
              boxShadow: '4px 0 14px rgba(0, 0, 0, 0.58), inset -1px 0 0 rgba(255, 236, 198, 0.2)',
            }}
          />
        </>
      )}

      {/* Interior bookcase cavity between left & right wooden cabinet pillars */}
      <div className="relative z-10 mx-[15px] sm:mx-[22px] pt-2.5">
        {showDecor && <ShelfAmbientMotes />}
        {/* Width ruler sits OUTSIDE space-y so the first shelf has zero phantom top gap */}
        <div ref={shelfRef} className="w-full h-0 pointer-events-none" aria-hidden="true" />
        <div className={sectionGapClass}>
          {preparedRows.map(({ row, planks, startOffset }, rowIdx) => {
            return (
              <section key={row.id} aria-labelledby={`shelf-row-${row.id}`}>
                <div className="flex items-baseline justify-between gap-2 mb-1 px-3 sm:px-4">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2
                      id={`shelf-row-${row.id}`}
                      className="diary-font-label text-[25px] leading-snug py-0.5 pr-1.5"
                      style={{ color: 'var(--t-ink)' }}
                    >
                      {row.label}
                    </h2>
                    {row.badge && (
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0"
                        style={{ background: 'var(--t-surface)', color: 'var(--t-muted)', border: 'var(--t-line)' }}
                      >
                        {row.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-semibold diary-tabular shrink-0" style={{ color: 'var(--t-muted)' }}>
                    {row.books.length} {row.books.length === 1 ? 'book' : 'books'}
                    {!isBookcase && row.books.length > 6 ? ' · swipe →' : ''}
                  </span>
                </div>

                <div className={plankGapClass}>
                  {planks.map((plank, pIdx) => {
                    const plankBooks = plank.books;
                    const currentPlankNumber = startOffset + pIdx;
                    const isVeryFirstPlank = rowIdx === 0 && pIdx === 0;
                    const isVeryLastPlank =
                      rowIdx === preparedRows.length - 1 && pIdx === planks.length - 1;
                    const primaryProp =
                      activeProps.length > 0
                        ? activeProps[currentPlankNumber % activeProps.length]
                        : null;
                    const secondaryProp =
                      activeProps.length > 1
                        ? activeProps[(currentPlankNumber + 1) % activeProps.length]
                        : null;
                    const primaryW = primaryProp ? DECOR_WIDTHS[primaryProp] || 84 : 0;
                    const secondaryW = secondaryProp ? DECOR_WIDTHS[secondaryProp] || 84 : 0;
                    const canPlaceDecor =
                      Boolean(primaryProp) &&
                      (isBookcase ? plank.remainingWidth >= primaryW + 4 : pIdx === 0);
                    const hasRoomForBoth =
                      isBookcase &&
                      canPlaceDecor &&
                      Boolean(secondaryProp) &&
                      plank.remainingWidth >= primaryW + secondaryW + 24;

                    // Curated left & right bookend choreography: decor rests snugly beside the books
                    let leftProp = null;
                    let rightProp = null;

                    if (canPlaceDecor) {
                      if (decorPlacement === 'left') {
                        leftProp = primaryProp;
                      } else if (decorPlacement === 'right') {
                        rightProp = primaryProp;
                      } else if (currentPlankNumber % 2 === 0) {
                        rightProp = primaryProp;
                        if (hasRoomForBoth) leftProp = secondaryProp;
                      } else {
                        leftProp = primaryProp;
                        if (hasRoomForBoth) rightProp = secondaryProp;
                      }
                    }

                    // Drape corner vines on alternating plank corners when corner style is active
                    const vineSide =
                      decorPlacement === 'left'
                        ? 'right'
                        : decorPlacement === 'right'
                          ? 'left'
                          : currentPlankNumber % 2 === 0
                            ? 'right'
                            : 'left';

                    const isAboveFoldPlank = currentPlankNumber < 2;
                    const plankLoading = isAboveFoldPlank ? 'eager' : 'lazy';
                    // Only apply content-visibility: auto when planks have no overflowing hanging vines/lights;
                    // otherwise its paint/stacking containment clips top-edge vines & tucks them under the next plank.
                    const canContainPlank = !isAboveFoldPlank && !hasUnderPlankDecor;

                    return (
                      <PlankViewportGate
                        key={`${row.id}-plank-${pIdx}`}
                        initiallyActive={isAboveFoldPlank}
                        className={`relative${canContainPlank ? ' diary-plank-row' : ''}`}
                      >
                        <div
                          className={`px-2 sm:px-3.5 flex items-end ${
                            isVeryFirstPlank ? 'pt-1' : hasUnderPlankDecor ? 'pt-4' : 'pt-2.5'
                          } ${isBookcase ? 'flex-nowrap justify-center' : 'overflow-x-auto'}`}
                          style={{
                            minHeight: isCovers ? '140px' : '188px',
                            gap: isCovers ? '10px' : '8px',
                            scrollbarWidth: 'none',
                            overscrollBehaviorX: 'contain',
                          }}
                        >
                          {leftProp && (
                            <div className="shrink-0 flex items-end">
                              {renderDecorItem(leftProp, {
                                rowBooks: row.books,
                                totalBooks: totalBookCount || row.books.length,
                              })}
                            </div>
                          )}

                          <div className="flex items-end min-w-0">
                            {(() => {
                              const activeIdx =
                                activeBookId != null
                                  ? plankBooks.findIndex((b) => matchesBookId(b, activeBookId))
                                  : -1;
                              return plankBooks.map((book, bookIdx) => {
                                const id = getBookStableId(book);
                                const delay = isAboveFoldPlank ? Math.min(bookIdx, 6) * 20 : 0;
                                const marginLeft =
                                  Array.isArray(plank.gapsBefore) && bookIdx > 0
                                    ? `${plank.gapsBefore[bookIdx]}px`
                                    : bookIdx > 0
                                      ? isCovers
                                        ? '10px'
                                        : '2px'
                                      : undefined;
                                const pullState =
                                  activeIdx >= 0
                                    ? bookIdx === activeIdx
                                      ? 'pulled'
                                      : bookIdx === activeIdx - 1
                                        ? 'neighbor-left'
                                        : bookIdx === activeIdx + 1
                                          ? 'neighbor-right'
                                          : null
                                    : null;
                                const isRecentlyFinished = matchesBookId(book, recentlyFinishedId);
                                return (
                                  <div
                                    key={id}
                                    className="relative shrink-0 flex items-end"
                                    style={marginLeft ? { marginLeft } : undefined}
                                  >
                                    {isCovers ? (
                                      <CoverBookButton
                                        book={book}
                                        delay={delay}
                                        animateEnter={isAboveFoldPlank}
                                        loading={plankLoading}
                                        pullState={pullState}
                                        onPickBook={onPickBook}
                                      />
                                    ) : (
                                      <SpineBookButton
                                        book={book}
                                        delay={delay}
                                        animateEnter={isAboveFoldPlank}
                                        loading={plankLoading}
                                        spineStyle={spineStyle}
                                        pullState={pullState}
                                        onPickBook={onPickBook}
                                      />
                                    )}
                                    {isRecentlyFinished && (
                                      <FinishedBookCelebration isCovers={isCovers} />
                                    )}
                                  </div>
                                );
                              });
                            })()}
                          </div>

                          {rightProp && (
                            <div className="shrink-0 flex items-end">
                              {renderDecorItem(rightProp, {
                                rowBooks: row.books,
                                totalBooks: totalBookCount || row.books.length,
                              })}
                            </div>
                          )}
                        </div>

                        {/* Illustrated Wood Shelf Plank mortised cleanly between Left & Right Cabinet Pillars + Anchored Wires */}
                        <div className="relative">
                          <ShelfPlankBar finish={finish} plankStyle={plankStyle} fullBleed loading={plankLoading} />
                          {/* Subtle mortise-joint shadows where plank meets the vertical cabinet pillars */}
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 left-0 w-3 z-10"
                            style={{ background: 'linear-gradient(90deg, rgba(0,0,0,0.45), transparent)' }}
                          />
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 right-0 w-3 z-10"
                            style={{ background: 'linear-gradient(270deg, rgba(0,0,0,0.45), transparent)' }}
                          />
                          {!isVeryLastPlank && showWireVine && (
                            <ShelfHorizontalWireVine variant={currentPlankNumber} loading={plankLoading} />
                          )}
                          {!isVeryLastPlank && showCornerVines && (
                            <ShelfHangingVineDecor side={vineSide} variant={currentPlankNumber} />
                          )}
                          {!isVeryLastPlank && showLights && (
                            <ShelfHangingLights variant={currentPlankNumber} loading={plankLoading} />
                          )}
                        </div>
                      </PlankViewportGate>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      {/* Solid closing wooden baseboard lip flush directly underneath the final shelf */}
      <div
        aria-hidden="true"
        className="relative z-30 h-[10px] sm:h-[12px] w-full overflow-hidden"
        style={{
          boxShadow: '0 8px 18px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 240, 206, 0.22)',
        }}
      >
        {cabinetArt?.src && (
          <img
            src={cabinetArt.src}
            alt=""
            loading="lazy"
            decoding="async"
            className="block w-full h-full object-cover object-bottom"
          />
        )}
      </div>
    </div>
  );
});

TactileShelf.propTypes = {
  rows: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
      badge: PropTypes.string,
      books: PropTypes.array.isRequired,
    }),
  ).isRequired,
  viewMode: PropTypes.oneOf(['spines', 'covers']),
  showDecor: PropTypes.bool,
  layout: PropTypes.oneOf(['bookcase', 'carousel']),
  plankFinish: PropTypes.string,
  decorProps: PropTypes.arrayOf(PropTypes.string),
  hangingVines: PropTypes.bool,
  vineStyle: PropTypes.oneOf(['wire', 'corners', 'off']),
  hangingLights: PropTypes.bool,
  spineStyle: PropTypes.oneOf(['cover-wrap', 'cover-clean', 'cloth']),
  decorPlacement: PropTypes.oneOf(['alternating', 'left', 'right']),
  totalBookCount: PropTypes.number,
  activeBookId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  recentlyFinishedId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onPickBook: PropTypes.func.isRequired,
};

export default TactileShelf;
