import React, { useState, useEffect } from 'react';
import PropTypes from 'prop-types';

/**
 * A typewriter effect component that cycles through an array of labels.
 * Respects prefers-reduced-motion and pauses when the document tab is hidden.
 *
 * @component
 * @param {Object} props
 * @param {string[]} props.labels - Array of strings to cycle through
 * @param {number} [props.typeSpeed=100] - Speed of typing in ms
 * @param {number} [props.backSpeed=50] - Speed of deleting in ms
 * @param {number} [props.delay=2000] - Pause duration before deleting in ms
 */
const Typewriter = ({ labels, typeSpeed = 100, backSpeed = 50, delay = 2000 }) => {
    const [displayText, setDisplayText] = useState('');
    const [labelIndex, setLabelIndex] = useState(0);
    const [isDeleting, setIsDeleting] = useState(false);
    const [isPaused, setIsPaused] = useState(false);
    const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
        typeof window !== 'undefined' &&
        Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    );
    const [isHidden, setIsHidden] = useState(() =>
        typeof document !== 'undefined' ? document.hidden : false
    );

    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
            return undefined;
        }
        const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        const handleChange = () => setPrefersReducedMotion(mediaQuery.matches);
        mediaQuery.addEventListener?.('change', handleChange);
        return () => mediaQuery.removeEventListener?.('change', handleChange);
    }, []);

    useEffect(() => {
        if (typeof document === 'undefined') return undefined;
        const handleVisibility = () => setIsHidden(document.hidden);
        document.addEventListener('visibilitychange', handleVisibility);
        return () => document.removeEventListener('visibilitychange', handleVisibility);
    }, []);

    useEffect(() => {
        if (prefersReducedMotion || isHidden || !Array.isArray(labels) || labels.length === 0) {
            return undefined;
        }

        const currentLabel = labels[labelIndex] || '';

        // Determine the speed based on current action
        let speed = isDeleting ? backSpeed : typeSpeed;
        if (isPaused) speed = delay;

        const handleTick = () => {
            if (isPaused) {
                setIsPaused(false);
                setIsDeleting(true);
                return;
            }

            if (!isDeleting) {
                const nextText = currentLabel.substring(0, displayText.length + 1);
                setDisplayText(nextText);

                if (nextText === currentLabel) {
                    setIsPaused(true);
                }
            } else {
                const nextText = currentLabel.substring(0, displayText.length - 1);
                setDisplayText(nextText);

                if (nextText === '') {
                    setIsDeleting(false);
                    setLabelIndex((prev) => (prev + 1) % labels.length);
                }
            }
        };

        const timeout = setTimeout(handleTick, speed);
        return () => clearTimeout(timeout);
    }, [displayText, isDeleting, isPaused, labelIndex, labels, typeSpeed, backSpeed, delay, prefersReducedMotion, isHidden]);

    if (prefersReducedMotion) {
        return <span className="inline-flex items-center">{labels?.[0] || ''}</span>;
    }

    return (
        <span className="inline-flex items-center">
            {displayText}
            <span className="ml-1 border-r-2 border-current h-5 animate-pulse" aria-hidden="true"></span>
        </span>
    );
};

Typewriter.propTypes = {
    labels: PropTypes.arrayOf(PropTypes.string).isRequired,
    typeSpeed: PropTypes.number,
    backSpeed: PropTypes.number,
    delay: PropTypes.number,
};

export default Typewriter;
