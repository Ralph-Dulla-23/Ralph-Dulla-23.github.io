import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    Tooltip,
    Cell,
    CartesianGrid,
} from 'recharts';
import {
    BsBarChart,
    BsStarFill,
    BsCalendarCheck,
    BsLaptop,
    BsController,
} from 'react-icons/bs';

const GENRE_BAR_COLORS = ['#10b981', '#06b6d4', '#6366f1', '#8b5cf6', '#ec4899', '#f59e0b', '#3b82f6'];

const getRatingColor = (score) => {
    if (score >= 9) return '#10b981';
    if (score >= 8) return '#8b5cf6';
    if (score >= 7) return '#3b82f6';
    if (score >= 6) return '#f59e0b';
    return '#ef4444';
};

const CustomChartTooltip = ({ active, payload, label, darkMode, suffix = 'games' }) => {
    if (active && payload && payload.length) {
        const val = payload[0].value;
        const unitLabel =
            val === 1
                ? /\bgames\b/i.test(suffix)
                    ? suffix.replace(/\bgames\b/i, 'game')
                    : suffix.replace(/s$/, '')
                : suffix;
        return (
            <div
                className={`px-3 py-1.5 rounded-lg text-xs shadow-lg border ${
                    darkMode
                        ? 'bg-gray-900/95 border-gray-700 text-gray-100'
                        : 'bg-white/95 border-gray-200 text-gray-800'
                }`}
            >
                <p className="font-semibold">{label}</p>
                <p className="text-[11px] text-secondary dark:text-gray-400 mt-0.5">
                    <span className="font-bold text-primary dark:text-gray-100">{val}</span>{' '}
                    {unitLabel}
                </p>
            </div>
        );
    }
    return null;
};

CustomChartTooltip.propTypes = {
    active: PropTypes.bool,
    payload: PropTypes.array,
    label: PropTypes.any,
    darkMode: PropTypes.bool,
    suffix: PropTypes.string,
};

