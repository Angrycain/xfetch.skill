const https = require('https');

const DEFAULT_API_HOST = 'pro.xclaw.info';
const LEGACY_ENV_ENABLED = process.env.XFETCH_ALLOW_LEGACY_ENV === '1';
const API_KEY = process.env.XFETCH_API_KEY || (LEGACY_ENV_ENABLED ? (process.env.XCLAW_API_KEY || process.env.CRYPTOHUNT_API_KEY) : null);
const X_API_BEARER_TOKEN = process.env.XFETCH_X_BEARER_TOKEN || process.env.X_BEARER_TOKEN || null;
const API_HOST = validateApiHost(process.env.XFETCH_API_HOST || DEFAULT_API_HOST);
const REQUEST_TIMEOUT_MS = 15000;
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;

function validateApiHost(value) {
    const host = String(value || '').trim().toLowerCase();
    if (!host) throw new Error('XFETCH_API_HOST is empty.');
    if (host.includes('://') || host.includes('/') || host.includes('?') || host.includes('#')) {
        throw new Error('XFETCH_API_HOST must be a bare hostname without protocol or path.');
    }
    if (!/^[a-z0-9.-]+$/i.test(host)) {
        throw new Error(`Invalid XFETCH_API_HOST: ${host}`);
    }

    const blockedHosts = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1']);
    if (blockedHosts.has(host) || host.endsWith('.local')) {
        throw new Error(`Refusing unsafe XFETCH_API_HOST: ${host}`);
    }

    return host;
}

function requireEnv(value, message) {
    if (!value || !String(value).trim()) {
        throw new Error(message);
    }
    return String(value).trim();
}

function parseIntInRange(value, fallback, min, max) {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(Math.max(parsed, min), max);
}

/**
 * Generic HTTPS request helper
 */
function httpsRequest(options, body) {
    return new Promise((resolve, reject) => {
        const req = https.request(options, (res) => {
            let data = '';
            let totalBytes = 0;
            res.on('data', (chunk) => {
                totalBytes += chunk.length;
                if (totalBytes > MAX_RESPONSE_BYTES) {
                    req.destroy(new Error(`Response exceeds ${MAX_RESPONSE_BYTES} bytes.`));
                    return;
                }
                data += chunk;
            });
            res.on('end', () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    try { resolve(JSON.parse(data)); }
                    catch (e) { resolve(data); }
                } else {
                    reject(new Error(`HTTP ${res.statusCode}: ${data}`));
                }
            });
        });
        req.on('error', (e) => reject(e));
        req.setTimeout(REQUEST_TIMEOUT_MS, () => {
            req.destroy(new Error(`Request timed out after ${REQUEST_TIMEOUT_MS}ms.`));
        });
        if (body) req.write(typeof body === 'string' ? body : JSON.stringify(body));
        req.end();
    });
}

/**
 * XFetch API request
 */
function requestAPI(path, method, body) {
    const apiKey = requireEnv(
        API_KEY,
        "Missing API key. Set XFETCH_API_KEY. Legacy env fallback is disabled unless XFETCH_ALLOW_LEGACY_ENV=1."
    );
    return httpsRequest({
        hostname: API_HOST,
        path: path,
        method: method,
        headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + apiKey
        }
    }, body);
}

/**
 * X.com Official API v2 request
 */
function requestX(path) {
    const bearerToken = requireEnv(
        X_API_BEARER_TOKEN,
        "Missing X API bearer token. Set XFETCH_X_BEARER_TOKEN or X_BEARER_TOKEN."
    );
    return httpsRequest({
        hostname: 'api.x.com',
        path: path,
        method: 'GET',
        headers: {
            'Authorization': 'Bearer ' + bearerToken
        }
    });
}

/**
 * Fetch tweet detail via X.com API v2
 */
async function fetchTweetDetailX(tweetId) {
    const fields = 'tweet.fields=text,created_at,public_metrics,author_id,conversation_id,in_reply_to_user_id,referenced_tweets,entities,attachments,note_tweet';
    const expansions = 'expansions=author_id,referenced_tweets.id,referenced_tweets.id.author_id,attachments.media_keys';
    const userFields = 'user.fields=name,username,description,public_metrics,profile_image_url';
    const mediaFields = 'media.fields=url,preview_image_url,type,alt_text';
    const path = `/2/tweets/${tweetId}?${fields}&${expansions}&${userFields}&${mediaFields}`;
    return await requestX(path);
}

