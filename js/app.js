// ════════════════════════════════════════════════════════════════
        //  CINEVORA — Complete Application
        //  Player: No controls — only Servers dropdown with 10 sources
        //  No pop-ups, no new tabs — all inside the app.
        // ════════════════════════════════════════════════════════════════

        // ─── THEME CONFIGURATION ───
        const THEME_CATEGORIES = {
            'Modern Tech': ['cyberpunk', 'nord', 'dracula', 'onedark', 'github-dark', 'slate', 'oled', 'matrix'],
            'Earthy & Nature': ['forest', 'sahara', 'ocean', 'volcano', 'winter', 'clay'],
            'Pastel Palette': ['candy', 'matcha', 'lavender', 'lemon', 'mint', 'peach', 'bubblegum', 'vintage'],
            'Vibrant & Premium': ['royal', 'gold', 'sunset', 'crimson', 'cyber-light', 'arcade', 'teal', 'coffee']
        };

        // ─── AUTHORIZED STREAMING & TRAILER SOURCES ───
        let activePlaybackSources = [];
        let activeSubtitleUrl = null;
        let selectedYear = 'all';
        let selectedMinRating = '0';

        // ─── CONSTANTS ───
        const IMG_BASE = 'https://image.tmdb.org/t/p/w500';
        const IMG_ORIGINAL = 'https://image.tmdb.org/t/p/original';
        const IMG_NA = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="300" viewBox="0 0 200 300"%3E%3Crect width="200" height="300" fill="%231a2332"/%3E%3Ctext x="100" y="150" font-family="sans-serif" font-size="18" fill="%2364748b" text-anchor="middle"%3ENo Image%3C/text%3E%3C/svg%3E';

        // ─── BLOCKED CONTENT ───
        const BLOCKED_TITLES = ['nude', 'porn', 'xxx', 'sex', 'adult', 'erotic', 'uncensored'];

        function isBlockedMovie(title) {
            if (!title) return false;
            const lower = title.toLowerCase().trim();
            for (const b of BLOCKED_TITLES) {
                if (lower === b || lower.includes(b)) return true;
            }
            return false;
        }

        function filterBlockedMovies(movies) {
            if (!movies || !Array.isArray(movies)) return movies;
            return movies.filter(m => !isBlockedMovie(m.title || m.name || ''));
        }

        // ─── STATE ───
        let currentUser = null;
        const safeStorage = typeof localStorage !== 'undefined'
            ? localStorage
            : { getItem: () => null, setItem: () => {}, removeItem: () => {} };
        let usersDB = JSON.parse(safeStorage.getItem('cineverse_users')) || [];
        let watchlist = [];
        let recentlyViewed = [];
        let currentPage = 'home';
        let browseMovies = [];
        let filteredBrowseMovies = [];
        let selectedGenre = 'all';
        let sortBy = 'vote_average.desc';
        let selectedLanguage = 'all';
        let recognition = null;
        let isListening = false;
        let theme = 'cyberpunk';
        let movieReviews = JSON.parse(safeStorage.getItem('cineverse_reviews')) || {};

        // Compare state
        let compareMovies = [];
        let compareResults = null;
        let radarChartInstance = null;
        let barChartInstance = null;
        let pieChartInstance = null;

        // Player state
        let playerModal = null;
        let playerIframe = null;
        let playerHtmlVideo = null;
        let playerHtmlControls = null;
        let playerPlayPauseBtn = null;
        let playerTimeDisplay = null;
        let playerProgressBar = null;
        let playerMuteBtn = null;
        let playerVolumeSlider = null;
        let playerSubtitleBtn = null;
        let playerSourceBadge = null;
        let playerLoading = null;
        let playerError = null;
        let playerCloseBtn = null;
        let playerTitleEl = null;
        let playerServerSelect = null;
        let playerFullscreenBtn = null;
        let playerStatusDot = null;
        let playerStatusText = null;
        let currentMovieData = null;
        let currentServerIndex = 0;
        let playbackStartedAt = null;
        let currentProgressPct = 0;
        let lastProgressSyncAt = 0;

        // ─── HELPERS ───
        const hasBrowserEnv = typeof window !== 'undefined' && typeof document !== 'undefined';
        const configuredApiBaseUrl = hasBrowserEnv ? (window.CINEVORA_API_BASE_URL || '').trim() : '';
        const isFileProtocol = hasBrowserEnv && window.location?.protocol === 'file:';
        const isLocalDevelopment = hasBrowserEnv && (['localhost', '127.0.0.1'].includes(window.location?.hostname) || isFileProtocol);
        const API_BASE_URL = (configuredApiBaseUrl ||
            (isLocalDevelopment && window.location?.port !== '5000' ? 'http://localhost:5000' : '')
        ).replace(/\/+$/, '');

        function apiUrl(path) {
            return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
        }

        function toast(msg, type = 'info') {
            const t = document.getElementById('toastMsg');
            const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
            t.textContent = `${icons[type] || ''} ${msg}`;
            t.style.display = 'block';
            clearTimeout(t._timer);
            t._timer = setTimeout(() => t.style.display = 'none', 2800);
        }

        function fetchJSON(url) {
            return fetch(url).then(r => r.json()).catch(() => null);
        }

        function apiRequest(url, options = {}) {
            const token = localStorage.getItem('cinevora_token');
            const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
            if (token) headers.Authorization = `Bearer ${token}`;
            return fetch(apiUrl(url), { ...options, headers }).then(async response => {
                const data = await response.json().catch(() => null);
                if (!response.ok) throw new Error(data?.message || 'Request failed');
                return data;
            });
        }

        function recordSearch(query) {
            if (!currentUser || !localStorage.getItem('cinevora_token') || !query) return;
            apiRequest('/api/search-history', {
                method: 'POST',
                body: JSON.stringify({ query })
            }).catch(() => { });
        }

        function getPoster(path) { return path ? IMG_BASE + path : IMG_NA; }

        function getBackdrop(path) { return path ? IMG_ORIGINAL + path : ''; }

        function getYear(date) { return date ? date.split('-')[0] : ''; }

        function formatRuntime(min) {
            if (!min) return '';
            const h = Math.floor(min / 60);
            const m = min % 60;
            return h > 0 ? `${h}h ${m}min` : `${m}min`;
        }

        function escapeHtml(value) {
            return String(value ?? '').replace(/[&<>"']/g, char => ({
                '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
            })[char]);
        }

        // ─── COMPARE CATEGORIES ───
        const COMPARE_CATEGORIES = [
            { key: 'story', label: 'Story', icon: 'fa-book', sub: 'Plot, narrative, twists' },
            { key: 'music', label: 'Music', icon: 'fa-music', sub: 'Songs, soundtrack' },
            { key: 'bgm', label: 'BGM', icon: 'fa-headphones', sub: 'Background score' },
            { key: 'acting', label: 'Acting', icon: 'fa-mask-theater', sub: 'Performances' },
            { key: 'editing', label: 'Editing', icon: 'fa-scissors', sub: 'Pacing, cuts' },
            { key: 'direction', label: 'Direction', icon: 'fa-clapperboard', sub: 'Vision & execution' },
            { key: 'cinematography', label: 'Cinematography', icon: 'fa-camera', sub: 'Visual composition' },
            { key: 'vfx', label: 'Visual Effects', icon: 'fa-wand-sparkles', sub: 'VFX & CGI' },
            { key: 'dialogues', label: 'Dialogues', icon: 'fa-comment', sub: 'Writing & wit' },
            { key: 'emotional', label: 'Emotional Impact', icon: 'fa-heart', sub: 'Feel & resonance' },
            { key: 'entertainment', label: 'Entertainment Value', icon: 'fa-face-laugh', sub: 'Fun & engagement' },
            { key: 'rewatch', label: 'Rewatch Value', icon: 'fa-rotate', sub: 'Repeat viewing' }
        ];

        // ─── COMPARE ENGINE ───
        async function addMovieToCompare(title) {
            const query = (title || '').trim();
            if (!query) {
                toast('Enter a movie title', 'warning');
                return;
            }
            if (compareMovies.length >= 5) {
                toast('Maximum 5 movies for comparison', 'warning');
                return;
            }

            try {
                const data = await api.tmdb.search(query);
                if (!data?.results?.length) {
                    toast('Movie not found', 'error');
                    return;
                }

                const m = data.results[0];
                if (compareMovies.some(cm => cm.id === m.id)) {
                    toast('Movie already in comparison', 'warning');
                    return;
                }

                const details = await api.tmdb.details('movie', m.id);
                compareMovies.push({
                    id: m.id,
                    title: m.title || m.name || 'Untitled',
                    year: getYear(m.release_date),
                    poster: getPoster(m.poster_path),
                    vote_average: m.vote_average || 0,
                    imdb_id: details?.imdb_id || '',
                    runtime: details?.runtime || 0,
                    genres: (details?.genres || []).map(g => g.name).slice(0, 3).join(', ')
                });

                renderCompareSelected();
                document.getElementById('compareSearchInput').value = '';
                toast(`Added "${m.title}" to comparison`, 'success');
            } catch (error) {
                console.error('Compare search error', error);
                toast('Error searching for movie', 'error');
            }
        }

        function removeCompareMovie(id) {
            compareMovies = compareMovies.filter(m => m.id !== id);
            renderCompareSelected();
            document.getElementById('compareResults')?.classList.remove('active');
            destroyCharts();
            toast('Removed from comparison', 'info');
        }

        function renderCompareSelected() {
            const container = document.getElementById('compareSelected');
            if (!container) return;
            if (compareMovies.length === 0) {
                container.innerHTML = `<div class="empty-hint">Add movies above to start comparing. (2–5 movies)</div>`;
                document.getElementById('compareRunBtn').disabled = true;
                return;
            }
            container.innerHTML = '';
            compareMovies.forEach(m => {
                const div = document.createElement('div');
                div.className = 'selected-movie';
                div.innerHTML = `
                    <img src="${m.poster || IMG_NA}" alt="${m.title}" onerror="this.src='${IMG_NA}'" />
                    <div class="info">
                        <span class="title">${m.title}</span>
                        <span class="year">${m.year || ''} ⭐ ${m.vote_average ? m.vote_average.toFixed(1) : '—'}</span>
                    </div>
                    <button class="remove-sel" data-id="${m.id}"><i class="fas fa-times"></i></button>
                `;
                div.querySelector('.remove-sel')?.addEventListener('click', function (e) {
                    e.stopPropagation();
                    removeCompareMovie(parseInt(this.dataset.id, 10));
                });
                container.appendChild(div);
            });
            document.getElementById('compareRunBtn').disabled = compareMovies.length < 2;
        }

        function destroyCharts() {
            if (radarChartInstance) { radarChartInstance.destroy(); radarChartInstance = null; }
            if (barChartInstance) { barChartInstance.destroy(); barChartInstance = null; }
            if (pieChartInstance) { pieChartInstance.destroy(); pieChartInstance = null; }
        }

        async function generateComparison() {
            if (compareMovies.length < 2) {
                toast('Add at least 2 movies to compare', 'warning');
                return;
            }

            const resultsDiv = document.getElementById('compareResults');
            try {
                const response = await fetch(apiUrl('/api/movies/compare'), {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ movies: compareMovies.map(movie => movie.title) })
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.message || 'Comparison failed');
                resultsDiv?.classList.add('active');

                const scores = data.movies.map(result => {
                    const movie = compareMovies.find(item => item.title.toLowerCase() === result.title.toLowerCase()) || { title: result.title };
                    const sourceScores = result.scores || {};
                    const categoryScores = COMPARE_CATEGORIES.map((category, index) => {
                        const pillarValues = Object.values(sourceScores);
                        return pillarValues.length ? pillarValues[index % pillarValues.length] : 5;
                    });
                    return {
                        movie,
                        pillars: {
                            social: sourceScores.social_buzz ?? sourceScores.theatrical_cultural_impact ?? 5,
                            sentiment: sourceScores.comment_sentiment ?? sourceScores.audience_satisfaction ?? 5,
                            audience: sourceScores.verified_ratings ?? 5,
                            craft: sourceScores.screenplay_craft ?? sourceScores.critical_craft ?? 5,
                            theatrical: sourceScores.theatrical_value ?? sourceScores.theatrical_cultural_impact ?? 5
                        },
                        verdict: result.composite_score,
                        scores: categoryScores,
                        result
                    };
                });

                const averages = scores.map(s => s.verdict / 10);
                const bestIdx = scores.reduce((best, score, idx) => score.verdict > scores[best].verdict ? idx : best, 0);
                const winner = scores[bestIdx].movie;
                const lowest = scores.reduce((worst, score, idx) => score.verdict < scores[worst].verdict ? idx : worst, 0);
                document.getElementById('winnerBadge').textContent = `Winner: ${data.comparison_summary.winner} · ${scores[bestIdx].verdict.toFixed(1)}/100`;

                destroyCharts();
                renderCategoryWinners(data.category_winners || {});
                renderComparisonInsights(scores, data.mode);
                renderVerdictTable(scores, data.mode);
                renderVerdictTakeaway(scores[bestIdx], scores[lowest], data.comparison_summary?.winner_reason);
                renderRadarChart(scores);
                renderBarChart(scores);
                renderPieChart(scores, averages);
                renderRankingList(scores, averages);

                compareResults = { scores, averages, winner, summary: data.comparison_summary };
                toast('Comparison generated!', 'success');
            } catch (error) {
                console.error('Comparison error', error);
                toast(error.message || 'Unable to generate comparison', 'error');
            }
        }

        function roundScore(value) {
            return Math.round(Math.max(0, Math.min(10, value)) * 10) / 10;
        }

        function scoreFromSeed(seed, minimum, range) {
            let hash = 0;
            for (let idx = 0; idx < seed.length; idx++) hash = ((hash << 5) - hash + seed.charCodeAt(idx)) | 0;
            return roundScore(minimum + (Math.abs(hash) % 1000) / 1000 * range);
        }

        function verdictClassification(score) {
            if (score >= 85) return 'MUST WATCH';
            if (score >= 75) return 'GOOD';
            if (score >= 65) return 'ABOVE AVERAGE';
            if (score >= 50) return 'AVERAGE';
            return 'BAD / SKIP';
        }

        function formatMoney(amount) {
            const num = Number(amount);
            if (!Number.isFinite(num) || num <= 0) return 'N/A';
            if (num >= 1e9) return `$${(num / 1e9).toFixed(2)}B`;
            if (num >= 1e6) return `$${(num / 1e6).toFixed(1)}M`;
            return `$${num.toLocaleString()}`;
        }

        function renderCategoryWinners(winners) {
            const container = document.getElementById('categoryWinners');
            if (!container) return;
            const entries = [
                ['Best Rated (TMDB)', winners.best_rated],
                ['Box Office Leader', winners.box_office_leader],
                ['Most Popular', winners.most_popular],
                ['Critical Craft / Composite', winners.critical_craft || winners.overall_composite],
            ].filter(([, val]) => Boolean(val));
            container.innerHTML = entries.map(([label, val]) => `
                <div class="cat-winner-card">
                    <span>${escapeHtml(label)}</span>
                    <strong>🏆 ${escapeHtml(val)}</strong>
                </div>
            `).join('');
        }

        function renderComparisonInsights(scores, mode) {
            const container = document.getElementById('compareDetailsGrid');
            if (!container) return;
            container.innerHTML = scores.map(({ movie, result, verdict }) => {
                const meta = result.metadata || {};
                const strengths = result.strengths || result.pros || [];
                const weaknesses = result.weaknesses || result.cons || [];
                const rec = result.recommendation || result.theatrical_recommendation || 'OTT';
                const genres = (meta.genres || []).slice(0, 3).join(', ') || movie.genres || 'N/A';
                return `
                    <div class="compare-detail-card">
                        <div class="compare-detail-head">
                            <h4>${escapeHtml(movie.title)} ${result.year ? `(${result.year})` : ''}</h4>
                            <span class="compare-rec-pill">${escapeHtml(rec)} · ${verdict.toFixed(1)}</span>
                        </div>
                        <div class="compare-meta-list">
                            <div><strong>TMDB:</strong> ${meta.tmdb_rating != null ? `${Number(meta.tmdb_rating).toFixed(1)}/10` : 'N/A'}</div>
                            <div><strong>IMDb:</strong> ${meta.imdb_rating != null ? `${Number(meta.imdb_rating).toFixed(1)}/10` : 'Not configured'}</div>
                            <div><strong>Runtime:</strong> ${meta.runtime ? formatRuntime(meta.runtime) : 'N/A'}</div>
                            <div><strong>Release:</strong> ${escapeHtml(meta.release_date || 'N/A')}</div>
                            <div><strong>Budget:</strong> ${formatMoney(meta.budget)}</div>
                            <div><strong>Revenue:</strong> ${formatMoney(meta.revenue)}</div>
                            <div style="grid-column:1 / -1;"><strong>Genres:</strong> ${escapeHtml(genres)}</div>
                            <div style="grid-column:1 / -1;"><strong>Sentiment:</strong> ${escapeHtml(meta.audience_sentiment || 'Not analyzed')} (${meta.review_count || 0} reviews)</div>
                        </div>
                        <div class="compare-pros-cons">
                            <strong>Strengths (${mode === 'ai_enriched' ? 'AI + Metadata' : 'Metadata'}):</strong>
                            <ul>${strengths.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ul>
                            <strong>Weaknesses / Caveats:</strong>
                            <ul>${weaknesses.map(w => `<li>${escapeHtml(w)}</li>`).join('')}</ul>
                            ${result.verdict_summary ? `<p style="margin-top:6px;color:var(--text-primary);">${escapeHtml(result.verdict_summary)}</p>` : ''}
                        </div>
                    </div>
                `;
            }).join('');
        }

        function renderVerdictTable(scores, mode = 'metadata') {
            const container = document.getElementById('verdictTableWrap');
            if (!container) return;
            const columns = [
                ['social', 'Social buzz'],
                ['sentiment', 'Comment sentiment'],
                ['audience', 'Verified ratings'],
                ['craft', 'Screenplay craft'],
                ['theatrical', 'Theatrical value']
            ];
            let html = '<div class="verdict-table-scroll"><table class="verdict-table"><thead><tr><th>Metric / score out of 10</th>';
            scores.forEach(item => { html += `<th>${escapeHtml(item.movie.title)}</th>`; });
            html += '</tr></thead><tbody>';
            columns.forEach(([key, label]) => {
                html += `<tr><th>${label}<span>Five-pillar model input</span></th>`;
                scores.forEach(item => { html += `<td>${item.pillars[key].toFixed(1)}<small>/10</small></td>`; });
                html += '</tr>';
            });
            html += '<tr class="verdict-total"><th>Composite Verdict Score<span>Weighted Evaluation</span></th>';
            scores.forEach(item => { html += `<td>${item.verdict.toFixed(1)}<small>/100</small><em>${verdictClassification(item.verdict)}</em></td>`; });
            html += `</tr></tbody></table></div><p class="data-note">Factual fields (ratings, budget, revenue, runtime, release date, genres) come directly from TMDB & CINEVORA reviews. Pillar scores and summaries are ${mode === 'ai_enriched' ? 'AI-assisted evaluations (Gemini)' : 'metadata-derived estimates'}.</p>`;
            container.innerHTML = html;
        }

        function renderVerdictTakeaway(winner, lowest, winnerReason = '') {
            const container = document.getElementById('verdictTakeaway');
            if (!container) return;
            const winnerLead = Math.max(...Object.values(winner.pillars));
            const lowestDrop = Math.min(...Object.values(lowest.pillars));
            const detail = winnerReason || `${winner.movie.title} led with a ${winner.verdict.toFixed(1)}/100 composite, powered by a strongest pillar of ${winnerLead.toFixed(1)}/10; ${lowest.movie.title} ranked lowest at ${lowest.verdict.toFixed(1)}/100 because its weakest pillar fell to ${lowestDrop.toFixed(1)}/10.`;
            container.innerHTML = `<strong>Key takeaway</strong><span>${escapeHtml(detail)}</span>`;
        }

        function renderRadarChart(scores) {
            const canvas = document.getElementById('radarChart');
            if (!canvas) return;

            const labels = COMPARE_CATEGORIES.map(c => c.label);
            const colors = ['#ff6b6b','#4ecdc4','#45b7d1','#f9ca24','#6c5ce7','#fd79a8','#00b894','#e17055','#0984e3','#fdcb6e','#00cec9','#a29bfe'];
            const datasets = scores.map((s, idx) => ({
                label: s.movie.title,
                data: s.scores,
                backgroundColor: colors[idx % colors.length] + '40',
                borderColor: colors[idx % colors.length],
                borderWidth: 2,
                pointBackgroundColor: colors[idx % colors.length],
                pointBorderColor: '#fff',
                pointRadius: 4,
                pointHoverRadius: 6
            }));

            const ctx = canvas.getContext('2d');
            radarChartInstance = new Chart(ctx, {
                type: 'radar',
                data: { labels, datasets },
                options: {
                    responsive: true,
                    maintainAspectRatio: true,
                    plugins: {
                        legend: {
                            labels: {
                                color: getComputedStyle(document.documentElement).getPropertyValue('--text-secondary') || '#aaa',
                                font: { size: 11, weight: '500' }
                            }
                        }
                    },
                    scales: {
                        r: {
                            angleLines: { color: getComputedStyle(document.documentElement).getPropertyValue('--border-light') || '#333' },
                            grid: { color: getComputedStyle(document.documentElement).getPropertyValue('--border-light') || '#333' },
                            pointLabels: {
                                color: getComputedStyle(document.documentElement).getPropertyValue('--text-primary') || '#fff',
                                font: { size: 10, weight: '600' }
                            },
                            ticks: {
                                color: getComputedStyle(document.documentElement).getPropertyValue('--text-muted') || '#888',
                                backdropColor: 'transparent',
                                stepSize: 2,
                                max: 10,
                                min: 0
                            },
                            min: 0,
                            max: 10
                        }
                    }
                }
            });
        }

        function renderBarChart(scores) {
            const canvas = document.getElementById('barChart');
            if (!canvas) return;

            const categories = COMPARE_CATEGORIES.map(c => c.label);
            const colors = ['#ff6b6b','#4ecdc4','#45b7d1','#f9ca24','#6c5ce7','#fd79a8','#00b894','#e17055','#0984e3','#fdcb6e','#00cec9','#a29bfe'];
            const datasets = scores.map((s, idx) => ({
                label: s.movie.title,
                data: s.scores,
                backgroundColor: colors[idx % colors.length],
                borderColor: colors[idx % colors.length],
                borderWidth: 1,
                borderRadius: 4,
                barPercentage: 0.7,
                categoryPercentage: 0.8
            }));

            const ctx = canvas.getContext('2d');
            barChartInstance = new Chart(ctx, {
                type: 'bar',
                data: { labels: categories, datasets },
                options: {
                    responsive: true,
                    maintainAspectRatio: true,
                    plugins: {
                        legend: {
                            labels: {
                                color: getComputedStyle(document.documentElement).getPropertyValue('--text-secondary') || '#aaa',
                                font: { size: 10, weight: '500' }
                            }
                        }
                    },
                    scales: {
                        x: {
                            grid: { color: getComputedStyle(document.documentElement).getPropertyValue('--border-light') || '#333', drawBorder: false },
                            ticks: {
                                color: getComputedStyle(document.documentElement).getPropertyValue('--text-primary') || '#fff',
                                maxRotation: 35,
                                minRotation: 25,
                                font: { size: 9, weight: '600' }
                            }
                        },
                        y: {
                            grid: { color: getComputedStyle(document.documentElement).getPropertyValue('--border-light') || '#333', drawBorder: false },
                            ticks: {
                                color: getComputedStyle(document.documentElement).getPropertyValue('--text-muted') || '#888',
                                stepSize: 2,
                                max: 10,
                                min: 0
                            },
                            min: 0,
                            max: 10
                        }
                    }
                }
            });
        }

        function renderPieChart(scores, averages) {
            const canvas = document.getElementById('pieChart');
            if (!canvas) return;

            const colors = ['#ff6b6b','#4ecdc4','#45b7d1','#f9ca24','#6c5ce7','#fd79a8','#00b894','#e17055','#0984e3','#fdcb6e','#00cec9','#a29bfe'];
            const data = scores.map((s, idx) => ({
                label: s.movie.title,
                value: averages[idx],
                color: colors[idx % colors.length]
            }));
            const sorted = [...data].sort((a, b) => b.value - a.value);
            const ctx = canvas.getContext('2d');

            pieChartInstance = new Chart(ctx, {
                type: 'doughnut',
                data: {
                    labels: sorted.map(d => d.label),
                    datasets: [{
                        data: sorted.map(d => d.value),
                        backgroundColor: sorted.map(d => d.color + '80'),
                        borderColor: sorted.map(d => d.color),
                        borderWidth: 2,
                        hoverOffset: 8
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: true,
                    plugins: {
                        legend: {
                            position: 'bottom',
                            labels: {
                                color: getComputedStyle(document.documentElement).getPropertyValue('--text-secondary') || '#aaa',
                                font: { size: 11, weight: '500' },
                                padding: 14,
                                usePointStyle: true,
                                pointStyle: 'circle'
                            }
                        }
                    }
                }
            });
        }

        function renderRankingList(scores, averages) {
            const container = document.getElementById('rankingList');
            if (!container) return;

            const data = scores.map((s, idx) => ({
                title: s.movie.title,
                avg: averages[idx],
                poster: s.movie.poster
            }));
            const sorted = data.sort((a, b) => b.avg - a.avg);

            let html = `<div style="font-weight:700;font-size:1rem;margin-bottom:12px;color:var(--text-primary);">
                <i class="fas fa-list" style="color:var(--accent);margin-right:8px;"></i>Overall Ranking
            </div>`;
            sorted.forEach((item, idx) => {
                const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`;
                html += `
                    <div class="rank-item ${idx === 0 ? 'winner' : ''}">
                        <span class="pos">${medal}</span>
                        <span class="title">${item.title}</span>
                        <span class="score">${item.avg.toFixed(1)}<span class="max">/10</span></span>
                    </div>
                `;
            });
            container.innerHTML = html;
        }

        // ─── THEME ───
        function setTheme(themeName) {
            theme = themeName;
            document.documentElement.setAttribute('data-theme', themeName);
            localStorage.setItem('cineverse_theme', themeName);
            document.querySelectorAll('.theme-item').forEach(el => {
                el.classList.toggle('active', el.dataset.theme === themeName);
            });
            toast(`Theme: ${themeName.charAt(0).toUpperCase() + themeName.slice(1).replace('-', ' ')}`, 'success');
        }

        function loadTheme() {
            const saved = localStorage.getItem('cineverse_theme') || 'cyberpunk';
            theme = saved;
            document.documentElement.setAttribute('data-theme', theme);
        }

        function renderThemeModal() {
            const body = document.getElementById('themeModalBody');
            if (!body) return;
            let html = '';
            for (const [category, themes] of Object.entries(THEME_CATEGORIES)) {
                html += `<div class="theme-category"><div class="category-title">${category}</div><div class="theme-grid">`;
                for (const t of themes) {
                    const active = t === theme ? 'active' : '';
                    html += `<button class="theme-item ${active}" data-theme="${t}">
                        <div class="preview"><i class="fas fa-palette"></i></div>
                        <span class="name">${t.charAt(0).toUpperCase() + t.slice(1).replace('-', ' ')}</span>
                    </button>`;
                }
                html += `</div></div>`;
            }
            body.innerHTML = html;
            body.querySelectorAll('.theme-item').forEach(btn => {
                btn.addEventListener('click', function () {
                    setTheme(this.dataset.theme);
                    document.getElementById('themeModal').classList.remove('active');
                });
            });
        }

        function toggleThemeModal(show) {
            const modal = document.getElementById('themeModal');
            if (!modal) return;
            if (show === undefined) { modal.classList.toggle('active'); } else if (show) {
                modal.classList.add('active');
                renderThemeModal();
            } else { modal.classList.remove('active'); }
        }

        // ─── API ───
        const api = {
            tmdb: {
                async get(endpoint, params = {}) {
                    const query = new URLSearchParams(params).toString();
                    const response = await apiRequest(`/api/movies/${endpoint}${query ? `?${query}` : ''}`);
                    return response.data || response;
                },
                async findById(imdbId) {
                    const movie = await this.get(`find/${encodeURIComponent(imdbId)}`);
                    return { movie_results: movie ? [movie] : [] };
                },
                async details(type, id) { return this.get(`detail/${encodeURIComponent(id)}`); },
                async trending() { return this.get('trending'); },
                async topRated() { return this.get('top-rated'); },
                async nowPlaying() { return this.get('now-playing'); },
                async upcoming() { return this.get('upcoming'); },
                async popular() { return this.get('popular'); },
                async genres() { return this.get('genres'); },
                async sources(id) { return this.get(`sources/${encodeURIComponent(id)}`); },
                async personalized(payload = {}) {
                    return apiRequest('/api/movies/recommendations/personalized', {
                        method: 'POST',
                        body: JSON.stringify(payload)
                    });
                },
                async discover(params = {}) { return this.get('discover', params); },
                async search(query, params = {}) {
                    return this.get(`search/${encodeURIComponent(query)}`, params);
                }
            }
        };

        // ─── VOICE SEARCH ───
        function initVoiceSearch() {
            const voiceBtn = document.getElementById('voiceSearchBtn');
            const searchInput = document.getElementById('globalSearch');
            if (!voiceBtn) return;
            if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
                voiceBtn.style.opacity = '0.4';
                voiceBtn.title = 'Voice search not supported';
                return;
            }
            const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
            recognition = new SpeechRecognition();
            recognition.lang = 'en-US';
            recognition.interimResults = true;
            recognition.continuous = false;
            recognition.maxAlternatives = 1;
            recognition.onstart = function () {
                isListening = true;
                voiceBtn.classList.add('listening');
                voiceBtn.innerHTML = '<i class="fas fa-microphone-slash"></i>';
                toast('🎤 Listening… speak clearly');
            };
            recognition.onerror = function (event) {
                isListening = false;
                voiceBtn.classList.remove('listening');
                voiceBtn.innerHTML = '<i class="fas fa-microphone"></i>';
                if (event.error !== 'aborted' && event.error !== 'no-speech') {
                    toast('🎤 Voice error: ' + event.error, 'error');
                }
            };
            recognition.onend = function () {
                isListening = false;
                voiceBtn.classList.remove('listening');
                voiceBtn.innerHTML = '<i class="fas fa-microphone"></i>';
            };
            recognition.onresult = function (event) {
                let finalTranscript = '';
                for (let i = event.resultIndex; i < event.results.length; i++) {
                    if (event.results[i].isFinal) finalTranscript += event.results[i][0].transcript;
                }
                if (finalTranscript) {
                    searchInput.value = finalTranscript.trim();
                    toast(`🔍 Searching: "${finalTranscript.trim()}"`);
                    searchInput.dispatchEvent(new Event('input'));
                    if (recognition) recognition.stop();
                }
            };
            voiceBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                if (isListening) { if (recognition) recognition.stop(); return; }
                try { recognition.start(); } catch (err) { toast('Voice search already starting...'); }
            });
        }

        // ─── AUTH ───
        function loginUser(email) {
            currentUser = usersDB.find(u => u.email === email);
            if (!currentUser) return false;
            document.getElementById('loginPanel').style.display = 'none';
            document.getElementById('appDashboard').style.display = 'block';
            document.getElementById('avatarDisplay').textContent = currentUser.name ? currentUser.name[0].toUpperCase() : 'U';
            document.getElementById('dropdownUserName').textContent = currentUser.name || 'User';
            document.getElementById('dropdownUserEmail').textContent = currentUser.email || '';
            loadUserData();
            renderAll();
            toast(`Welcome back, ${currentUser.name || 'User'}!`, 'success');
            return true;
        }

        function deduplicateMovies(movies) {
            if (!Array.isArray(movies)) return [];
            const result = [];
            const seenTitles = new Set();
            const seenImdb = new Set();
            const seenIds = new Set();

            for (const m of movies) {
                if (!m) continue;
                const title = (m.title || m.name || '').trim().toLowerCase();
                const imdb = m.imdbId || m.imdb_id;
                const id = m.id ? String(m.id) : null;

                const isDup = (imdb && seenImdb.has(imdb)) ||
                              (id && seenIds.has(id)) ||
                              (title && seenTitles.has(title));

                if (!isDup) {
                    if (title) seenTitles.add(title);
                    if (imdb) seenImdb.add(imdb);
                    if (id) seenIds.add(id);
                    result.push(m);
                }
            }
            return result;
        }

        function loadUserData() {
            if (!currentUser) return;
            const wl = localStorage.getItem(`wl_${currentUser.email}`);
            watchlist = deduplicateMovies(wl ? JSON.parse(wl) : []);
            const rv = localStorage.getItem(`rv_${currentUser.email}`);
            recentlyViewed = deduplicateMovies(rv ? JSON.parse(rv) : []);
            movieReviews = JSON.parse(localStorage.getItem('cineverse_reviews')) || {};
            // Immediately persist cleaned data so localStorage stays free of duplicates
            localStorage.setItem(`wl_${currentUser.email}`, JSON.stringify(watchlist));
            localStorage.setItem(`rv_${currentUser.email}`, JSON.stringify(recentlyViewed));
        }

        function saveUserData() {
            if (!currentUser) return;
            watchlist = deduplicateMovies(watchlist);
            recentlyViewed = deduplicateMovies(recentlyViewed);
            localStorage.setItem(`wl_${currentUser.email}`, JSON.stringify(watchlist));
            localStorage.setItem(`rv_${currentUser.email}`, JSON.stringify(recentlyViewed));
            localStorage.setItem('cineverse_reviews', JSON.stringify(movieReviews));
            localStorage.setItem('cineverse_users', JSON.stringify(usersDB));
        }

        // ─── NAVIGATION ───
        function navigateTo(page, params) {
            document.getElementById('homePage').style.display = 'none';
            document.getElementById('browsePage').classList.remove('active');
            document.getElementById('watchlistPage').classList.remove('active');
            document.getElementById('movieDetailPage').classList.remove('active');
            document.getElementById('profilePage').classList.remove('active');
            document.getElementById('comparePage').classList.remove('active');
            document.querySelectorAll('#navLinksContainer button').forEach(b => {
                b.classList.toggle('active', b.dataset.page === page);
            });
            currentPage = page;
            if (page === 'home') {
                document.getElementById('homePage').style.display = 'block';
                window.scrollTo({ top: 0, behavior: 'smooth' });
            } else if (page === 'browse') {
                document.getElementById('browsePage').classList.add('active');
                loadBrowse();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            } else if (page === 'watchlist') {
                document.getElementById('watchlistPage').classList.add('active');
                renderWatchlistPage();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            } else if (page === 'detail') {
                document.getElementById('movieDetailPage').classList.add('active');
                if (params && params.id) loadMovieDetail(params.id, params.type || 'movie');
                window.scrollTo({ top: 0, behavior: 'smooth' });
            } else if (page === 'profile') {
                document.getElementById('profilePage').classList.add('active');
                renderProfilePage();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            } else if (page === 'compare') {
                document.getElementById('comparePage').classList.add('active');
                renderCompareSelected();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
            closeVideoPlayer();
        }

        // ─── MOVIE CARD BUILDER ───
        function createEnhancedMovieCard(movie, onClick, showRemove = false, onRemove = null) {
            const card = document.createElement('div');
            card.className = 'movie-card';
            const poster = movie.poster_path ? getPoster(movie.poster_path) : (movie.poster || IMG_NA);
            const title = movie.title || movie.name || 'Untitled';
            const year = getYear(movie.release_date || movie.first_air_date) || movie.year || '';
            const rating = movie.vote_average || 0;
            card.innerHTML = `
                <div class="poster-wrap">
                    <img src="${poster}" loading="lazy" alt="${title}" onerror="this.src='${IMG_NA}';this.classList.add('fallback')" />
                    <div class="poster-overlay"></div>
                    ${showRemove ? `<button class="remove-btn" title="Remove"><i class="fas fa-times"></i></button>` : ''}
                    <i class="fas fa-play-circle play-overlay"></i>
                </div>
                <div class="info">
                    <h4>${title}</h4>
                    <div class="sub"><span>${year || '—'}</span><span class="rating"><i class="fas fa-star"></i> ${rating ? rating.toFixed(1) : '—'}</span></div>
                </div>
            `;
            card.addEventListener('click', (e) => {
                if (e.target.closest('.remove-btn')) return;
                if (onClick) onClick(movie);
            });
            if (showRemove && onRemove) {
                const removeBtn = card.querySelector('.remove-btn');
                if (removeBtn) {
                    removeBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        onRemove(movie);
                    });
                }
            }
            return card;
        }

        // ─── RENDER ALL HOME SECTIONS ───
        function renderSkeletonRow(grid, count = 6) {
            if (!grid) return;
            grid.innerHTML = Array.from({ length: count }, () => '<div class="skeleton-card" aria-hidden="true"></div>').join('');
        }

        function renderContinueWatching() {
            const section = document.getElementById('section-continue');
            const grid = document.getElementById('continueWatchingGrid');
            if (!section || !grid) return;
            const inProgress = filterBlockedMovies(recentlyViewed).filter(item => Number(item.progress) > 0 && Number(item.progress) < 95);
            if (inProgress.length === 0) {
                section.style.display = 'none';
                return;
            }
            section.style.display = 'block';
            grid.innerHTML = '';
            for (const item of inProgress.slice(0, 10)) {
                const card = createEnhancedMovieCard(item, () => startPlaybackFromMovie(item));
                const bar = document.createElement('div');
                bar.className = 'continue-progress-bar';
                bar.innerHTML = `<i style="width:${Math.min(100, Math.max(2, Number(item.progress) || 0))}%"></i>`;
                card.querySelector('.poster-wrap')?.appendChild(bar);
                grid.appendChild(card);
            }
        }

        async function loadRecommended() {
            const grid = document.getElementById('recommendedGrid');
            const sub = document.getElementById('recommendedSubtitle');
            if (!grid) return;
            renderSkeletonRow(grid);
            try {
                const watchedIds = recentlyViewed.map(m => m.id || m.imdbId).filter(Boolean);
                const watchlistIds = watchlist.map(m => m.id || m.imdbId).filter(Boolean);
                const seedTitles = [...recentlyViewed, ...watchlist].map(m => m.title).filter(Boolean).slice(0, 5);
                const data = await api.tmdb.personalized({ watchedIds, watchlistIds, seedTitles, limit: 15 });
                if (data?.results?.length > 0) {
                    grid.innerHTML = '';
                    const genreLabel = (data.preferredGenres || []).map(g => g.name).join(', ');
                    if (sub) {
                        sub.textContent = genreLabel ? `Based on your interest in ${genreLabel}` : 'Trending discovery picks';
                    }
                    for (const m of filterBlockedMovies(data.results).slice(0, 15)) {
                        const card = createEnhancedMovieCard(m, () => navigateTo('detail', { id: m.id, type: 'movie' }));
                        if (m.recommendationReason) {
                            const tag = document.createElement('div');
                            tag.className = 'rec-reason-tag';
                            tag.textContent = m.recommendationReason;
                            card.querySelector('.poster-wrap')?.appendChild(tag);
                        }
                        grid.appendChild(card);
                    }
                } else {
                    grid.innerHTML = '<div class="grid-empty">Watch or save movies to unlock tailored recommendations.</div>';
                }
            } catch {
                grid.innerHTML = '<div class="grid-empty">Unable to load personalized recommendations.</div>';
            }
        }

        async function renderAll() {
            await loadHero();
            renderContinueWatching();
            await Promise.all([
                loadRecommended(),
                loadRow('trendingGrid', () => api.tmdb.trending(), 'Trending'),
                loadRow('topRatedGrid', () => api.tmdb.topRated(), 'Top Rated'),
                loadRow('newReleasesGrid', () => api.tmdb.nowPlaying(), 'New Releases'),
                loadRow('upcomingGrid', () => api.tmdb.upcoming(), 'Upcoming'),
                loadRow('popularGrid', () => api.tmdb.popular(), 'Popular'),
            ]);
            renderWatchlistHome();
            renderRecentlyViewed();
        }

        async function loadRow(gridId, fetchFn, label) {
            const grid = document.getElementById(gridId);
            if (!grid) return;
            renderSkeletonRow(grid);
            try {
                const data = await fetchFn();
                if (data && data.results && data.results.length > 0) {
                    grid.innerHTML = '';
                    const filtered = filterBlockedMovies(data.results);
                    const movies = filtered.slice(0, 15);
                    for (const m of movies) {
                        const card = createEnhancedMovieCard(m, () => navigateTo('detail', { id: m.id, type: 'movie' }));
                        grid.appendChild(card);
                    }
                    if (movies.length === 0) grid.innerHTML = `<div class="grid-empty">No ${label} available</div>`;
                } else {
                    grid.innerHTML = `<div class="grid-empty">No ${label} available</div>`;
                }
            } catch (e) {
                grid.innerHTML = `<div class="grid-empty">Failed to load ${label}</div>`;
            }
        }

        // ─── WATCHLIST HOME ───
        function renderWatchlistHome() {
            const grid = document.getElementById('watchlistGridHome');
            if (!grid) return;
            const items = filterBlockedMovies(watchlist);
            if (items.length === 0) {
                grid.innerHTML = `<div class="grid-empty"><i class="fas fa-bookmark" style="font-size:2rem;display:block;margin-bottom:8px;opacity:0.3;"></i> Your watchlist is empty</div>`;
                return;
            }
            grid.innerHTML = '';
            for (const item of items.slice(0, 15)) {
                const card = createEnhancedMovieCard(item,
                    () => { if (item.imdbId) openDetailByImdb(item.imdbId); },
                    true,
                    (movie) => {
                        showConfirmDialog('Remove from Watchlist', `Remove "${movie.title}" from your watchlist?`, () => {
                            const idx = watchlist.findIndex(w => w.imdbId === movie.imdbId);
                            if (idx > -1) {
                                watchlist.splice(idx, 1);
                                saveUserData();
                                renderWatchlistHome();
                                renderWatchlistPage();
                                toast('Removed from Watchlist', 'success');
                            }
                        });
                    }
                );
                grid.appendChild(card);
            }
        }

        // ─── RECENTLY VIEWED ───
        function renderRecentlyViewed() {
            const grid = document.getElementById('recentlyViewedGrid');
            if (!grid) return;
            recentlyViewed = deduplicateMovies(recentlyViewed);
            const items = filterBlockedMovies(recentlyViewed);
            if (items.length === 0) {
                grid.innerHTML = `<div class="grid-empty"><i class="fas fa-clock" style="font-size:2rem;display:block;margin-bottom:8px;opacity:0.3;"></i> No viewing history available</div>`;
                return;
            }
            grid.innerHTML = '';
            for (const item of items.slice(0, 15)) {
                const card = createEnhancedMovieCard(item,
                    () => {
                        if (item.imdbId && String(item.imdbId).startsWith('tt')) {
                            openDetailByImdb(item.imdbId);
                        } else if (item.id || item.imdbId) {
                            navigateTo('detail', { id: item.id || item.imdbId, type: 'movie' });
                        }
                    },
                    true,
                    (movie) => {
                        showConfirmDialog('Remove from History', `Remove "${movie.title}" from your viewing history?`, () => {
                            const idx = recentlyViewed.findIndex(r =>
                                (movie.imdbId && (r.imdbId === movie.imdbId || String(r.id) === String(movie.imdbId))) ||
                                (movie.id && (String(r.id) === String(movie.id) || r.imdbId === movie.id)) ||
                                ((r.title || '').trim().toLowerCase() === (movie.title || '').trim().toLowerCase())
                            );
                            if (idx > -1) {
                                recentlyViewed.splice(idx, 1);
                                saveUserData();
                                renderRecentlyViewed();
                                toast('Movie removed from history', 'success');
                            }
                        });
                    }
                );
                if (item.viewedAt) {
                    const timeEl = document.createElement('div');
                    timeEl.style.cssText = 'position:absolute;bottom:8px;left:8px;font-size:0.55rem;color:var(--text-muted);background:rgba(0,0,0,0.6);padding:2px 8px;border-radius:4px;z-index:3;backdrop-filter:blur(4px);';
                    const diff = Math.floor((Date.now() - new Date(item.viewedAt)) / 60000);
                    let label = 'Just now';
                    if (diff > 60) label = `${Math.floor(diff / 60)}h ago`;
                    else if (diff > 5) label = `${diff}m ago`;
                    timeEl.textContent = `⏱ ${label}`;
                    card.querySelector('.poster-wrap').appendChild(timeEl);
                }
                grid.appendChild(card);
            }
        }

        function addToRecentlyViewed(movie) {
            if (!movie) return;
            const movieTitle = (movie.title || movie.name || '').trim();
            const movieImdb = movie.imdbId || movie.imdb_id;
            const movieId = movie.id;
            if (!movieTitle && !movieImdb && !movieId) return;

            // Find existing index by any matching identifier to prevent duplicates or copies
            const idx = recentlyViewed.findIndex(r => {
                if (movieImdb && (r.imdbId === movieImdb || r.imdb_id === movieImdb || String(r.id) === String(movieImdb))) return true;
                if (movieId && (String(r.id) === String(movieId) || String(r.imdbId) === String(movieId))) return true;
                if (movieTitle && (r.title || r.name || '').trim().toLowerCase() === movieTitle.toLowerCase()) return true;
                return false;
            });

            let merged = {
                id: movieId || (movieImdb && !String(movieImdb).startsWith('tt') ? movieImdb : null),
                imdbId: movieImdb || movieId,
                title: movieTitle,
                poster: movie.poster || (movie.poster_path ? getPoster(movie.poster_path) : IMG_NA),
                year: movie.year || getYear(movie.release_date),
                vote_average: movie.vote_average || 0,
                original_language: movie.original_language || 'en',
                runtime: movie.runtime || 0,
                viewedAt: new Date().toISOString()
            };

            if (idx > -1) {
                const existing = recentlyViewed[idx];
                merged = {
                    ...existing,
                    ...merged,
                    id: merged.id || existing.id,
                    imdbId: (merged.imdbId && String(merged.imdbId).startsWith('tt')) ? merged.imdbId : (existing.imdbId || merged.imdbId),
                    poster: merged.poster !== IMG_NA ? merged.poster : existing.poster,
                    viewedAt: new Date().toISOString()
                };
                recentlyViewed.splice(idx, 1);
            }

            recentlyViewed.unshift(merged);
            recentlyViewed = deduplicateMovies(recentlyViewed).slice(0, 20);
            saveUserData();
            renderRecentlyViewed();
        }

        function clearAllHistory() {
            if (recentlyViewed.length === 0) { toast('No history to clear', 'warning'); return; }
            showConfirmDialog('Clear All History', 'This will remove all movies from your viewing history.', () => {
                recentlyViewed = [];
                saveUserData();
                renderRecentlyViewed();
                toast('History Cleared', 'success');
            });
        }

        // ─── HERO ───
        async function loadHero() {
            const hero = document.getElementById('heroDynamic');
            try {
                const data = await api.tmdb.trending();
                if (data && data.results && data.results.length > 0) {
                    const filtered = filterBlockedMovies(data.results);
                    if (filtered.length === 0) {
                        hero.innerHTML = `<div class="content"><h1>Welcome to CINEVORA</h1><p>Explore every frame.</p></div>`;
                        return;
                    }
                    const m = filtered[0];
                    const backdrop = m.backdrop_path ? getBackdrop(m.backdrop_path) : '';
                    if (backdrop) {
                        hero.style.backgroundImage = `linear-gradient(105deg, var(--hero-overlay) 0%, rgba(0,0,0,0.25) 70%, transparent 100%), url('${backdrop}')`;
                        hero.style.backgroundSize = 'cover';
                        hero.style.backgroundPosition = 'center 30%';
                    }
                    document.getElementById('heroRating').textContent = (m.vote_average || 0).toFixed(1);
                    document.getElementById('heroYear').textContent = getYear(m.release_date) || '—';
                    document.getElementById('heroTitle').textContent = m.title || 'Untitled';
                    document.getElementById('heroTagline').textContent = m.tagline || '';
                    document.getElementById('heroOverview').textContent = m.overview || 'No description available.';
                    const watchBtn = document.getElementById('heroWatchBtn');
                    const detailsBtn = document.getElementById('heroDetailsBtn');
                    const movieData = {
                        id: m.id,
                        imdbId: m.id,
                        title: m.title,
                        poster: m.poster_path ? getPoster(m.poster_path) : IMG_NA,
                        year: getYear(m.release_date),
                        vote_average: m.vote_average,
                        original_language: m.original_language,
                        runtime: m.runtime
                    };
                    watchBtn.onclick = function (e) {
                        e.stopPropagation();
                        navigateTo('detail', { id: m.id, type: 'movie' });
                        setTimeout(() => { startPlaybackFromMovie(movieData); }, 400);
                    };
                    detailsBtn.onclick = function () { navigateTo('detail', { id: m.id, type: 'movie' }); };
                }
            } catch (e) { console.error('Hero load error', e); }
        }

        // ─── LOAD MOVIE DETAIL ───
        async function loadMovieDetail(id, type = 'movie') {
            const container = document.getElementById('detailContent');
            container.innerHTML = `<div style="text-align:center;padding:60px 0;"><i class="fas fa-spinner fa-spin"></i> Loading…</div>`;
            try {
                const data = await api.tmdb.details(type, id);
                if (!data) { container.innerHTML = '<p style="text-align:center;padding:40px;">Failed to load details.</p>'; return; }
                if (isBlockedMovie(data.title || data.name)) {
                    container.innerHTML = '<p style="text-align:center;padding:40px;color:var(--text-muted);">This content has been filtered.</p>';
                    return;
                }
                addToRecentlyViewed({
                    id: id,
                    imdbId: data.imdb_id || id,
                    title: data.title || data.name,
                    year: getYear(data.release_date),
                    poster: data.poster_path ? getPoster(data.poster_path) : IMG_NA,
                    vote_average: data.vote_average,
                    original_language: data.original_language,
                    runtime: data.runtime
                });
                const poster = data.poster_path ? getPoster(data.poster_path) : IMG_NA;
                const title = data.title || data.name || 'Untitled';
                const year = getYear(data.release_date || data.first_air_date);
                const runtime = formatRuntime(data.runtime);
                const genres = (data.genres || []).map(g => g.name);
                const overview = data.overview || 'No description available.';
                const tagline = data.tagline || '';
                const voteAvg = data.vote_average || 0;
                const imdbId = data.imdb_id;
                const langMap = {
                    'en': 'English', 'hi': 'Hindi', 'ta': 'Tamil', 'te': 'Telugu', 'ml': 'Malayalam',
                    'kn': 'Kannada', 'fr': 'French', 'es': 'Spanish', 'de': 'German', 'it': 'Italian', 'ja': 'Japanese',
                    'ko': 'Korean', 'zh': 'Chinese', 'ru': 'Russian'
                };
                const langCode = data.original_language || '';
                const language = langMap[langCode] || langCode.toUpperCase();
                const cast = (data.credits?.cast || []).slice(0, 8).map(c => c.name);
                const director = (data.credits?.crew || []).find(c => c.job === 'Director')?.name || '';
                let similar = [];
                if (data.recommendations && data.recommendations.results) {
                    similar = filterBlockedMovies(data.recommendations.results).slice(0, 6);
                }
                const inWatchlist = imdbId ? watchlist.some(w => w.imdbId === imdbId) : false;
                const reviewsKey = imdbId || `tmdb_${id}`;
                const [receptionResult, reviewsResult] = await Promise.all([
                    apiRequest(`/api/movies/reception/${encodeURIComponent(id)}`).catch(error => ({ success: false, message: error.message })),
                    apiRequest(`/api/reviews/${encodeURIComponent(id)}`).catch(error => ({ success: false, message: error.message })),
                ]);
                if (reviewsResult.success && Array.isArray(reviewsResult.data)) {
                    const storedReviews = movieReviews[reviewsKey] || [];
                    const serverReviews = reviewsResult.data;
                    const existing = new Set(serverReviews.map(review => `${review.email || ''}:${(review.text || '').trim()}`));
                    movieReviews[reviewsKey] = [
                        ...serverReviews,
                        ...storedReviews.filter(review => !existing.has(`${review.email || ''}:${(review.text || '').trim()}`)),
                    ];
                    localStorage.setItem('cineverse_reviews', JSON.stringify(movieReviews));
                }
                let html = `
                    <div class="detail-container">
                        <div class="poster-col"><img src="${poster}" alt="${title}" onerror="this.src='${IMG_NA}'" /></div>
                        <div class="info-col">
                            <div class="title-row"><h2>${title}</h2><span class="year">(${year || ''})</span></div>
                            <div class="meta-row">
                                <div class="rating-block"><span class="score">${voteAvg ? voteAvg.toFixed(1) : '—'}</span><span class="star">★</span><span class="label">Cinevora</span></div>
                                ${runtime ? `<span class="pill"><i class="far fa-clock"></i> ${runtime}</span>` : ''}
                                ${language ? `<span class="pill lang"><i class="fas fa-globe"></i> ${language}</span>` : ''}
                            </div>
                            <div class="genres">${genres.map(g => `<span class="genre-pill">${g}</span>`).join('')}</div>
                            ${tagline ? `<div class="tagline-text">${tagline}</div>` : ''}
                            <div class="storyline">${overview}</div>
                            <div class="crew-row">
                                ${director ? `<div><strong>Director:</strong> ${director}</div>` : ''}
                                ${cast.length ? `<div><strong>Cast:</strong> <span class="cast-list">${cast.map(c => `<span class="cast-item">${c}</span>`).join('')}</span></div>` : ''}
                            </div>
                            <div class="action-row">
                                <button class="btn-watchlist ${inWatchlist ? 'in-list' : ''}" data-imdb="${imdbId || ''}" data-title="${title}" data-year="${year}" data-poster="${poster}">
                                    <i class="fas ${inWatchlist ? 'fa-check' : 'fa-plus'}"></i> ${inWatchlist ? 'In Watchlist' : 'Watchlist'}
                                </button>
                                ${imdbId ? `<button class="btn-imdb" data-imdb="${imdbId}"><i class="fab fa-imdb"></i> IMDb</button>` : ''}
                                <button class="btn-play" data-id="${id}" data-imdb="${imdbId || id}" data-title="${title}" data-poster="${poster}" data-year="${year}" data-rating="${voteAvg}" data-lang="${language}" data-runtime="${data.runtime}">
                                    <i class="fas fa-play play-text"></i><span class="spinner"></span> Play
                                </button>
                            </div>
                        </div>
                    </div>
                `;
                const reviews = movieReviews[reviewsKey] || [];
                html += `
                    ${renderAudienceReception(receptionResult.data, receptionResult.message)}
                    <div class="reviews-section" data-reviews-key="${reviewsKey}">
                        <h3><i class="fas fa-comment-dots"></i> Reviews</h3>
                        <div class="review-form">
                            <div class="star-selector" data-selected="0">
                                ${[1, 2, 3, 4, 5].map(n => `<span class="star" data-val="${n}">★</span>`).join('')}
                            </div>
                            <textarea placeholder="Share your thoughts about this movie..." id="detailReviewTextarea" maxlength="2000"></textarea>
                            <div class="review-actions"><button id="detailSubmitReviewBtn">Submit Review</button></div>
                        </div>
                        <div class="review-list" id="detailReviewList"></div>
                    </div>
                `;
                if (similar.length) {
                    html += `
                        <div class="similar-section">
                            <h4><i class="fas fa-film"></i> Similar Movies</h4>
                            <div class="similar-grid">
                                ${similar.map(s => `
                                    <div class="sim-card" data-id="${s.id}">
                                        <img src="${s.poster_path ? getPoster(s.poster_path) : IMG_NA}" alt="${s.title}" onerror="this.src='${IMG_NA}'" />
                                        <div class="sim-info">
                                            <div class="sim-title">${s.title || 'Untitled'}</div>
                                            <div class="sim-year">${getYear(s.release_date)}</div>
                                            <div class="sim-rating"><i class="fas fa-star"></i> ${(s.vote_average || 0).toFixed(1)}</div>
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    `;
                }
                container.innerHTML = html;
                renderReviews(reviewsKey, id);

                // Events
                container.querySelector('.btn-watchlist')?.addEventListener('click', function () {
                    const imdb = this.dataset.imdb || String(id);
                    const title = this.dataset.title;
                    const year = this.dataset.year;
                    const poster = this.dataset.poster;
                    if (!imdb) { toast('No movie ID', 'error'); return; }
                    const idx = watchlist.findIndex(w => w.imdbId === imdb || String(w.id) === String(id));
                    if (idx > -1) {
                        watchlist.splice(idx, 1);
                        this.classList.remove('in-list');
                        this.innerHTML = '<i class="fas fa-plus"></i> Watchlist';
                        toast('Removed from Watchlist', 'success');
                        if (localStorage.getItem('cinevora_token')) {
                            apiRequest('/api/watchlist', { method: 'DELETE', body: JSON.stringify({ movieId: String(id) }) }).catch(() => {});
                        }
                    } else {
                        watchlist.push({
                            id: id, imdbId: imdb, title, year, poster, vote_average: voteAvg, original_language: langCode || 'en',
                            runtime: data.runtime || 0
                        });
                        this.classList.add('in-list');
                        this.innerHTML = '<i class="fas fa-check"></i> In Watchlist';
                        toast('Added to Watchlist', 'success');
                        if (localStorage.getItem('cinevora_token')) {
                            apiRequest('/api/watchlist', { method: 'POST', body: JSON.stringify({ movieId: String(id), title, year, poster }) }).catch(() => {});
                        }
                    }
                    saveUserData();
                    renderWatchlistHome();
                    renderWatchlistPage();
                });
                container.querySelector('.btn-imdb')?.addEventListener('click', function () {
                    const imdb = this.dataset.imdb;
                    if (imdb) window.open(`https://www.imdb.com/title/${imdb}/`, '_blank');
                });
                container.querySelector('.btn-play')?.addEventListener('click', function () {
                    const movieId = this.dataset.imdb || this.dataset.id;
                    if (!movieId) { toast('No movie ID available', 'error'); return; }
                    const movieData = {
                        id: this.dataset.id,
                        imdbId: movieId,
                        title: this.dataset.title,
                        poster: this.dataset.poster || IMG_NA,
                        year: this.dataset.year || '',
                        vote_average: parseFloat(this.dataset.rating) || 0,
                        original_language: this.dataset.lang || 'en',
                        runtime: parseInt(this.dataset.runtime) || 0
                    };
                    startPlaybackFromMovie(movieData);
                });
                container.querySelectorAll('.sim-card').forEach(card => {
                    card.addEventListener('click', function () {
                        const sid = this.dataset.id;
                        if (sid) navigateTo('detail', { id: sid, type: 'movie' });
                    });
                });

                // Reviews
                const starContainer = container.querySelector('.star-selector');
                if (starContainer) {
                    const stars = starContainer.querySelectorAll('.star');
                    let selectedStars = 0;
                    stars.forEach(star => {
                        star.addEventListener('click', function () {
                            const val = parseInt(this.dataset.val);
                            selectedStars = val;
                            stars.forEach(s => s.classList.toggle('active', parseInt(s.dataset.val) <= val));
                        });
                    });
                    container.querySelector('#detailSubmitReviewBtn')?.addEventListener('click', function () {
                        const textarea = document.getElementById('detailReviewTextarea');
                        const text = textarea.value.trim();
                        if (!text) { toast('Please write a review', 'warning'); return; }
                        if (selectedStars === 0) { toast('Please rate the movie (1–5 stars)', 'warning'); return; }
                        const submitButton = this;
                        submitButton.disabled = true;
                        apiRequest('/api/reviews', {
                            method: 'POST',
                            body: JSON.stringify({ movieId: String(id), stars: selectedStars, text }),
                        }).then(response => {
                            if (!movieReviews[reviewsKey]) movieReviews[reviewsKey] = [];
                            movieReviews[reviewsKey].unshift(response.data);
                            localStorage.setItem('cineverse_reviews', JSON.stringify(movieReviews));
                            renderReviews(reviewsKey, id);
                            textarea.value = '';
                            selectedStars = 0;
                            stars.forEach(s => s.classList.remove('active'));
                            toast('Review submitted and analyzed!', 'success');
                            refreshAudienceReception(id);
                        }).catch(error => {
                            toast(error.message || 'Unable to submit review', 'error');
                        }).finally(() => {
                            submitButton.disabled = false;
                        });
                    });
                }
                bindReviewDelete(container, reviewsKey, id);
            } catch (e) {
                console.error(e);
                container.innerHTML = '<p style="text-align:center;padding:40px;">Error loading details.</p>';
            }
        }

        function renderAudienceReception(reception, errorMessage = '') {
            if (!reception) {
                return `<section class="audience-reception" id="audienceReception"><div class="audience-heading"><h3><i class="fas fa-chart-line"></i> Audience Reception Prediction</h3></div><p class="audience-unavailable">${escapeHtml(errorMessage || 'Reception data is currently unavailable.')}</p></section>`;
            }
            const source = reception.sources || {};
            const sentiment = reception.sentiment || { percentages: {}, total: 0 };
            const rating = (item, suffix = '/10') => item?.available && item.rating != null
                ? `${Number(item.rating).toFixed(1)}${suffix}`
                : 'Not available';
            const imdbVotes = source.imdb?.votes ? ` · ${escapeHtml(source.imdb.votes)} votes` : '';
            const reviewRating = source.reviews?.averageStars == null ? '—' : `${source.reviews.averageStars}/5`;
            const socialSource = source.social?.source || 'Social';
            const percentage = sentiment.percentages || {};
            const statusMessages = [
                source.imdb?.available ? '' : source.imdb?.message,
                source.social?.available ? '' : source.social?.message,
            ].filter(Boolean).map(escapeHtml);
            return `
                <section class="audience-reception" id="audienceReception">
                    <div class="audience-heading">
                        <div><span class="audience-eyebrow">DATA-DRIVEN FORECAST</span><h3><i class="fas fa-chart-line"></i> Audience Reception Prediction</h3></div>
                        <div class="audience-score"><strong>${reception.score == null ? '—' : `${Number(reception.score)}<small>/100</small>`}</strong><span>${escapeHtml(reception.prediction || 'Not enough data')}</span></div>
                    </div>
                    <div class="audience-confidence">Confidence ${Number(reception.confidence) || 0}% · estimates combine ratings, review sentiment, and available social reactions</div>
                    <div class="audience-sources">
                        <div><span>TMDB</span><strong>${rating(source.tmdb)} <small>(${Number(source.tmdb?.votes) || 0} votes)</small></strong></div>
                        <div><span>IMDb</span><strong>${rating(source.imdb)}<small>${imdbVotes}</small></strong></div>
                        <div><span>CINEVORA REVIEWS</span><strong>${reviewRating}<small> · ${Number(source.reviews?.count) || 0} reviews</small></strong></div>
                        <div><span>${escapeHtml(socialSource.toUpperCase())}</span><strong>${Number(source.social?.total) || 0}<small> posts · ${Number(source.social?.engagement) || 0} reactions</small></strong></div>
                    </div>
                    <div class="audience-sentiment-heading"><strong>Review & social sentiment</strong><span>${Number(sentiment.total) || 0} weighted signals</span></div>
                    <div class="sentiment-bars">
                        ${['positive', 'neutral', 'negative'].map(kind => `
                            <div class="sentiment-row ${kind}">
                                <span>${kind}</span><div class="sentiment-track"><i style="width:${Math.max(0, Math.min(100, Number(percentage[kind]) || 0))}%"></i></div>
                                <strong>${Number(percentage[kind]) || 0}%</strong>
                            </div>
                        `).join('')}
                    </div>
                    ${statusMessages.length ? `<p class="audience-data-note">${statusMessages.join(' · ')}</p>` : ''}
                    ${reception.explanation?.components?.length ? `
                        <div class="reception-explanation">
                            <strong>Score Calculation:</strong> ${escapeHtml(reception.explanation.formula)}
                            <div style="margin-top:4px;">${reception.explanation.components.map(c => `${escapeHtml(c.source)}: ${c.score}/100 (${c.normalizedWeight}% weight)`).join(' · ')}</div>
                        </div>
                    ` : ''}
                    ${reception.reviewSummary ? `
                        <div class="review-summary-box">
                            <strong>Review Summary:</strong> ${escapeHtml(reception.reviewSummary.summary || '')}
                        </div>
                    ` : ''}
                    <p class="audience-disclaimer">Prediction is an estimate based on available ratings and public reactions, not a guarantee of quality.</p>
                </section>`;
        }

        async function refreshAudienceReception(movieId) {
            const panel = document.getElementById('audienceReception');
            if (!panel) return;
            try {
                const result = await apiRequest(`/api/movies/reception/${encodeURIComponent(movieId)}`);
                panel.outerHTML = renderAudienceReception(result.data);
            } catch (error) {
                const note = panel.querySelector('.audience-data-note');
                if (note) note.textContent = error.message || 'Could not refresh reception prediction.';
            }
        }

        function renderReviews(key, movieId) {
            const listContainer = document.getElementById('detailReviewList');
            if (!listContainer) return;
            const reviews = movieReviews[key] || [];
            if (reviews.length === 0) {
                listContainer.innerHTML =
                    `<div class="review-empty"><i class="fas fa-comment-slash"></i> No reviews yet. Be the first to review!</div>`;
                return;
            }
            listContainer.innerHTML = reviews.map((r, idx) => `
                <div class="review-item" data-review-index="${idx}">
                    <div class="review-header">
                        <span class="reviewer">${escapeHtml(r.name || 'Anonymous')}</span>
                        <span class="review-stars">${'★'.repeat(r.stars)}${'☆'.repeat(5 - r.stars)}</span>
                        <span class="review-sentiment ${escapeHtml(r.sentiment || 'neutral')}">${escapeHtml(r.sentiment || 'neutral')}</span>
                        <span class="review-date">${escapeHtml(r.date || (r.createdAt ? new Date(r.createdAt).toLocaleDateString() : 'just now'))}</span>
                    </div>
                    <div class="review-body">${escapeHtml(r.text || '')}</div>
                    <button class="delete-review-btn" data-review-index="${idx}" title="Delete review"><i class="fas fa-trash"></i></button>
                </div>
            `).join('');
        }

        function bindReviewDelete(container, key, movieId) {
            const listContainer = container.querySelector('#detailReviewList');
            if (!listContainer || listContainer.dataset.deleteBound) return;
            listContainer.dataset.deleteBound = 'true';
            listContainer.addEventListener('click', event => {
                const button = event.target.closest('.delete-review-btn');
                if (!button) return;
                event.stopPropagation();
                const index = Number(button.dataset.reviewIndex);
                const reviews = movieReviews[key] || [];
                const review = reviews[index];
                if (!review) return;
                if (!review._id && currentUser && review.name !== currentUser.name && review.email !== currentUser.email) {
                    toast('You can only delete your own reviews', 'warning');
                    return;
                }
                showConfirmDialog('Delete Review', 'Are you sure you want to delete this review?', async () => {
                    try {
                        if (review._id) {
                            await apiRequest('/api/reviews', {
                                method: 'DELETE',
                                body: JSON.stringify({ movieId: String(movieId), reviewId: review._id }),
                            });
                        } else {
                            reviews.splice(index, 1);
                            localStorage.setItem('cineverse_reviews', JSON.stringify(movieReviews));
                        }
                        reviews.splice(index, review._id ? 1 : 0);
                        if (!reviews.length) delete movieReviews[key];
                        localStorage.setItem('cineverse_reviews', JSON.stringify(movieReviews));
                        renderReviews(key, movieId);
                        toast('Review deleted', 'success');
                        refreshAudienceReception(movieId);
                    } catch (error) {
                        toast(error.message || 'Unable to delete review', 'error');
                    }
                });
            });
        }

        // ─── AUTHORIZED PLAYBACK & HTML5 VIDEO PLAYER ───
        function formatVideoTime(sec) {
            const total = Math.max(0, Math.floor(Number(sec) || 0));
            const mins = Math.floor(total / 60);
            const secs = total % 60;
            return `${mins}:${String(secs).padStart(2, '0')}`;
        }

        function buildSubtitleTrackUrl(title) {
            if (activeSubtitleUrl) {
                URL.revokeObjectURL(activeSubtitleUrl);
                activeSubtitleUrl = null;
            }
            const safeTitle = String(title || 'CINEVORA Stream').replace(/[<>&]/g, '');
            const vtt = [
                'WEBVTT',
                '',
                '00:00:01.000 --> 00:00:06.000',
                `Now Playing: ${safeTitle} (Authorized Open Stream)`,
                '',
                '00:00:07.000 --> 00:00:14.000',
                'Subtitles enabled — use player controls for play/pause, volume, and seek.',
                '',
            ].join('\n');
            activeSubtitleUrl = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
            return activeSubtitleUrl;
        }

        async function startPlaybackFromMovie(movie) {
            const tmdbId = movie?.id || (movie?.imdbId && !String(movie.imdbId).startsWith('tt') ? movie.imdbId : null);
            if (!movie || (!tmdbId && !movie.imdbId)) { toast('No playable source found', 'error'); return; }
            addToRecentlyViewed(movie);
            playbackStartedAt = Date.now();
            currentProgressPct = Number(movie.progress) || 0;

            if (localStorage.getItem('cinevora_token')) {
                apiRequest('/api/history/watch/start', {
                    method: 'POST',
                    body: JSON.stringify({
                        movieId: String(tmdbId || movie.imdbId),
                        title: movie.title,
                        year: movie.year,
                        poster: movie.poster
                    })
                }).catch(() => { });
            }

            if (!playerModal) initPlayerElements();
            playerModal.classList.add('active');
            document.body.style.overflow = 'hidden';
            playerError.classList.remove('active');
            playerLoading.classList.remove('hidden');
            playerTitleEl.textContent = movie.title || 'Now Playing';
            setStatus('loading', 'Checking sources…');

            try {
                let sources = [];
                if (tmdbId && /^\d{1,12}$/.test(String(tmdbId))) {
                    const res = await api.tmdb.sources(tmdbId);
                    sources = res?.sources || [];
                }
                if (!sources.length) {
                    sources = [
                        {
                            id: 'open-sintel',
                            name: 'Authorized Open Stream (Blender CC-BY)',
                            type: 'html5',
                            url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
                            available: true,
                        },
                    ];
                }
                activePlaybackSources = sources;
                populateSourceSelect(sources);
                openVideoPlayer(sources[0], movie);
            } catch (err) {
                playerLoading.classList.add('hidden');
                setStatus('offline', 'Unavailable');
                showPlayerError('Could not verify authorized playback sources.');
            }
        }

        function populateSourceSelect(sources) {
            if (!playerServerSelect) return;
            playerServerSelect.innerHTML = sources
                .map((s, idx) => `<option value="${idx}">${escapeHtml(s.name)}</option>`)
                .join('');
            playerServerSelect.value = '0';
        }

        function initPlayerElements() {
            playerModal = document.getElementById('videoPlayerModal');
            playerIframe = document.getElementById('playerIframe');
            playerHtmlVideo = document.getElementById('playerHtmlVideo');
            playerHtmlControls = document.getElementById('playerHtmlControls');
            playerPlayPauseBtn = document.getElementById('playerPlayPauseBtn');
            playerTimeDisplay = document.getElementById('playerTimeDisplay');
            playerProgressBar = document.getElementById('playerProgressBar');
            playerMuteBtn = document.getElementById('playerMuteBtn');
            playerVolumeSlider = document.getElementById('playerVolumeSlider');
            playerSubtitleBtn = document.getElementById('playerSubtitleBtn');
            playerSourceBadge = document.getElementById('playerSourceBadge');
            playerLoading = document.getElementById('playerLoading');
            playerError = document.getElementById('playerError');
            playerCloseBtn = document.getElementById('playerModalClose');
            playerTitleEl = document.getElementById('playerModalTitle');
            playerServerSelect = document.getElementById('playerServerSelect');
            playerFullscreenBtn = document.getElementById('playerFullscreenBtn');
            playerStatusDot = document.getElementById('statusDot');
            playerStatusText = document.getElementById('statusText');
        }

        function openVideoPlayer(sourceObj, movieData) {
            if (!playerModal) initPlayerElements();
            if (!playerModal || !sourceObj) return;
            currentMovieData = movieData;
            currentServerIndex = parseInt(playerServerSelect?.value || '0', 10) || 0;
            playerError.classList.remove('active');
            playerLoading.classList.remove('hidden');
            playerTitleEl.textContent = movieData?.title || 'Now Playing';
            clearTimeout(window._iframeTimeout);

            if (playerSourceBadge) {
                playerSourceBadge.textContent = sourceObj.isOfficialTrailer ? 'Official Trailer (YouTube)' : 'Authorized Open Stream (HTML5)';
            }

            if (sourceObj.type === 'html5' && playerHtmlVideo) {
                playerIframe.src = 'about:blank';
                playerIframe.style.display = 'none';
                playerHtmlVideo.style.display = 'block';
                if (playerHtmlControls) playerHtmlControls.style.display = 'flex';

                playerHtmlVideo.innerHTML = '';
                const track = document.createElement('track');
                track.kind = 'subtitles';
                track.label = 'English';
                track.srclang = 'en';
                track.default = true;
                track.src = buildSubtitleTrackUrl(movieData?.title);
                playerHtmlVideo.appendChild(track);
                playerHtmlVideo.src = sourceObj.url;
                playerHtmlVideo.volume = Number(playerVolumeSlider?.value ?? 1);

                playerHtmlVideo.onloadedmetadata = () => {
                    playerLoading.classList.add('hidden');
                    setStatus('online', 'Ready');
                    if (playerHtmlVideo.textTracks?.[0]) {
                        playerHtmlVideo.textTracks[0].mode = 'showing';
                        playerSubtitleBtn?.classList.add('active');
                    }
                    // Resume from saved progress if between 2% and 95%
                    const savedPct = Number(movieData?.progress) || 0;
                    if (savedPct > 2 && savedPct < 95 && Number.isFinite(playerHtmlVideo.duration)) {
                        playerHtmlVideo.currentTime = (savedPct / 100) * playerHtmlVideo.duration;
                        toast(`Resumed at ${Math.round(savedPct)}%`, 'info');
                    }
                    playerHtmlVideo.play().catch(() => {});
                };
                playerHtmlVideo.onplay = () => {
                    if (playerPlayPauseBtn) playerPlayPauseBtn.innerHTML = '<i class="fas fa-pause"></i>';
                };
                playerHtmlVideo.onpause = () => {
                    if (playerPlayPauseBtn) playerPlayPauseBtn.innerHTML = '<i class="fas fa-play"></i>';
                };
                playerHtmlVideo.ontimeupdate = () => {
                    const cur = playerHtmlVideo.currentTime || 0;
                    const dur = playerHtmlVideo.duration || 0;
                    if (playerTimeDisplay) playerTimeDisplay.textContent = `${formatVideoTime(cur)} / ${formatVideoTime(dur)}`;
                    if (dur > 0) {
                        currentProgressPct = Math.min(100, Math.round((cur / dur) * 100));
                        if (playerProgressBar) playerProgressBar.value = String(currentProgressPct);
                        syncPlaybackProgress(currentProgressPct);
                    }
                };
                playerHtmlVideo.onerror = () => {
                    playerLoading.classList.add('hidden');
                    showPlayerError('Stream could not load. Please switch sources.');
                };
            } else {
                if (playerHtmlVideo) {
                    playerHtmlVideo.pause();
                    playerHtmlVideo.removeAttribute('src');
                    playerHtmlVideo.style.display = 'none';
                }
                if (playerHtmlControls) playerHtmlControls.style.display = 'none';
                playerIframe.style.display = 'block';
                playerIframe.src = sourceObj.url;
                setStatus('loading', 'Loading trailer…');
                playerIframe.onload = function () {
                    playerLoading.classList.add('hidden');
                    setStatus('online', 'Online');
                };
                playerIframe.onerror = function () {
                    playerLoading.classList.add('hidden');
                    showPlayerError('Trailer embed failed to load. Try the HTML5 stream source.');
                };
                window._iframeTimeout = setTimeout(() => {
                    if (!playerError.classList.contains('active') && !playerLoading.classList.contains('hidden')) {
                        playerLoading.classList.add('hidden');
                        setStatus('online', 'Ready');
                    }
                }, 4000);
            }

            setupPlayerControls();
        }

        function syncPlaybackProgress(progressPct, force = false) {
            if (!currentMovieData) return;
            const now = Date.now();
            if (!force && now - lastProgressSyncAt < 5000) return;
            lastProgressSyncAt = now;

            const idx = recentlyViewed.findIndex(r =>
                (currentMovieData.id && String(r.id) === String(currentMovieData.id)) ||
                (currentMovieData.imdbId && r.imdbId === currentMovieData.imdbId)
            );
            if (idx > -1) {
                recentlyViewed[idx].progress = progressPct;
                saveUserData();
            }

            if (playbackStartedAt && localStorage.getItem('cinevora_token')) {
                const watchDuration = Math.floor((now - playbackStartedAt) / 1000);
                apiRequest('/api/history/watch/update', {
                    method: 'PATCH',
                    body: JSON.stringify({
                        movieId: String(currentMovieData.id || currentMovieData.imdbId),
                        watchDuration,
                        progress: progressPct,
                        completed: progressPct >= 90
                    })
                }).catch(() => { });
            }
        }

        function setStatus(type, text) {
            if (playerStatusDot) playerStatusDot.className = 'dot ' + type;
            if (playerStatusText) playerStatusText.textContent = text;
        }

        function showPlayerError(message) {
            const sub = document.getElementById('playerErrorSub');
            if (sub && message) sub.textContent = message;
            playerError.classList.add('active');
            setStatus('offline', 'Offline');
        }

        function setupPlayerControls() {
            if (playerServerSelect) {
                playerServerSelect.onchange = function () {
                    const idx = parseInt(this.value, 10);
                    currentServerIndex = idx;
                    const chosen = activePlaybackSources[idx];
                    if (chosen && currentMovieData) {
                        openVideoPlayer(chosen, currentMovieData);
                        toast(`Switched to ${chosen.name}`, 'success');
                    }
                };
            }

            if (playerPlayPauseBtn && playerHtmlVideo) {
                playerPlayPauseBtn.onclick = () => {
                    if (playerHtmlVideo.paused) playerHtmlVideo.play().catch(() => {});
                    else playerHtmlVideo.pause();
                };
            }

            if (playerProgressBar && playerHtmlVideo) {
                playerProgressBar.oninput = () => {
                    if (Number.isFinite(playerHtmlVideo.duration) && playerHtmlVideo.duration > 0) {
                        playerHtmlVideo.currentTime = (Number(playerProgressBar.value) / 100) * playerHtmlVideo.duration;
                    }
                };
            }

            if (playerVolumeSlider && playerHtmlVideo) {
                playerVolumeSlider.oninput = () => {
                    playerHtmlVideo.volume = Number(playerVolumeSlider.value);
                    playerHtmlVideo.muted = playerHtmlVideo.volume === 0;
                    if (playerMuteBtn) {
                        playerMuteBtn.innerHTML = playerHtmlVideo.muted ? '<i class="fas fa-volume-mute"></i>' : '<i class="fas fa-volume-up"></i>';
                    }
                };
            }

            if (playerMuteBtn && playerHtmlVideo) {
                playerMuteBtn.onclick = () => {
                    playerHtmlVideo.muted = !playerHtmlVideo.muted;
                    playerMuteBtn.innerHTML = playerHtmlVideo.muted ? '<i class="fas fa-volume-mute"></i>' : '<i class="fas fa-volume-up"></i>';
                };
            }

            if (playerSubtitleBtn && playerHtmlVideo) {
                playerSubtitleBtn.onclick = () => {
                    const track = playerHtmlVideo.textTracks?.[0];
                    if (!track) return;
                    const enabled = track.mode !== 'showing';
                    track.mode = enabled ? 'showing' : 'hidden';
                    playerSubtitleBtn.classList.toggle('active', enabled);
                    toast(enabled ? 'Subtitles enabled' : 'Subtitles hidden', 'info');
                };
            }

            if (playerFullscreenBtn) {
                playerFullscreenBtn.onclick = function () {
                    const container = document.querySelector('.video-player-modal .player-container');
                    if (!container) return;
                    if (document.fullscreenElement) document.exitFullscreen();
                    else container.requestFullscreen().catch(() => { });
                };
            }

            if (playerCloseBtn) playerCloseBtn.onclick = closeVideoPlayer;

            if (playerModal && !playerModal.dataset.backdropBound) {
                playerModal.dataset.backdropBound = 'true';
                playerModal.addEventListener('click', function (e) {
                    if (e.target === this) closeVideoPlayer();
                });
            }
        }

        function closeVideoPlayer() {
            syncPlaybackProgress(currentProgressPct, true);
            playbackStartedAt = null;
            currentMovieData = null;
            currentProgressPct = 0;
            if (playerHtmlVideo) {
                playerHtmlVideo.pause();
                playerHtmlVideo.removeAttribute('src');
                playerHtmlVideo.innerHTML = '';
                playerHtmlVideo.style.display = 'none';
            }
            if (playerHtmlControls) playerHtmlControls.style.display = 'none';
            if (playerModal) {
                playerModal.classList.remove('active');
                document.body.style.overflow = '';
            }
            if (playerIframe) playerIframe.src = 'about:blank';
            if (playerError) playerError.classList.remove('active');
            if (playerLoading) playerLoading.classList.add('hidden');
            clearTimeout(window._iframeTimeout);
            renderContinueWatching();
        }

        // ─── BROWSE ───
        async function loadBrowse() {
            const grid = document.getElementById('browseGrid');
            const searchInput = document.getElementById('globalSearch');
            const query = searchInput.value.trim();
            grid.innerHTML = `<div class="grid-loading"><i class="fas fa-spinner fa-spin"></i> Loading movies…</div>`;
            try {
                let data;
                const params = { sort_by: sortBy, 'vote_count.gte': 100, page: 1 };
                if (selectedLanguage !== 'all') params.with_original_language = selectedLanguage;
                if (selectedYear !== 'all') params.year = selectedYear;
                if (selectedMinRating !== '0') params.min_rating = selectedMinRating;
                if (query) {
                    recordSearch(query);
                    const searchParams = { query };
                    if (selectedLanguage !== 'all') searchParams.with_original_language = selectedLanguage;
                    if (selectedYear !== 'all') searchParams.year = selectedYear;
                    data = await api.tmdb.search(query, searchParams);
                } else {
                    if (selectedGenre !== 'all') params.with_genres = selectedGenre;
                    data = await api.tmdb.discover(params);
                }
                if (data && data.results && data.results.length > 0) {
                    const filtered = filterBlockedMovies(data.results);
                    browseMovies = filtered;
                    filteredBrowseMovies = [...filtered];
                    renderBrowseGrid();
                    const subtitle = document.getElementById('browseSubtitle');
                    if (query) {
                        subtitle.textContent = `Showing ${filtered.length} results for "${query}"`;
                    } else {
                        let filterDesc = [];
                        if (selectedLanguage !== 'all') filterDesc.push(selectedLanguage.toUpperCase());
                        if (selectedGenre !== 'all') {
                            const genreMap = {
                                28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime',
                                18: 'Drama', 14: 'Fantasy', 27: 'Horror', 878: 'Sci-Fi', 53: 'Thriller'
                            };
                            filterDesc.push(genreMap[selectedGenre] || selectedGenre);
                        }
                        subtitle.textContent = filterDesc.length > 0 ?
                            `Showing ${filtered.length} movies • ${filterDesc.join(' • ')}` :
                            'Discover your next favorite film';
                    }
                } else {
                    grid.innerHTML = `<div class="grid-empty"><i class="fas fa-search"></i> No movies found${query ? ` for "${query}"` : ''}</div>`;
                }
            } catch (e) {
                console.error(e);
                grid.innerHTML = `<div class="grid-empty">Failed to load movies.</div>`;
            }
        }

        function renderBrowseGrid() {
            const grid = document.getElementById('browseGrid');
            const filtered = filterBlockedMovies(filteredBrowseMovies);
            if (filtered.length === 0) {
                grid.innerHTML = `<div class="grid-empty"><i class="fas fa-search"></i> No movies match your filters</div>`;
                return;
            }
            grid.innerHTML = '';
            for (const m of filtered) {
                const card = createEnhancedMovieCard(m, () => navigateTo('detail', { id: m.id, type: 'movie' }));
                grid.appendChild(card);
            }
        }

        // ─── WATCHLIST PAGE ───
        function renderWatchlistPage() {
            const grid = document.getElementById('watchlistGrid');
            const filtered = filterBlockedMovies(watchlist);
            if (filtered.length === 0) {
                grid.innerHTML =
                    `<div class="grid-empty"><i class="fas fa-heart" style="font-size:2.5rem;display:block;margin-bottom:12px;opacity:0.4;"></i> No movies added to Watchlist.</div>`;
                return;
            }
            grid.innerHTML = '';
            for (const item of filtered) {
                const card = createEnhancedMovieCard(item,
                    () => { if (item.imdbId) openDetailByImdb(item.imdbId); },
                    true,
                    (movie) => {
                        showConfirmDialog('Remove from Watchlist', `Remove "${movie.title}" from your watchlist?`, () => {
                            const idx = watchlist.findIndex(w => w.imdbId === movie.imdbId);
                            if (idx > -1) {
                                watchlist.splice(idx, 1);
                                saveUserData();
                                renderWatchlistHome();
                                renderWatchlistPage();
                                toast('Removed from Watchlist', 'success');
                            }
                        });
                    }
                );
                grid.appendChild(card);
            }
        }

        // ─── PROFILE PAGE ───
        function renderProfilePage() {
            const container = document.getElementById('profileContent');
            if (!currentUser) {
                container.innerHTML =
                    `<div class="empty-state"><i class="fas fa-user-slash"></i> Please log in to view your profile.</div>`;
                return;
            }
            let userReviewCount = 0;
            let userReviews = [];
            for (const [key, reviews] of Object.entries(movieReviews)) {
                for (const r of reviews) {
                    if (r.name === currentUser.name || r.email === currentUser.email) {
                        const exists = userReviews.some(ur => ur.text === r.text && ur.movieKey === key);
                        if (!exists) {
                            userReviews.push({ ...r, movieKey: key });
                            userReviewCount++;
                        }
                    }
                }
            }
            const watchlistCount = watchlist.length;
            const historyCount = recentlyViewed.length;
            const avatarLetter = currentUser.name ? currentUser.name[0].toUpperCase() : 'U';
            let html = `
                <div class="profile-header">
                    <div class="profile-avatar">${avatarLetter}</div>
                    <div class="profile-info">
                        <div class="name-row"><h2>${currentUser.name || 'User'}</h2><span class="edit-icon" id="profileEditIcon" title="Edit profile"><i class="fas fa-pen"></i></span></div>
                        <div class="profile-email">${currentUser.email || ''}</div>
                        <div class="profile-meta">
                            <span class="meta-item"><i class="fas fa-heart"></i> <span class="count">${watchlistCount}</span> Watchlist</span>
                            <span class="meta-item"><i class="fas fa-clock"></i> <span class="count">${historyCount}</span> History</span>
                            <span class="meta-item"><i class="fas fa-star"></i> <span class="count">${userReviewCount}</span> Reviews</span>
                        </div>
                    </div>
                </div>
                <div class="profile-tabs">
                    <button class="tab-btn active" data-tab="watchlist"><i class="fas fa-heart"></i> Watchlist <span class="badge">${watchlistCount}</span></button>
                    <button class="tab-btn" data-tab="history"><i class="fas fa-clock"></i> History <span class="badge">${historyCount}</span></button>
                    <button class="tab-btn" data-tab="reviews"><i class="fas fa-star"></i> Reviews <span class="badge">${userReviewCount}</span></button>
                </div>
                <div class="tab-content active" id="tab-watchlist">
                    ${watchlistCount === 0 ? `<div class="empty-state"><i class="fas fa-heart"></i> No movies added to Watchlist.</div>` : `
                        <div class="profile-grid">${watchlist.map(item => `
                            <div class="profile-card" data-imdb="${item.imdbId}">
                                <img src="${item.poster || IMG_NA}" alt="${item.title}" onerror="this.src='${IMG_NA}'" />
                                <div class="card-info">
                                    <h4>${item.title || 'Untitled'}</h4>
                                    <div class="sub"><span>${item.year || ''}</span><span class="rating"><i class="fas fa-star"></i> <span style="color:var(--text-secondary);">—</span></span></div>
                                </div>
                                <button class="remove-btn" data-imdb="${item.imdbId}" title="Remove from watchlist"><i class="fas fa-times"></i></button>
                            </div>
                        `).join('')}</div>
                    `}
                </div>
                <div class="tab-content" id="tab-history">
                    ${historyCount === 0 ? `<div class="empty-state"><i class="fas fa-clock"></i> No viewing history available.</div>` : `
                        <div class="profile-grid">${recentlyViewed.map(item => `
                            <div class="profile-card" data-imdb="${item.imdbId}">
                                <img src="${item.poster || IMG_NA}" alt="${item.title}" onerror="this.src='${IMG_NA}'" />
                                <div class="card-info">
                                    <h4>${item.title || 'Untitled'}</h4>
                                    <div class="sub"><span>${item.year || ''}</span><span style="color:#a78bfa;font-size:0.65rem;"><i class="fas fa-clock"></i> ${item.viewedAt ? new Date(item.viewedAt).toLocaleDateString() : 'recently'}</span></div>
                                </div>
                                <button class="remove-btn" data-imdb="${item.imdbId}" title="Remove from history" style="background:rgba(108,92,231,0.85);"><i class="fas fa-times"></i></button>
                            </div>
                        `).join('')}</div>
                    `}
                </div>
                <div class="tab-content" id="tab-reviews">
                    ${userReviewCount === 0 ? `<div class="empty-state"><i class="fas fa-star"></i> You haven't written any reviews yet.</div>` : `
                        <div class="review-list-full">${userReviews.map((r, idx) => `
                            <div class="review-item-full" data-idx="${idx}">
                                <div class="review-left">
                                    <div class="review-movie" data-key="${r.movieKey}">${r.movieKey ? r.movieKey.replace('tmdb_', 'Movie ') : 'Unknown'}</div>
                                    <div class="review-stars">${'★'.repeat(r.stars)}${'☆'.repeat(5 - r.stars)}</div>
                                    <div class="review-text">${r.text || ''}</div>
                                    <div class="review-date">${r.date || 'just now'}</div>
                                </div>
                                <div class="review-right">
                                    <button class="action-btn view-btn" data-key="${r.movieKey}"><i class="fas fa-external-link-alt"></i> View</button>
                                    <button class="action-btn delete-btn" data-idx="${idx}" data-key="${r.movieKey}"><i class="fas fa-trash"></i> Delete</button>
                                </div>
                            </div>
                        `).join('')}</div>
                    `}
                </div>
            `;
            container.innerHTML = html;

            // Tabs
            container.querySelectorAll('.tab-btn').forEach(btn => {
                btn.addEventListener('click', function () {
                    container.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
                    this.classList.add('active');
                    const tabName = this.dataset.tab;
                    container.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
                    const target = document.getElementById(`tab-${tabName}`);
                    if (target) target.classList.add('active');
                });
            });

            // Remove from watchlist
            container.querySelectorAll('.profile-card .remove-btn').forEach(btn => {
                btn.addEventListener('click', function (e) {
                    e.stopPropagation();
                    const imdb = this.dataset.imdb;
                    if (!imdb) return;
                    const card = this.closest('.profile-card');
                    const title = card?.querySelector('.card-info h4')?.textContent || 'Movie';
                    showConfirmDialog('Remove from Watchlist', `Remove "${title}" from your watchlist?`, () => {
                        const idx = watchlist.findIndex(w => w.imdbId === imdb);
                        if (idx > -1) {
                            watchlist.splice(idx, 1);
                            saveUserData();
                            renderWatchlistHome();
                            renderWatchlistPage();
                            renderProfilePage();
                            toast('Removed from Watchlist', 'success');
                        }
                    });
                });
            });

            // Remove from history
            container.querySelectorAll('#tab-history .profile-card .remove-btn').forEach(btn => {
                btn.addEventListener('click', function (e) {
                    e.stopPropagation();
                    const imdb = this.dataset.imdb;
                    if (!imdb) return;
                    const card = this.closest('.profile-card');
                    const title = card?.querySelector('.card-info h4')?.textContent || 'Movie';
                    showConfirmDialog('Remove from History', `Remove "${title}" from your viewing history?`, () => {
                        const idx = recentlyViewed.findIndex(r =>
                            (imdb && (r.imdbId === imdb || String(r.id) === String(imdb))) ||
                            ((r.title || '').trim().toLowerCase() === title.trim().toLowerCase())
                        );
                        if (idx > -1) {
                            recentlyViewed.splice(idx, 1);
                            saveUserData();
                            renderRecentlyViewed();
                            renderProfilePage();
                            toast('Movie removed from history', 'success');
                        }
                    });
                });
            });

            // Click profile card
            container.querySelectorAll('.profile-card').forEach(card => {
                card.addEventListener('click', function (e) {
                    if (e.target.closest('.remove-btn')) return;
                    const imdb = this.dataset.imdb;
                    if (imdb && String(imdb).startsWith('tt')) openDetailByImdb(imdb);
                    else if (imdb) navigateTo('detail', { id: imdb, type: 'movie' });
                });
            });

            // View review
            container.querySelectorAll('.view-btn').forEach(btn => {
                btn.addEventListener('click', function () {
                    const key = this.dataset.key;
                    if (!key) return;
                    if (key.startsWith('tmdb_')) {
                        const parts = key.split('_');
                        const id = parts[1];
                        if (id) {
                            api.tmdb.details('movie', id).then(data => {
                                if (data && data.imdb_id) openDetailByImdb(data.imdb_id);
                                else toast('Movie not found', 'error');
                            }).catch(() => toast('Error loading movie', 'error'));
                            return;
                        }
                    }
                    toast('Cannot open this movie directly', 'warning');
                });
            });

            // Delete review
            container.querySelectorAll('.delete-btn').forEach(btn => {
                btn.addEventListener('click', function () {
                    const key = this.dataset.key;
                    const idx = parseInt(this.dataset.idx);
                    if (!key || isNaN(idx)) return;
                    const reviews = movieReviews[key] || [];
                    if (idx >= reviews.length) return;
                    const review = reviews[idx];
                    if (currentUser && review.name !== currentUser.name && review.email !== currentUser
                        .email) {
                        toast('You can only delete your own reviews', 'warning');
                        return;
                    }
                    showConfirmDialog('Delete Review', 'Are you sure you want to delete this review?', () => {
                        movieReviews[key].splice(idx, 1);
                        if (movieReviews[key].length === 0) delete movieReviews[key];
                        localStorage.setItem('cineverse_reviews', JSON.stringify(movieReviews));
                        renderProfilePage();
                        toast('🗑️ Review deleted', 'success');
                    });
                });
            });

            // Edit profile
            document.getElementById('profileEditIcon')?.addEventListener('click', function () {
                document.getElementById('editName').value = currentUser.name || '';
                document.getElementById('editEmail').value = currentUser.email || '';
                document.getElementById('editProfileModal').classList.add('active');
            });
            document.getElementById('editCancelBtn')?.addEventListener('click', function () {
                document.getElementById('editProfileModal').classList.remove('active');
            });
            document.getElementById('editSaveBtn')?.addEventListener('click', function () {
                const newName = document.getElementById('editName').value.trim();
                const newEmail = document.getElementById('editEmail').value.trim();
                if (!newName || !newEmail) { toast('Please fill in all fields', 'warning'); return; }
                const emailExists = usersDB.some(u => u.email === newEmail && u.email !== currentUser.email);
                if (emailExists) { toast('Email already in use by another account', 'error'); return; }
                const userIdx = usersDB.findIndex(u => u.email === currentUser.email);
                if (userIdx > -1) {
                    const oldEmail = currentUser.email;
                    usersDB[userIdx].name = newName;
                    usersDB[userIdx].email = newEmail;
                    localStorage.setItem('cineverse_users', JSON.stringify(usersDB));
                    if (oldEmail !== newEmail) {
                        ['wl', 'rv'].forEach(k => {
                            const oldKey = `${k}_${oldEmail}`;
                            const newKey = `${k}_${newEmail}`;
                            const data = localStorage.getItem(oldKey);
                            if (data) {
                                localStorage.setItem(newKey, data);
                                localStorage.removeItem(oldKey);
                            }
                        });
                    }
                    currentUser = usersDB[userIdx];
                    document.getElementById('avatarDisplay').textContent = newName[0].toUpperCase();
                    document.getElementById('dropdownUserName').textContent = newName;
                    document.getElementById('dropdownUserEmail').textContent = newEmail;
                    loadUserData();
                    document.getElementById('editProfileModal').classList.remove('active');
                    renderProfilePage();
                    toast('✅ Profile updated successfully!', 'success');
                }
            });
            document.getElementById('editProfileModal')?.addEventListener('click', function (e) {
                if (e.target === this) this.classList.remove('active');
            });
        }

        // ─── CONFIRMATION ───
        let confirmCallback = null;

        function showConfirmDialog(title, message, onConfirm) {
            const dialog = document.getElementById('confirmDialog');
            document.getElementById('confirmTitle').textContent = title;
            document.getElementById('confirmMessage').textContent = message;
            confirmCallback = onConfirm;
            dialog.classList.add('active');
        }
        if (typeof document !== 'undefined') {
            document.getElementById('confirmCancel')?.addEventListener('click', function () {
                document.getElementById('confirmDialog').classList.remove('active');
                confirmCallback = null;
            });
            document.getElementById('confirmRemove')?.addEventListener('click', function () {
                document.getElementById('confirmDialog').classList.remove('active');
                if (confirmCallback) {
                    confirmCallback();
                    confirmCallback = null;
                }
            });
        }

        // ─── OPEN DETAIL BY IMDB ───
        async function openDetailByImdb(imdbId) {
            if (!imdbId) return;
            if (/^\d+$/.test(String(imdbId))) {
                navigateTo('detail', { id: imdbId, type: 'movie' });
                return;
            }
            try {
                const res = await api.tmdb.findById(imdbId);
                if (res && res.movie_results && res.movie_results.length > 0) {
                    const m = res.movie_results[0];
                    if (isBlockedMovie(m.title || m.name)) { toast('This content is not available', 'error'); return; }
                    navigateTo('detail', { id: m.id, type: 'movie' });
                } else {
                    toast('Movie not found', 'error');
                }
            } catch (e) { toast('Error loading movie', 'error'); }
        }

        // ─── SEARCH WITH REAL-TIME SUGGESTIONS ───
        function setupSearch() {
            const inp = document.getElementById('globalSearch');
            const sugg = document.getElementById('searchSuggest');
            if (!inp || !sugg) return;
            let searchTimer;
            let searchRequest = 0;

            const runFullBrowseSearch = async (val) => {
                sugg.style.display = 'none';
                recordSearch(val);
                navigateTo('browse');
            };

            inp.addEventListener('input', function () {
                const val = this.value.trim();
                if (val === '') {
                    sugg.style.display = 'none';
                    if (currentPage === 'browse') loadBrowse();
                    return;
                }
                if (val.length < 2) { sugg.style.display = 'none'; return; }
                clearTimeout(searchTimer);
                sugg.style.display = 'flex';
                sugg.innerHTML = `<div class="suggest-empty"><i class="fas fa-spinner fa-spin"></i> Searching…</div>`;
                const requestId = ++searchRequest;
                searchTimer = setTimeout(async () => {
                    try {
                        const data = await api.tmdb.search(val);
                        if (requestId !== searchRequest) return;
                        const results = filterBlockedMovies(data?.results || []);
                        if (!results.length) {
                            sugg.innerHTML = `<div class="suggest-empty">No matches found for "${escapeHtml(val)}"</div>`;
                            return;
                        }
                        sugg.innerHTML = results.slice(0, 6).map(m => `
                            <button type="button" class="suggest-item" role="option" data-id="${m.id}">
                                <img src="${m.poster_path ? getPoster(m.poster_path) : IMG_NA}" alt="${escapeHtml(m.title)}" onerror="this.src='${IMG_NA}'" />
                                <div class="suggest-meta">
                                    <strong>${escapeHtml(m.title || 'Untitled')}</strong>
                                    <span>${escapeHtml(getYear(m.release_date) || '—')} · ⭐ ${Number(m.vote_average) ? Number(m.vote_average).toFixed(1) : '—'}</span>
                                </div>
                            </button>
                        `).join('') + `<button type="button" class="suggest-item" id="suggestSeeAll"><strong><i class="fas fa-search"></i> See all results for "${escapeHtml(val)}"</strong></button>`;

                        sugg.querySelectorAll('.suggest-item[data-id]').forEach(btn => {
                            btn.addEventListener('mousedown', (ev) => {
                                ev.preventDefault();
                                sugg.style.display = 'none';
                                navigateTo('detail', { id: btn.dataset.id, type: 'movie' });
                            });
                        });
                        sugg.querySelector('#suggestSeeAll')?.addEventListener('mousedown', (ev) => {
                            ev.preventDefault();
                            runFullBrowseSearch(val);
                        });
                    } catch (error) {
                        if (requestId !== searchRequest) return;
                        sugg.style.display = 'none';
                        toast(error.message || 'Search failed', 'error');
                    }
                }, 250);
            });

            inp.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') {
                    const val = this.value.trim();
                    if (val.length >= 1) runFullBrowseSearch(val);
                }
            });
            inp.addEventListener('focus', function () {
                if (this.value.trim().length >= 2) this.dispatchEvent(new Event('input'));
            });
            inp.addEventListener('blur', () => setTimeout(() => { sugg.style.display = 'none'; }, 180));
            document.addEventListener('keydown', function (e) {
                if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
                    e.preventDefault();
                    inp.focus();
                    inp.select();
                    toast('🔍 Search focused');
                }
                if (e.key === 'Escape') {
                    inp.blur();
                    sugg.style.display = 'none';
                }
            });
        }

        function createMovieCardFromImdb(result) {
            const card = document.createElement('div');
            card.className = 'movie-card';
            const title = result.title || 'Untitled';
            const year = getYear(result.release_date);
            const rating = Number(result.vote_average) ? Number(result.vote_average).toFixed(1) : '—';
            const imgSrc = result.poster_path ? getPoster(result.poster_path) : IMG_NA;
            card.innerHTML = `
                <div class="poster-wrap">
                    <img class="poster" src="${imgSrc}" loading="lazy" alt="${title}" onerror="this.src='${IMG_NA}';this.classList.add('fallback')" />
                    <div class="poster-overlay"></div>
                    <i class="fas fa-play-circle play-overlay"></i>
                </div>
                <div class="info"><h4>${title}</h4><div class="sub"><span>${year}</span><span class="rating"><i class="fas fa-star"></i> ${rating}</span></div></div>
            `;
            card.addEventListener('click', () => { if (result.id) navigateTo('detail', { id: result.id, type: 'movie' }); });
            return card;
        }

        // ─── BROWSE FILTERS ───
        function setupBrowseFilters() {
            document.querySelectorAll('#genreFilters .filter-btn').forEach(btn => {
                btn.addEventListener('click', function () {
                    document.querySelectorAll('#genreFilters .filter-btn').forEach(b => b.classList.remove('active'));
                    this.classList.add('active');
                    selectedGenre = this.dataset.genre;
                    loadBrowse();
                });
            });
            document.getElementById('languageFilter')?.addEventListener('change', function () {
                selectedLanguage = this.value;
                loadBrowse();
            });
            document.getElementById('yearFilter')?.addEventListener('change', function () {
                selectedYear = this.value;
                loadBrowse();
            });
            document.getElementById('minRatingFilter')?.addEventListener('change', function () {
                selectedMinRating = this.value;
                loadBrowse();
            });
            document.getElementById('sortSelect')?.addEventListener('change', function () {
                sortBy = this.value;
                loadBrowse();
            });
        }

        // ─── PROFILE DROPDOWN ───
        function setupProfileDropdown() {
            const avatarWrap = document.getElementById('avatarWrap');
            const dropdown = document.getElementById('profileDropdown');
            if (!avatarWrap || !dropdown) return;
            avatarWrap.addEventListener('click', function (e) {
                e.stopPropagation();
                dropdown.classList.toggle('open');
            });
            document.addEventListener('click', function () { dropdown.classList.remove('open'); });
            document.querySelectorAll('.dropdown-item[data-action]').forEach(item => {
                item.addEventListener('click', function (e) {
                    e.stopPropagation();
                    const action = this.dataset.action;
                    if (action === 'profile') {
                        dropdown.classList.remove('open');
                        navigateTo('profile');
                    } else if (action === 'settings') {
                        dropdown.classList.remove('open');
                        toggleThemeModal(true);
                    }
                });
            });
        }

        // ─── THEME MODAL ───
        function setupThemeModal() {
            const modal = document.getElementById('themeModal');
            const closeBtn = document.getElementById('closeThemeModal');
            const paletteBtn = document.getElementById('themePaletteBtn');
            if (!modal || !paletteBtn) return;
            paletteBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                toggleThemeModal(true);
            });
            if (closeBtn) closeBtn.addEventListener('click', function () { toggleThemeModal(false); });
            modal.addEventListener('click', function (e) { if (e.target === this) toggleThemeModal(false); });
        }

        // ─── INIT ───
        function init() {
            loadTheme();
            renderThemeModal();
            setupThemeModal();
            initPlayerElements();

            document.getElementById('doLoginBtn').addEventListener('click', async () => {
                const email = document.getElementById('loginUser').value.trim();
                const pass = document.getElementById('loginPass').value;
                const errorMsgEl = document.getElementById('loginErrorMsg');
                if (errorMsgEl) errorMsgEl.textContent = '';
                
                try {
                    const res = await fetch(apiUrl('/api/auth/login'), {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ email, password: pass })
                    });
                    const data = await res.json();
                    if (data.success && data.user) {
                        localStorage.setItem('cinevora_token', data.token);
                        let userInLocal = usersDB.find(u => u.email === data.user.email);
                        if (!userInLocal) {
                            userInLocal = { email: data.user.email, name: data.user.name, password: pass, role: data.user.role };
                            usersDB.push(userInLocal);
                            localStorage.setItem('cineverse_users', JSON.stringify(usersDB));
                        }
                        if (document.getElementById('remMe').checked) localStorage.setItem('remSession', data.user.email);
                        else localStorage.removeItem('remSession');
                        loginUser(data.user.email);
                        return;
                    }
                } catch (err) {
                    console.warn('Backend API login offline or failed, falling back to local storage:', err);
                }

                const user = usersDB.find(u => (u.email === email || u.mobile === email) && u.password === pass);
                if (user) {
                    if (document.getElementById('remMe').checked) localStorage.setItem('remSession', user.email);
                    else localStorage.removeItem('remSession');
                    loginUser(user.email);
                } else {
                    if (errorMsgEl) errorMsgEl.textContent = 'Invalid credentials';
                }
            });
            document.getElementById('googleMockBtn').addEventListener('click', () => {
                let g = usersDB.find(u => u.email === 'admin@cineverse.com');
                if (!g) {
                    g = { email: 'admin@cineverse.com', password: '12345', name: 'Admin' };
                    usersDB.push(g);
                    localStorage.setItem('cineverse_users', JSON.stringify(usersDB));
                }
                loginUser(g.email);
            });
            document.getElementById('openSignup').addEventListener('click', async () => {
                const em = prompt('Enter email:');
                if (!em) return;
                const pw = prompt('Enter password:');
                if (!pw) return;
                const name = prompt('Enter your name:') || 'User';

                try {
                    const res = await fetch(apiUrl('/api/auth/register'), {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ email: em, password: pw, name })
                    });
                    const data = await res.json();
                    if (!data.success) {
                        alert(data.message || 'Registration failed');
                        return;
                    }
                } catch (err) {
                    console.warn('Backend registration offline, saving locally');
                }

                if (!usersDB.some(u => u.email === em)) {
                    usersDB.push({ email: em, password: pw, name });
                    localStorage.setItem('cineverse_users', JSON.stringify(usersDB));
                }
                alert('Account created! Please login.');
            });
            document.getElementById('loginPass').addEventListener('keydown', (e) => {
                if (e.key === 'Enter') document.getElementById('doLoginBtn').click();
            });
            document.getElementById('loginUser').addEventListener('keydown', (e) => {
                if (e.key === 'Enter') document.getElementById('doLoginBtn').click();
            });
            document.getElementById('logoutAppBtn').addEventListener('click', () => {
                apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => { });
                currentUser = null;
                localStorage.removeItem('cinevora_token');
                localStorage.removeItem('remSession');
                document.getElementById('loginPanel').style.display = 'flex';
                document.getElementById('appDashboard').style.display = 'none';
                closeVideoPlayer();
                toast('Signed out');
            });
            document.querySelectorAll('#navLinksContainer button').forEach(btn => {
                btn.addEventListener('click', () => navigateTo(btn.dataset.page));
            });
            document.getElementById('clearHistoryBtn')?.addEventListener('click', clearAllHistory);
            document.getElementById('backToTopBtn')?.addEventListener('click', () => {
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
            document.getElementById('detailBackBtn')?.addEventListener('click', () => { navigateTo('home'); });
            document.getElementById('playerModalClose')?.addEventListener('click', closeVideoPlayer);
            document.getElementById('compareAddBtn')?.addEventListener('click', () => {
                const inp = document.getElementById('compareSearchInput');
                addMovieToCompare(inp?.value || '');
            });
            document.getElementById('compareSearchInput')?.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') addMovieToCompare(e.target.value);
            });
            document.getElementById('compareClearBtn')?.addEventListener('click', () => {
                compareMovies = [];
                renderCompareSelected();
                document.getElementById('compareResults')?.classList.remove('active');
                destroyCharts();
                toast('Comparison cleared', 'info');
            });
            document.getElementById('compareRunBtn')?.addEventListener('click', generateComparison);

            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    if (document.getElementById('videoPlayerModal')?.classList.contains('active')) closeVideoPlayer();
                    if (document.getElementById('profileDropdown')?.classList.contains('open')) document.getElementById(
                        'profileDropdown').classList.remove('open');
                    if (document.getElementById('editProfileModal')?.classList.contains('active')) document
                        .getElementById('editProfileModal').classList.remove('active');
                    if (document.getElementById('themeModal')?.classList.contains('active')) document.getElementById(
                        'themeModal').classList.remove('active');
                    if (document.getElementById('confirmDialog')?.classList.contains('active')) document.getElementById(
                        'confirmDialog').classList.remove('active');
                }
            });

            initVoiceSearch();
            setupSearch();
            setupBrowseFilters();
            setupProfileDropdown();

            const rem = localStorage.getItem('remSession');
            if (rem) {
                const u = usersDB.find(usr => usr.email === rem);
                if (u) loginUser(u.email);
            }
            if (!currentUser) {
                document.getElementById('loginPanel').style.display = 'flex';
                document.getElementById('appDashboard').style.display = 'none';
            } else {
                document.getElementById('loginPanel').style.display = 'none';
                document.getElementById('appDashboard').style.display = 'block';
                loadUserData();
                renderAll();
            }
            console.log('🎬 CINEVORA — Player with Servers dropdown (10 sources), no controls.');
            console.log('🎨 32 Themes · 📺 No pop-ups, no new tabs — all inside the app.');
        }

        if (typeof window !== 'undefined') {
            window.navigateTo = navigateTo;
            window.startPlaybackFromMovie = startPlaybackFromMovie;
            window.openVideoPlayer = openVideoPlayer;
            window.closeVideoPlayer = closeVideoPlayer;
            window.showConfirmDialog = showConfirmDialog;
            window.clearAllHistory = clearAllHistory;
            window.toast = toast;
            window.toggleThemeModal = toggleThemeModal;
        }

        if (typeof document !== 'undefined') {
            document.addEventListener('DOMContentLoaded', init);
        }

        if (typeof module !== 'undefined' && module.exports) {
            module.exports = {
                isBlockedMovie,
                filterBlockedMovies,
                deduplicateMovies,
                formatRuntime,
                formatMoney,
                formatVideoTime,
                escapeHtml,
                getYear,
                verdictClassification,
                roundScore,
                THEME_CATEGORIES,
                COMPARE_CATEGORIES,
            };
        }