const PublicGamesAnalytics = ({ games = [], darkMode = false }) => {
    const axisColor = darkMode ? '#374151' : '#e5e7eb';
    const textColor = darkMode ? '#9ca3af' : '#6b7280';
    const gridColor = darkMode ? '#1f2937' : '#f3f4f6';
    const safeGames = useMemo(() => (Array.isArray(games) ? games : []), [games]);

    const ratedGamesCount = useMemo(
        () => safeGames.filter((g) => Number(g?.rating) > 0).length,
        [safeGames]
    );

    const finishedGamesCount = useMemo(
        () => safeGames.filter((g) => g?.status === 'finished' || g?.finishedOn).length,
        [safeGames]
    );

    const ratingDistribution = useMemo(() => {
        const rated = safeGames.filter((g) => Number(g?.rating) > 0);
        if (rated.length === 0) return [];

        const bucketCounts = {};
        for (let r = 1; r <= 10; r += 1) {
            bucketCounts[r] = 0;
        }

        rated.forEach((g) => {
            const val = Math.round(Number(g.rating));
            if (val >= 1 && val <= 10) {
                bucketCounts[val] = (bucketCounts[val] || 0) + 1;
            }
        });

        const nonZeroRatings = Object.entries(bucketCounts)
            .filter(([, count]) => count > 0)
            .map(([r]) => Number(r));

        const minR = nonZeroRatings.length > 0 ? Math.max(1, Math.min(...nonZeroRatings) - 1) : 1;
        const maxR = 10;

        const data = [];
        for (let r = minR; r <= maxR; r += 1) {
            data.push({
                rating: `${r}/10`,
                rawRating: r,
                count: bucketCounts[r] || 0,
            });
        }
        return data;
    }, [safeGames]);

    const finishedByYear = useMemo(() => {
        const yearMap = {};
        safeGames.forEach((g) => {
            const dateStr = typeof g?.finishedOn === 'string' ? g.finishedOn : String(g?.finishedOn || '');
            const year = dateStr.slice(0, 4);
            if (year && !Number.isNaN(Number(year)) && year.length === 4) {
                yearMap[year] = (yearMap[year] || 0) + 1;
            }
        });

        return Object.entries(yearMap)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([year, count]) => ({
                year,
                count,
            }));
    }, [safeGames]);

    const topGameGenres = useMemo(() => {
        const genreMap = {};
        safeGames.forEach((g) => {
            const list = Array.isArray(g?.genres)
                ? g.genres
                : typeof g?.genre === 'string'
                    ? g.genre.split(',').map((s) => s.trim())
                    : [];
            list.forEach((genre) => {
                if (genre && typeof genre === 'string') {
                    const clean = genre.trim();
                    if (clean) {
                        genreMap[clean] = (genreMap[clean] || 0) + 1;
                    }
                }
            });
        });

        return Object.entries(genreMap)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 7)
            .map(([genre, count]) => ({
                genre,
                count,
            }));
    }, [safeGames]);

    return (
        <section className="mb-10 space-y-6">
            <div className="flex items-center gap-2">
                <BsBarChart className="w-4 h-4 text-purple-500" />
                <h3 className="text-sm font-display font-semibold text-primary dark:text-gray-100 uppercase tracking-wider">
                    Gaming Analytics
                </h3>
            </div>

            {/* Top Charts Row: Rating Distribution & Finished Games by Year */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Rating Distribution */}
                <div className="bg-white dark:bg-gray-900 rounded-2xl p-5 border border-gray-100 dark:border-gray-800 shadow-sm flex flex-col justify-between">
                    <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-2">
                            <BsStarFill className="w-3.5 h-3.5 text-amber-400" />
                            <h4 className="text-xs font-display font-semibold text-primary dark:text-gray-100 uppercase tracking-wider">
                                Rating Distribution
                            </h4>
                        </div>
                        <span className="text-[11px] text-secondary dark:text-gray-400">
                            {ratedGamesCount} rated
                        </span>
                    </div>

                    {ratingDistribution.length === 0 || safeGames.length === 0 ? (
                        <div className="h-56 flex flex-col items-center justify-center text-secondary dark:text-gray-500 text-xs">
                            <BsStarFill className="w-6 h-6 mb-2 opacity-30 text-amber-400" />
                            No rating data logged yet
                        </div>
                    ) : (
                        <div className="w-full h-56 min-h-[220px]">
                            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
                                <BarChart
                                    data={ratingDistribution}
                                    margin={{ top: 10, right: 10, left: -25, bottom: 0 }}
                                >
                                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                                    <XAxis
                                        dataKey="rating"
                                        stroke={textColor}
                                        fontSize={11}
                                        tickLine={false}
                                        axisLine={{ stroke: axisColor }}
                                    />
                                    <YAxis
                                        stroke={textColor}
                                        fontSize={11}
                                        tickLine={false}
                                        axisLine={{ stroke: axisColor }}
                                        allowDecimals={false}
                                    />
                                    <Tooltip content={<CustomChartTooltip darkMode={darkMode} suffix="games" />} />
                                    <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                                        {ratingDistribution.map((entry) => (
                                            <Cell
                                                key={`cell-rating-${entry.rawRating}`}
                                                fill={getRatingColor(entry.rawRating)}
                                            />
                                        ))}
                                    </Bar>
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    )}
                </div>

                {/* Finished Games by Year */}
                <div className="bg-white dark:bg-gray-900 rounded-2xl p-5 border border-gray-100 dark:border-gray-800 shadow-sm flex flex-col justify-between">
                    <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-2">
                            <BsCalendarCheck className="w-3.5 h-3.5 text-purple-500" />
                            <h4 className="text-xs font-display font-semibold text-primary dark:text-gray-100 uppercase tracking-wider">
                                Finished by Year
                            </h4>
                        </div>
                        <span className="text-[11px] text-secondary dark:text-gray-400">
                            {finishedGamesCount} finished
                        </span>
                    </div>

                    {finishedByYear.length === 0 || safeGames.length === 0 ? (
                        <div className="h-56 flex flex-col items-center justify-center text-secondary dark:text-gray-500 text-xs">
                            <BsCalendarCheck className="w-6 h-6 mb-2 opacity-30 text-purple-400" />
                            No finish dates recorded yet
                        </div>
                    ) : (
                        <div className="w-full h-56 min-h-[220px]">
                            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
                                <BarChart
                                    data={finishedByYear}
                                    margin={{ top: 10, right: 10, left: -25, bottom: 0 }}
                                >
                                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                                    <XAxis
                                        dataKey="year"
                                        stroke={textColor}
                                        fontSize={11}
                                        tickLine={false}
                                        axisLine={{ stroke: axisColor }}
                                    />
                                    <YAxis
                                        stroke={textColor}
                                        fontSize={11}
                                        tickLine={false}
                                        axisLine={{ stroke: axisColor }}
                                        allowDecimals={false}
                                    />
                                    <Tooltip content={<CustomChartTooltip darkMode={darkMode} suffix="games finished" />} />
                                    <Bar dataKey="count" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    )}
                </div>
            </div>

            {/* Top Genres Distribution */}
            <div className="bg-white dark:bg-gray-900 rounded-2xl p-5 border border-gray-100 dark:border-gray-800 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                        <BsLaptop className="w-3.5 h-3.5 text-emerald-500" />
                        <h4 className="text-xs font-display font-semibold text-primary dark:text-gray-100 uppercase tracking-wider">
                            Top Genres Distribution
                        </h4>
                    </div>
                    <span className="text-[11px] text-secondary dark:text-gray-400">
                        {topGameGenres.length} genres
                    </span>
                </div>

                {topGameGenres.length === 0 || safeGames.length === 0 ? (
                    <div className="h-48 flex flex-col items-center justify-center text-secondary dark:text-gray-500 text-xs">
                        <BsController className="w-6 h-6 mb-2 opacity-30 text-emerald-400" />
                        No genre tags recorded in game logs yet
                    </div>
                ) : (
                    <div className="w-full h-64 min-h-[220px]">
                        <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
                            <BarChart
                                data={topGameGenres}
                                layout="vertical"
                                margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
                            >
                                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                                <XAxis
                                    type="number"
                                    stroke={textColor}
                                    fontSize={11}
                                    tickLine={false}
                                    axisLine={{ stroke: axisColor }}
                                    allowDecimals={false}
                                />
                                <YAxis
                                    type="category"
                                    dataKey="genre"
                                    stroke={textColor}
                                    fontSize={11}
                                    tickLine={false}
                                    axisLine={{ stroke: axisColor }}
                                    width={100}
                                />
                                <Tooltip content={<CustomChartTooltip darkMode={darkMode} suffix="games" />} />
                                <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                                    {topGameGenres.map((entry, index) => (
                                        <Cell
                                            key={`cell-genre-${entry.genre}`}
                                            fill={GENRE_BAR_COLORS[index % GENRE_BAR_COLORS.length]}
                                        />
                                    ))}
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                )}
            </div>
        </section>
    );
};

PublicGamesAnalytics.propTypes = {
    games: PropTypes.arrayOf(PropTypes.object),
    darkMode: PropTypes.bool,
};

export default PublicGamesAnalytics;