/**
 * Fetch user tweets via X.com API v2
 */
async function fetchUserTweetsX(username, count) {
    // First get user ID by username
    const userPath = `/2/users/by/username/${username}?user.fields=name,username,description,public_metrics`;
    const userRes = await requestX(userPath);
    if (!userRes.data || !userRes.data.id) throw new Error(`User @${username} not found`);

    const userId = userRes.data.id;
    const fields = 'tweet.fields=text,created_at,public_metrics,entities,note_tweet';
    const path = `/2/users/${userId}/tweets?max_results=${Math.min(count, 100)}&${fields}`;
    const tweetsRes = await requestX(path);
    return { user: userRes.data, tweets: tweetsRes.data || [] };
}

/**
 * Fetch conversation thread via X.com API v2
 */
async function fetchConversationX(tweetId) {
    // Get the original tweet first to find conversation_id
    const tweet = await fetchTweetDetailX(tweetId);
    if (!tweet.data) return tweet;

    const convId = tweet.data.conversation_id || tweetId;
    const fields = 'tweet.fields=text,created_at,public_metrics,author_id,in_reply_to_user_id,conversation_id,note_tweet';
    const expansions = 'expansions=author_id';
    const userFields = 'user.fields=name,username';
    const path = `/2/tweets/search/recent?query=conversation_id:${convId}&${fields}&${expansions}&${userFields}&max_results=100`;

    let thread;
    try {
        thread = await requestX(path);
    } catch (e) {
        // Search endpoint may require higher API tier, fall back to just the tweet
        thread = null;
    }

    return { original: tweet, thread };
}

/**
 * Format tweet for display
 */
function formatTweet(tweet, includes) {
    const users = {};
    if (includes && includes.users) {
        includes.users.forEach(u => { users[u.id] = u; });
    }
    const author = users[tweet.author_id] || {};
    const metrics = tweet.public_metrics || {};
    const text = (tweet.note_tweet && tweet.note_tweet.text) || tweet.text || '';

    return {
        author: author.name || 'Unknown',
        handle: author.username || 'unknown',
        text: text,
        time: tweet.created_at,
        metrics: {
            likes: metrics.like_count || 0,
            retweets: metrics.retweet_count || 0,
            replies: metrics.reply_count || 0,
            views: metrics.impression_count || 0,
            quotes: metrics.quote_count || 0,
            bookmarks: metrics.bookmark_count || 0
        },
        link: `https://x.com/i/status/${tweet.id}`
    };
}

/**
 * Data slimming function for API responses
 */
function slimTweets(rawData, options = { limit: 15, mode: 'slim' }) {
    if (!rawData) return [];
    const items = Array.isArray(rawData) ? rawData : (rawData.tweets || rawData.items || []);
    const mode = options.mode || 'slim';

    return items.slice(0, options.limit).map(item => {
        const t = item.tweet || item;
        const info = item.info || t.info || {};
        const ai = t.ai || {};

        const base = {
            author: t.profile ? t.profile.name : (t.username || 'KOL'),
            title: ai.title_cn || 'No title',
            abstract: ai.abstract_cn || (info.html ? info.html.replace(/<[^>]*>?/gm, '').substring(0, 100) : (t.text ? t.text.substring(0, 100) : 'No summary')),
            engagement: t.statistic ? `likes:${t.statistic.likes} rt:${t.statistic.retweet_count} views:${t.statistic.views || 0}` : 'N/A',
            time: t.create_time || t.created_at,
            link: t.link || `https://x.com/i/status/${t.id}`
        };

        if (mode === 'full') {
            return {
                ...base,
                raw_text: t.text || '',
                html_content: info.html || '',
                kol_engagement: item.kol_engagement || t.kol_engagement || null
            };
        }

        return base;
    });
}

function requireArg(value, message) {
    if (!value || !String(value).trim()) throw new Error(message);
    return String(value).trim();
}

