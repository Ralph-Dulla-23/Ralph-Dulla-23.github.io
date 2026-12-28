import React, { useState, useEffect, useRef } from 'react';
import PropTypes from 'prop-types';

const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

const useCounter = (target, duration = 1200) => {
    const [val, setVal] = useState(() => (prefersReducedMotion() ? target : 0));
    const ref = useRef(null);

    useEffect(() => {
        let rafId = 0;
        let cancelled = false;

        const obs = new IntersectionObserver(([entry]) => {
            if (!entry.isIntersecting || cancelled) return;
            obs.disconnect();

            if (prefersReducedMotion() || duration <= 0 || target === 0) {
                setVal(target);
                return;
            }

            const startTime = performance.now();
            const tick = (now) => {
                if (cancelled) return;
                const progress = Math.min(1, (now - startTime) / duration);
                const eased = 1 - Math.pow(1 - progress, 3);
                setVal(Math.round(target * eased));
                if (progress < 1) {
                    rafId = requestAnimationFrame(tick);
                } else {
                    setVal(target);
                }
            };

            rafId = requestAnimationFrame(tick);
        }, { threshold: 0.3 });

        if (ref.current) obs.observe(ref.current);
        return () => {
            cancelled = true;
            if (rafId) cancelAnimationFrame(rafId);
            obs.disconnect();
        };
    }, [target, duration]);

    return [val, ref];
};

export const StatCard = ({ icon, label, value, suffix = '' }) => {
    const [count, ref] = useCounter(typeof value === 'number' ? value : 0);
    const display = typeof value === 'number' ? count + suffix : value;
    return (
        <div ref={ref} className="bg-white dark:bg-gray-900 rounded-2xl p-5 shadow-sm border border-gray-100 dark:border-gray-800 hover:-translate-y-0.5 transition-transform duration-300 motion-reduce:transition-none text-center">
            <div className="flex justify-center mb-1 text-secondary dark:text-gray-400">{icon}</div>
            <p className="text-2xl font-display font-bold text-primary dark:text-gray-100">{display}</p>
            <p className="text-xs text-secondary dark:text-gray-400 mt-1">{label}</p>
        </div>
    );
};

StatCard.propTypes = {
    icon: PropTypes.node,
    label: PropTypes.string.isRequired,
    value: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
    suffix: PropTypes.string,
};

export const ProgressRing = ({ pctComplete, completedCount, totalCount }) => {
    const reduced = prefersReducedMotion();
    const [animated, setAnimated] = useState(() => reduced);
    const ref = useRef(null);
    const r = 70;
    const circ = 2 * Math.PI * r;
    const offset = circ - (pctComplete / 100) * circ;

    useEffect(() => {
        if (prefersReducedMotion()) return undefined;
        const obs = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) {
                setAnimated(true);
                obs.disconnect();
            }
        }, { threshold: 0.3 });
        if (ref.current) obs.observe(ref.current);
        return () => obs.disconnect();
    }, []);

    const isShown = reduced || animated;

    return (
        <div ref={ref} className="flex flex-col items-center justify-center">
            <svg width="180" height="180" className="transform -rotate-90">
                <circle cx="90" cy="90" r={r} stroke="currentColor" className="text-gray-200 dark:text-gray-700" strokeWidth="12" fill="none" />
                <circle
                    cx="90"
                    cy="90"
                    r={r}
                    stroke="url(#ringGrad)"
                    strokeWidth="12"
                    fill="none"
                    strokeLinecap="round"
                    strokeDasharray={circ}
                    strokeDashoffset={isShown ? offset : circ}
                    style={{ transition: reduced ? 'none' : 'stroke-dashoffset 1.5s ease-out' }}
                />
                <defs>
                    <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#6ee7b7" />
                        <stop offset="100%" stopColor="#34d399" />
                    </linearGradient>
                </defs>
            </svg>
            <div className="absolute text-center">
                <p className="text-3xl font-display font-bold text-primary dark:text-gray-100">{pctComplete}%</p>
                <p className="text-xs text-secondary dark:text-gray-400 mt-0.5">{completedCount} / {totalCount} read</p>
            </div>
        </div>
    );
};

ProgressRing.propTypes = {
    pctComplete: PropTypes.number.isRequired,
    completedCount: PropTypes.number.isRequired,
    totalCount: PropTypes.number.isRequired,
};
