import { fetchWithTimeout, normalizePlatformHandle } from '../utils.js';

/**
 * Best-effort public lookup for a Codolio profile link.
 * Extracts LeetCode, CodeChef, Codeforces, and AtCoder IDs and explicitly reports any missing IDs.
 */
export async function lookupCodolioProfile(codolioKey) {
  const result = {
    status: 'unavailable',
    sourceName: 'Codolio Public Profile Lookup',
    note: '',
    httpStatus: null,
    handles: {
      leetcode: null,
      codechef: null,
      codeforces: null,
      atcoder: null,
    },
    missingPlatforms: [],
    displayName: null,
    totalQuestionsRef: null,
  };

  if (!codolioKey) {
    result.note = 'No Codolio username provided.';
    return result;
  }

  const endpoint = `https://api.codolio.com/profile?userKey=${encodeURIComponent(codolioKey)}`;

  try {
    const res = await fetchWithTimeout(endpoint, { headers: { Accept: 'application/json' } }, 10000);
    result.httpStatus = res.status;

    if (res.status === 404) {
      result.status = 'not_found';
      result.missingPlatforms = ['leetcode', 'codechef', 'codeforces', 'atcoder'];
      result.note = `Codolio profile "${codolioKey}" was not found (HTTP 404).`;
      return result;
    }

    if (res.status === 403 || res.status === 429) {
      result.status = 'blocked';
      result.missingPlatforms = ['leetcode', 'codechef', 'codeforces', 'atcoder'];
      result.note = `Codolio returned HTTP ${res.status}. Could not read platform IDs from this Codolio link.`;
      return result;
    }

    if (!res.ok) {
      let apiMsg = '';
      try {
        const errJson = await res.json();
        apiMsg = errJson?.status?.error || errJson?.error || errJson?.message || '';
        const errCode = errJson?.status?.code;
        if (errCode === 404 || /not found/i.test(apiMsg)) {
          result.status = 'not_found';
          result.missingPlatforms = ['leetcode', 'codechef', 'codeforces', 'atcoder'];
          result.note = `Codolio returned "${apiMsg || 'User not found'}" for "${codolioKey}".`;
          return result;
        }
      } catch {
        // ignore non-json error body
      }
      result.status = 'unavailable';
      result.missingPlatforms = ['leetcode', 'codechef', 'codeforces', 'atcoder'];
      result.note = `Codolio lookup returned HTTP ${res.status}${apiMsg ? ` (${apiMsg})` : ''}.`;
      return result;
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('json')) {
      result.status = 'blocked';
      result.missingPlatforms = ['leetcode', 'codechef', 'codeforces', 'atcoder'];
      result.note = 'Codolio did not return JSON. Could not extract platform IDs.';
      return result;
    }

    const payload = await res.json();
    const data = payload?.data || payload;

    const fullName = [data?.firstName, data?.secondName || data?.lastName].filter(Boolean).join(' ').trim();
    result.displayName = fullName || data?.profileName || data?.name || data?.username || null;

    const profilesList =
      data?.platformProfiles?.platformProfiles ||
      data?.platformProfiles?.platformProfileMetrics ||
      data?.platformProfiles?.platformProfileList ||
      data?.platformProfileMetrics ||
      data?.profiles ||
      [];

    let totalRef = 0;
    let foundAnyRefCount = false;

    if (Array.isArray(profilesList)) {
      for (const item of profilesList) {
        const plat = String(item?.platform || item?.platformName || '').toLowerCase();
        const rawHandle =
          item?.userStats?.handle ||
          item?.handle ||
          item?.username ||
          item?.profileUrl ||
          item?.url ||
          null;

        const count =
          item?.totalQuestionStats?.totalQuestionCounts ??
          item?.totalQuestions ??
          item?.problemsSolved ??
          null;
        if (typeof count === 'number' && Number.isFinite(count)) {
          totalRef += count;
          foundAnyRefCount = true;
        }

        if (plat.includes('leetcode') && !result.handles.leetcode) {
          result.handles.leetcode = normalizePlatformHandle(rawHandle, 'leetcode');
        } else if (plat.includes('codechef') && !result.handles.codechef) {
          result.handles.codechef = normalizePlatformHandle(rawHandle, 'codechef');
        } else if (plat.includes('codeforces') && !result.handles.codeforces) {
          result.handles.codeforces = normalizePlatformHandle(rawHandle, 'codeforces');
        } else if (plat.includes('atcoder') && !result.handles.atcoder) {
          result.handles.atcoder = normalizePlatformHandle(rawHandle, 'atcoder');
        }
      }
    }

    const directMap = data?.handles || data?.socialLinks || data?.platformHandles || {};
    if (directMap && typeof directMap === 'object') {
      for (const p of ['leetcode', 'codechef', 'codeforces', 'atcoder']) {
        if (!result.handles[p] && directMap[p]) {
          result.handles[p] = normalizePlatformHandle(directMap[p], p);
        }
      }
    }

    if (typeof data?.totalQuestions === 'number') {
      result.totalQuestionsRef = data.totalQuestions;
    } else if (foundAnyRefCount) {
      result.totalQuestionsRef = totalRef;
    }

    const labels = {
      leetcode: 'LeetCode',
      codechef: 'CodeChef',
      codeforces: 'Codeforces',
      atcoder: 'AtCoder',
    };
    const found = [];
    for (const p of ['leetcode', 'codechef', 'codeforces', 'atcoder']) {
      if (result.handles[p]) found.push(labels[p]);
      else result.missingPlatforms.push(p);
    }

    if (found.length === 4) {
      result.status = 'resolved';
      result.note = 'Resolved LeetCode, CodeChef, Codeforces, and AtCoder IDs from Codolio link.';
    } else if (found.length > 0) {
      result.status = 'partial';
      const missingNames = result.missingPlatforms.map((p) => labels[p]).join(', ');
      result.note = `Found ${found.join(', ')}. Missing in Codolio link: ${missingNames}.`;
    } else {
      result.status = 'unavailable';
      result.note = 'No LeetCode, CodeChef, Codeforces, or AtCoder IDs found in this Codolio link.';
    }

    return result;
  } catch (err) {
    const isAbort = err?.name === 'AbortError';
    result.status = 'unavailable';
    result.missingPlatforms = ['leetcode', 'codechef', 'codeforces', 'atcoder'];
    result.note = isAbort
      ? 'Codolio lookup timed out. Could not verify platform IDs.'
      : `Could not reach Codolio (${err?.message || 'network error'}).`;
    return result;
  }
}