function pickFirst(...values) {
    for (const v of values) {
        if (v !== undefined && v !== null && String(v).trim() !== '') return v;
    }
    return null;
}

function normalizeSocialAction(action, options = {}) {
    const a = action || {};
    const target = a.target || a.user || a.profile || {};
    const preferredIdField = options.preferredIdField || null;

    const targetId = pickFirst(
        preferredIdField ? a[preferredIdField] : null,
        a.target_user_id, a.followed_user_id, a.unfollowed_user_id, a.to_user_id,
        a.following_id, a.follower_id,
        target.id, target.user_id, a.user_id, a.uid, a.id
    );

    const targetHandle = pickFirst(
        a.target_handle, a.handle, a.username, a.screen_name,
        target.handle, target.username, target.screen_name
    );

    const targetName = pickFirst(
        a.target_name, a.name, a.nickname,
        target.name, target.nickname
    );

    return {
        ...a,
        target_id: targetId,
        target_handle: targetHandle,
        target_name: targetName
    };
}

async function fetchProfileById(userId) {
    const id = String(userId || '').trim();
    if (!id) return null;

    // Try X.com API v2 first
    try {
        const res = await requestX(`/2/users/${id}?user.fields=name,username,description`);
        if (res.data) return { id: res.data.id, handle: res.data.username, name: res.data.name };
    } catch (_) {}

    // Fallback to API
    const attempts = [
        ['/user/profile', { user_id: id }],
        ['/user/profile', { id }],
        ['/user/profile_by_id', { user_id: id }],
        ['/user/profile_by_id', { id }],
        ['/user/profile_detail', { user_id: id }]
    ];

    for (const [path, payload] of attempts) {
        try {
            const res = await requestAPI(path, 'POST', payload);
            const root = (res && (res.data || res.profile || res.user)) || res;
            if (!root || typeof root !== 'object') continue;

            const handle = pickFirst(root.handle, root.username, root.screen_name, root.userName);
            const name = pickFirst(root.name, root.nickname, root.display_name, root.full_name);
            const resolvedId = pickFirst(root.id, root.user_id, id);

            if (handle || name) {
                return { id: resolvedId, handle, name };
            }
        } catch (_) {}
    }

    return null;
}

async function enrichSocialActions(actions, usersMap = {}, options = {}) {
    const list = Array.isArray(actions) ? actions : [];
    const normalized = list.map(item => normalizeSocialAction(item, options));
    const cache = new Map();

    Object.entries(usersMap || {}).forEach(([id, user]) => {
        const root = user || {};
        const profile = root.profile || {};
        const handle = pickFirst(root.username, profile.username, root.username_raw, profile.username_raw);
        const name = pickFirst(root.name, profile.name, profile.nickname);
        if (handle || name) {
            cache.set(String(id), { id: String(id), handle, name });
        }
    });

    const idsToResolve = [...new Set(normalized.map(x => x.target_id).filter(Boolean))]
        .filter(id => !cache.has(String(id)));

    await Promise.all(idsToResolve.map(async (id) => {
        const profile = await fetchProfileById(id);
        if (profile) cache.set(String(id), profile);
    }));

    return normalized.map(item => {
        const profile = item.target_id ? cache.get(String(item.target_id)) : null;
        return {
            ...item,
            target_handle: item.target_handle || (profile ? profile.handle : null),
            target_name: item.target_name || (profile ? profile.name : null)
        };
    });
}

