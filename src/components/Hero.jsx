import React, { useState, useEffect } from 'react';
import { BsSteam } from 'react-icons/bs';
import { loadSteamStats } from '../lib/steam';
import { useScrollAnimation } from '../hooks/useScrollAnimation';
import { lenisRef } from '../lib/scrollController';

const Hero = () => {
    const animRef = useScrollAnimation({ threshold: 0.1 });
    const [steam, setSteam] = useState(null);

    useEffect(() => {
        let mounted = true;
        loadSteamStats().then((data) => {
            if (mounted && data) setSteam(data);
        }).catch(() => {});
        return () => {
            mounted = false;
        };
    }, []);

    const scrollToProjects = (e) => {
        e.preventDefault();
        const el = document.querySelector('#projects');
        if (el) {
            if (lenisRef?.current) {
                lenisRef.current.scrollTo(el);
            } else {
                el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }
    };

    return (
        <section id="hero" className="scroll-mt-20 pb-12 pt-10 border-b border-border dark:border-gray-800" ref={animRef} data-animate>
            <div className="flex flex-col md:flex-row gap-10 items-center md:items-start">
                <div className="relative">
                    <div className="w-28 h-28 md:w-32 md:h-32 rounded-[30%] overflow-hidden ring-4 ring-gray-50 dark:ring-gray-800/50 shadow-xl">
                        <img
                            src="/assets/images/PFP.webp"
                            alt="Ralph Dulla's profile photo"
                            className="w-full h-full object-cover"
                            width="128"
                            height="128"
                            fetchPriority="high"
                            loading="eager"
                            decoding="async"
                            onError={(e) => {
                                e.currentTarget.onerror = null;
                                e.currentTarget.src = 'https://ui-avatars.com/api/?name=Ralph+Dulla&background=random';
                            }}
                        />
                    </div>
                </div>

                <div className="space-y-6 text-center md:text-left flex-1">
                    <div>
                        <h1 className="text-4xl md:text-5xl font-display font-bold tracking-tight text-primary dark:text-gray-100">
                            Ralph Dulla
                        </h1>
                        <p className="text-lg text-secondary dark:text-gray-400 font-medium mt-2">
                            Computer Science Student & Developer
                        </p>
                        <div className="mt-3 min-h-[28px] flex justify-center md:justify-start">
                            {steam && (steam.onlineState === 'in-game' || steam.onlineState === 'online') && (
                                <a
                                    href={steam.profileUrl || 'https://steamcommunity.com/profiles/76561198417375364/'}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label="Steam profile & activity"
                                    className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium border transition-colors shadow-sm ${
                                        steam.onlineState === 'in-game'
                                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:border-emerald-300'
                                            : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:border-blue-300'
                                    }`}
                                >
                                    <span className={`w-2 h-2 rounded-full ${steam.onlineState === 'in-game' ? 'bg-emerald-500 animate-pulse' : 'bg-blue-500'}`} />
                                    <BsSteam className="w-3.5 h-3.5" />
                                    {steam.onlineState === 'in-game' ? (
                                        <span>
                                            Playing <strong className="font-semibold text-emerald-900 dark:text-emerald-100">{steam.currentGame || (steam.stateMessage || '').replace(/^Playing\s+/i, '')}</strong> on Steam
                                        </span>
                                    ) : (
                                        <span>Online on Steam</span>
                                    )}
                                </a>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-y-8 gap-x-6 justify-center md:justify-start items-center">
                        {/* Social Links Group */}
                        <div className="flex gap-5 items-center">
                            <a href="https://github.com/Ralph-Dulla-23" target="_blank" rel="noopener noreferrer" aria-label="GitHub Profile" className="text-gray-900 dark:text-white hover:opacity-70 transition-opacity cursor-pointer">
                                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z" /></svg>
                            </a>
                            <a href="https://www.facebook.com/Rapphaeell" target="_blank" rel="noopener noreferrer" aria-label="Facebook Profile" className="text-blue-600 dark:text-blue-500 hover:opacity-70 transition-opacity cursor-pointer">
                                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.791-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" /></svg>
                            </a>
                            <a href="https://www.linkedin.com/in/ralph-vincent-n-dulla-115b46392/" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn Profile" className="text-blue-500 dark:text-blue-400 hover:opacity-70 transition-opacity cursor-pointer">
                                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" /></svg>
                            </a>
                        </div>

                        <div className="hidden sm:block w-px h-6 bg-border dark:bg-gray-800"></div>

                        {/* Action Buttons Group */}
                        <div className="flex flex-col sm:flex-row gap-4 sm:gap-6 items-center md:items-start w-full sm:w-auto font-medium">
                            <button
                                type="button"
                                onClick={scrollToProjects}
                                className="min-h-[44px] px-3 py-2 text-sm text-secondary dark:text-gray-400 hover:text-primary dark:hover:text-gray-100 transition-colors cursor-pointer border-b border-transparent hover:border-primary dark:hover:border-gray-100 inline-flex items-center"
                            >
                                View My Work ↓
                            </button>

                            <a
                                href="/assets/RalphDulla_Resume.pdf"
                                download
                                className="min-h-[44px] px-3 py-2 text-sm text-secondary dark:text-gray-400 hover:text-primary dark:hover:text-gray-100 transition-colors cursor-pointer inline-flex items-center gap-2 border-b border-transparent hover:border-primary dark:hover:border-gray-100"
                            >
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                </svg>
                                Download CV
                            </a>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
};

export default Hero;