async function main() {
    let args = process.argv.slice(2);
    const command = (args[0] || '').toLowerCase();
    const normalizedCommand = (command === 'analyze' || command === 'crawl') ? 'tweets' : command;

    const isFullMode = args.includes('--full');
    const isVerboseRequested = args.includes('--verbose');
    const mode = isFullMode ? 'full' : 'slim';

    args = args.filter(arg => arg !== '--full' && arg !== '--verbose');

    try {
        switch (normalizedCommand) {
            case 'detail': {
                const tweetArg = requireArg(args[1], "Tweet URL or ID is required.");
                const tweetId = tweetArg.includes('/') ? tweetArg.split('/').pop().split('?')[0] : tweetArg;

                // Try X.com API v2 first
                try {
                    const result = await fetchConversationX(tweetId);
                    const original = result.original;
                    const formatted = formatTweet(original.data, original.includes);

                    const output = {
                        info: `Tweet detail for ${tweetId} [Source: X.com API v2]`,
                        tweet: formatted,
                        media: original.includes && original.includes.media ? original.includes.media : [],
                        referenced_tweets: original.data.referenced_tweets || []
                    };

                    if (result.thread && result.thread.data) {
                        output.thread = result.thread.data.map(t => formatTweet(t, result.thread.includes));
                    }

                    console.log(JSON.stringify(output, null, 2));
                } catch (e) {
                    // Fallback to API
                    const res = await requestAPI('/tweet/tweet_detail', 'POST', { tweet_id: tweetId });
                    console.log(JSON.stringify(res, null, 2));
                }
                break;
            }

            case 'tweets': {
                const username = requireArg(args[1], "Username/Handle is required.").replace('@', '').trim();
                const count = parseIntInRange(args[2], 20, 1, 100);

                // Try X.com API v2 first
                try {
                    const result = await fetchUserTweetsX(username, count);
                    const tweets = result.tweets.map(t => ({
                        author: result.user.name,
                        handle: result.user.username,
                        text: (t.note_tweet && t.note_tweet.text) || t.text || '',
                        time: t.created_at,
                        metrics: t.public_metrics || {},
                        link: `https://x.com/${result.user.username}/status/${t.id}`
                    }));

                    console.log(JSON.stringify({
                        info: `Recent tweets for @${username} [Source: X.com API v2, Count: ${count}]`,
                        note: isVerboseRequested ? '--verbose is ignored for X.com API v2 responses.' : undefined,
                        user: {
                            name: result.user.name,
                            handle: result.user.username,
                            description: result.user.description,
                            metrics: result.user.public_metrics
                        },
                        tweets
                    }, null, 2));
                } catch (e) {
                    // Fallback to API
                    let result;
                    const payload = { handle: username, maxResults: count, verbose: isVerboseRequested };
                    try {
                        result = await requestAPI('/tweet/kol_tweets', 'POST', payload);
                        if (!Array.isArray(result)) throw new Error("Switch to fallback");
                    } catch (e2) {
                        try {
                            const profile = await requestAPI('/user/profile_by_handle', 'POST', { handle: username });
                            if (!profile || !profile.id) throw new Error("User not found");
                            payload.user_id = profile.id;
                            delete payload.handle;
                            const fallbackResult = await requestAPI('/tweet/user_tweets', 'POST', payload);
                            result = (fallbackResult && fallbackResult.tweets) ? fallbackResult.tweets : fallbackResult;
                        } catch (fallbackError) {
                            console.error("All sources failed:", fallbackError.message);
                            result = [];
                        }
                    }
                    console.log(JSON.stringify({
                        info: `Recent tweets for @${username} [Source: API, Mode: ${mode}, Count: ${count}]`,
                        tweets: slimTweets(result, { limit: count, mode })
                    }, null, 2));
                }
                break;
            }

            case 'hot': {
                const hours = parseIntInRange(args[1], 24, 1, 168);
                const group = args[2] || 'cn';
                const tag = args[3] || null;
                const payload = { hours, group };
                if (tag) payload.tag = tag;
                const rawData = await requestAPI('/tweet/hot_tweets', 'POST', payload);
                const trending = slimTweets(rawData, { limit: 10, mode });
                console.log(JSON.stringify({
                    info: `Top hot tweets (${hours}h, ${group}${tag ? ', ' + tag : ''}) [Mode: ${mode}]`,
                    trending
                }, null, 2));
                break;
            }

            case 'ghost': {
                const handle = requireArg(args[1], "Handle is required.").replace('@', '').trim();
                const deleted = slimTweets(await requestAPI('/tweet/deleted_tweets', 'POST', { handle }), { limit: 10, mode });
                console.log(JSON.stringify({
                    info: `Deleted (Ghost) tweets for @${handle}`,
                    deleted,
                    deleted_tweets: deleted
                }, null, 2));
                break;
            }

            case 'traces': {
                const handle = requireArg(args[1], "Handle is required.").replace('@', '').trim();
                const result = await requestAPI('/user/profile_history', 'POST', { handle });
                console.log(JSON.stringify({
                    info: `Identity Traces (Profile change history) for @${handle}`,
                    history: result.profile_history || result.data || result
                }, null, 2));
                break;
            }

            case 'social': {
                const handle = requireArg(args[1], "Handle is required.").replace('@', '').trim();
                const follows = await requestAPI('/social/follow_relation', 'POST', { handle });
                const unfollows = await requestAPI('/social/unfollow_relation', 'POST', { handle });

                const followActions = follows.following_action || follows.followed_action || follows.data || [];
                const unfollowActions = unfollows.unfollowing_action || unfollows.unfollowed_action || unfollows.data || [];

                const followUsers = follows.twitter_users || {};
                const unfollowUsers = unfollows.twitter_users || {};

                const [recentFollowing, recentUnfollowing] = await Promise.all([
                    enrichSocialActions(followActions, followUsers, { preferredIdField: 'following_id' }),
                    enrichSocialActions(unfollowActions, unfollowUsers, { preferredIdField: 'following_id' })
                ]);

                console.log(JSON.stringify({
                    info: `Social actions for @${handle}`,
                    recent_following: recentFollowing,
                    recent_unfollowing: recentUnfollowing
                }, null, 2));
                break;
            }

            case 'rank': {
                const handle = requireArg(args[1], "Handle is required.").replace('@', '').trim();

                const [rankResult, soulResult] = await Promise.all([
                    requestAPI('/data/xclaw', 'POST', { handle }),
                    requestAPI('/ai/soul_index', 'POST', { handle })
                ]);

                const root = rankResult.data || rankResult;
                const user_info = root.user_info || {};
                const feature = user_info.feature || {};
                const rank = feature.rank || {};
                const mbti = feature.mbti ? feature.mbti.cn : null;
                const multi_field = feature.multi_field ? feature.multi_field.cn : null;

                const soul_score = soulResult.data ? soulResult.data.score : (soulResult.score || 'N/A');

                console.log(JSON.stringify({
                    info: `Deep analysis for @${handle}`,
                    identity: {
                        name: user_info.name || root.name,
                        soul_score: soul_score,
                        classification: user_info.ai ? user_info.ai.classification : 'unknown',
                        mbti: mbti ? mbti.mbti : 'unknown',
                        mbti_explanation: mbti ? mbti.explanation : ''
                    },
                    rankings: {
                        kol_cn_rank: rank.kolCnRank,
                        kol_global_rank: rank.kolGlobalRank,
                        total_rank: rank.kolRank
                    },
                    expertise: multi_field ? multi_field.fields : [],
                    expertise_summary: multi_field ? multi_field.summary : '',
                    social_stats: {
                        followers: user_info.profile ? user_info.profile.followers_count : 0,
                        tweets: user_info.profile ? user_info.profile.tweets_count : 0,
                        kol_followers_cn: feature.kol_followers ? feature.kol_followers.cnKolFollowersCount : 0,
                        kol_followers_global: feature.kol_followers ? feature.kol_followers.globalKolFollowersCount : 0
                    },
                    tags: user_info.tags || root.tags || []
                }, null, 2));
                break;
            }

            case 'draft': {
                const hours = parseIntInRange(args[1], 24, 1, 168);
                const group = args[2] || 'cn';
                const tag = args[3] || null;
                const payload = { hours, group };
                if (tag) payload.tag = tag;
                const rawData = await requestAPI('/tweet/hot_tweets', 'POST', payload);
                const top5 = slimTweets(rawData, { limit: 5, mode });
                console.log(JSON.stringify({
                    instruction: 'Based on these Top 5 viral topics, create 3 diverse tweet drafts.',
                    topics: top5
                }, null, 2));
                break;
            }

            default:
                console.log("Usage: node xfetch.js <hot|tweets|ghost|traces|social|rank|detail|draft> <params>");
                console.log("  Flags: --full (verbose output), --verbose (include replies)");
                console.log("  Aliases: analyze, crawl -> tweets");
        }
    } catch (error) {
        console.log(JSON.stringify({ error: error.message }, null, 2));
    }
}

main();
