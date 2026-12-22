import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { transaction } from '../db.mjs';
import { readCatalog, findGame } from '../catalog.mjs';
import { ApiError, assertId, digest, equal, json, readJson, safeString, secret, uid } from '../security.mjs';
import { ensureMobileSchema } from './schema.mjs';
import { createSocial } from '../social/routes.mjs';
import { providerForUser } from '../sso/index.mjs';
import {
  DUMMY_HASH,
  DUMMY_SALT,
  LOCK_DURATION_MS,
  MAX_FAILED_ATTEMPTS,
  hashPassword,
  normalizeDisplayName,
  normalizeEmail,
  validateNewPassword,
  verifyPassword
} from '../sso/email.mjs';
import {
  canPlayAgeRating,
  classifyAgeTier,
  evaluateMobileCapabilities,
  normalizeAgeRating
} from './age-gate.mjs';

const ACCESS_TTL_MS = 15 * 60 * 1000; // 15 minutes
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const PARENTAL_CONSENT_TTL_MS = 10 * 60 * 1000; // 10 minutes
const PARENTAL_CONSENT_MAX_ATTEMPTS = 5;

function b64url(input) {
  return Buffer.from(input).toString('base64url');
}

function signJwt(payload, hmacSecret) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const sig = createHmac('sha256', hmacSecret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyJwt(token, hmacSecret, nowMs) {
  if (typeof token !== 'string' || token.length > 4096) throw new ApiError(401, 'MOBILE_TOKEN_INVALID');
  const parts = token.split('.');
  if (parts.length !== 3) throw new ApiError(401, 'MOBILE_TOKEN_INVALID');
  const expected = createHmac('sha256', hmacSecret).update(`${parts[0]}.${parts[1]}`).digest('base64url');
  if (!equal(parts[2], expected)) throw new ApiError(401, 'MOBILE_TOKEN_INVALID');
  let payload;
  try {
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    throw new ApiError(401, 'MOBILE_TOKEN_INVALID');
  }
  if (!payload || typeof payload.sub !== 'string' || !Number.isFinite(payload.exp) || payload.exp <= Math.floor(nowMs / 1000)) {
    throw new ApiError(401, 'MOBILE_TOKEN_EXPIRED');
  }
  return payload;
}

export function createMobile({ config, db, rootDir, catalogOptions = null, now, rate, audit, google, sso = null, fetchImpl = globalThis.fetch, ugcPublish = null, ugcMultiplayer = null, verifyMobileGoogleToken, verifyMobileNaverToken, env = process.env }) {
  const mobileConfig = config.mobile || {};
  const enabled = mobileConfig.enabled === true;
  if (!enabled) {
    return { enabled: false, async publicRoute() { return false; } };
  }

  ensureMobileSchema(db);
  const effectiveCatalogOptions = catalogOptions && Object.keys(catalogOptions).length
    ? catalogOptions
    : (config?._catalogOptions || {});
  const jwtSecret = mobileConfig.jwtSecret || env.PLAYHUB_MOBILE_JWT_SECRET || secret();
  const parentalChallenges = new Map();

  function setNativeHeaders(res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
  }

  function rejectBrowserOrigin(req) {
    if (req.headers.origin) throw new ApiError(403, 'MOBILE_ORIGIN_FORBIDDEN');
  }

  function bearerPayload(req, required = true) {
    const auth = req.headers.authorization || '';
    if (!auth) {
      if (required) throw new ApiError(401, 'MOBILE_AUTH_REQUIRED');
      return null;
    }
    const match = auth.match(/^Bearer\s+([^\s]+)$/i);
    if (!match) throw new ApiError(401, 'MOBILE_AUTH_REQUIRED');
    const stamp = now();
    const payload = verifyJwt(match[1], jwtSecret, stamp);
    if (typeof payload.fam !== 'string' || !payload.fam) {
      throw new ApiError(401, 'MOBILE_TOKEN_INVALID');
    }
    const activeFamily = db
      .prepare('SELECT 1 FROM mobile_tokens WHERE principal_id=? AND family_id=? AND revoked_at IS NULL AND expires_at>? LIMIT 1')
      .get(payload.sub, payload.fam, stamp);
    if (!activeFamily) {
      throw new ApiError(401, 'MOBILE_SESSION_REVOKED');
    }
    const user = db.prepare('SELECT id, kind, display_name FROM users WHERE id=?').get(payload.sub);
    if (!user) throw new ApiError(401, 'MOBILE_TOKEN_INVALID');
    return { user, familyId: payload.fam };
  }

  function issueTokenPair(principalId, existingFamilyId = null, rotatedFrom = null) {
    const stamp = now();
    const familyId = existingFamilyId || uid();
    const refreshToken = `phr_${secret()}`;
    const refreshHash = digest(refreshToken);
    db.prepare(
      'INSERT INTO mobile_tokens(id_hash,principal_id,family_id,rotated_from,revoked_at,expires_at,created_at) VALUES(?,?,?,?,NULL,?,?)'
    ).run(refreshHash, principalId, familyId, rotatedFrom, stamp + REFRESH_TTL_MS, stamp);

    const accessToken = signJwt(
      {
        sub: principalId,
        fam: familyId,
        iat: Math.floor(stamp / 1000),
        exp: Math.floor((stamp + ACCESS_TTL_MS) / 1000)
      },
      jwtSecret
    );
    return {
      accessToken,
      refreshToken,
      expiresInSec: Math.floor(ACCESS_TTL_MS / 1000)
    };
  }

  function getCompliance(principalId) {
    const row = principalId
      ? db.prepare('SELECT * FROM user_age_compliance WHERE principal_id=?').get(principalId)
      : null;
    if (!row) {
      return {
        completed: false,
        regionCode: 'KR',
        ageTier: 'UNKNOWN',
        parentalConsentStatus: 'not_required'
      };
    }
    return {
      completed: row.age_tier !== 'UNKNOWN',
      regionCode: row.region_code,
      ageTier: row.age_tier,
      parentalConsentStatus: row.parental_consent_status
    };
  }

  function buildProfileResponse(user) {
    const isGuest = user.kind !== 'registered';
    const compliance = getCompliance(user.id);
    const pendingMerge = db
      .prepare("SELECT id, source_user FROM merge_requests WHERE target_user=? AND status='pending' AND expires_at>? ORDER BY expires_at DESC LIMIT 1")
      .get(user.id, now());
    const authProvider = isGuest ? 'guest' : (providerForUser(db, user.id) || 'registered');
    return {
      principalId: user.id,
      kind: user.kind,
      isGuest,
      authProvider,
      displayName: user.display_name || (isGuest ? '게스트 플레이어' : 'PlayHub 유저'),
      handle: `@${isGuest ? 'guest' : 'player'}#${user.id.replace(/-/g, '').slice(-4)}`,
      ageCompliance: compliance,
      capabilities: evaluateMobileCapabilities(compliance.ageTier, isGuest, compliance.parentalConsentStatus),
      pendingMerge: pendingMerge ? { id: pendingMerge.id } : null
    };
  }

  function gameAgeRating(game) {
    if (game.ageRating) return normalizeAgeRating(game.ageRating);
    if ((game.tags || []).includes('18+')) return '18+';
    if ((game.tags || []).includes('15+')) return '15+';
    if ((game.tags || []).includes('12+')) return '12+';
    return 'ALL';
  }

  function parseSemver(raw) {
    const m = String(raw || '').trim().match(/^(\d+)\.(\d+)(?:\.(\d+))?/);
    if (!m) return null;
    return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3] || 0) };
  }

  function checkVersionCompatibility({ runtime, requiredEngineVersion, minAppVersionCode, clientEngineVersion, clientAppVersionCode }) {
    if (Number.isFinite(clientAppVersionCode) && minAppVersionCode > clientAppVersionCode) {
      return {
        compatible: false,
        reason: 'APP_UPDATE_REQUIRED',
        message: `Play Hub 앱 업데이트가 필요합니다 (요구 버전코드 ${minAppVersionCode}, 현재 ${clientAppVersionCode}).`
      };
    }
    if (runtime === 'godot-pck' && requiredEngineVersion && clientEngineVersion) {
      const reqVer = parseSemver(requiredEngineVersion);
      const curVer = parseSemver(clientEngineVersion);
      if (reqVer && curVer) {
        if (reqVer.major !== curVer.major) {
          return {
            compatible: false,
            reason: 'ENGINE_MAJOR_MISMATCH',
            message: `엔진 메이저 버전이 호환되지 않습니다 (게임 요구 Godot ${requiredEngineVersion}, 앱 내장 ${clientEngineVersion}).`
          };
        }
        if (reqVer.minor > curVer.minor || (reqVer.minor === curVer.minor && reqVer.patch > curVer.patch)) {
          return {
            compatible: false,
            reason: 'ENGINE_UPDATE_REQUIRED',
            message: `상위 Godot 엔진이 필요합니다 (게임 요구 ${requiredEngineVersion}, 앱 내장 ${clientEngineVersion}). 앱을 업데이트해 주세요.`
          };
        }
      }
    }
    return { compatible: true, reason: null, message: null };
  }

  function readGameAndroidMeta(gameOrId) {
    const game = typeof gameOrId === 'object' && gameOrId ? gameOrId : null;
    const gameId = game ? game.id : String(gameOrId || '');
    if (game?.source === 'ugc' && game.hostSlug && game.activeReleaseId && ugcPublish?.storage) {
      const resolvedPck = ugcPublish.storage.resolveAssetPath(game.hostSlug, game.activeReleaseId, 'index.pck');
      if (resolvedPck?.filePath && existsSync(resolvedPck.filePath)) {
        const pckBytes = statSync(resolvedPck.filePath).size;
        const pckUrl = typeof game.entryUrl === 'string' && game.entryUrl.includes('/')
          ? game.entryUrl.replace(/\/[^/?#]*(?:[?#].*)?$/, '/index.pck')
          : `/play-ugc/${game.hostSlug}/${game.activeReleaseId}/index.pck`;
        return {
          runtime: 'godot-pck',
          requiredEngineVersion: '4.7.2',
          minAppVersionCode: 1,
          pckUrl,
          pckBytes
        };
      }
    }
    const manifestPath = resolve(rootDir, 'games', gameId, 'game.manifest.json');
    let manifestAndroid = null;
    try {
      if (existsSync(manifestPath)) {
        const parsed = JSON.parse(readFileSync(manifestPath, 'utf8'));
        manifestAndroid = parsed?.android || null;
      }
    } catch {}
    const pckCandidates = [
      resolve(rootDir, 'games', gameId, 'index.pck'),
      resolve(rootDir, 'games', gameId, 'Web', 'index.pck')
    ];
    const pckDiskPath = pckCandidates.find(p => existsSync(p)) || null;
    if (game?.source === 'live-release') {
      const liveOverlay = typeof effectiveCatalogOptions?.getLiveOverlay === 'function'
        ? effectiveCatalogOptions.getLiveOverlay()
        : (effectiveCatalogOptions?.liveOverlay || null);
      const liveAndroid = liveOverlay?.games?.[gameId]?.manifest?.android || null;
      const hasPck = liveAndroid?.runtime === 'godot-pck' || Boolean(pckDiskPath) || manifestAndroid?.runtime === 'godot-pck';
      const livePckUrl = typeof game.entryUrl === 'string' && game.entryUrl.includes('/')
        ? game.entryUrl.replace(/\/[^/?#]*(?:[?#].*)?$/, '/index.pck')
        : null;
      const pckBytes = Number(liveAndroid?.bundle?.bytes)
        || (pckDiskPath ? statSync(pckDiskPath).size : (Number(manifestAndroid?.bundle?.bytes) || 0));
      return {
        runtime: hasPck ? 'godot-pck' : 'web',
        requiredEngineVersion: hasPck ? (liveAndroid?.engineVersion || manifestAndroid?.engineVersion || '4.7.2') : null,
        minAppVersionCode: Number(liveAndroid?.minAppVersionCode || manifestAndroid?.minAppVersionCode) || 1,
        pckUrl: hasPck ? (liveAndroid?.bundle?.url || livePckUrl || manifestAndroid?.bundle?.url || `/games/${gameId}/index.pck`) : null,
        pckBytes
      };
    }
    const hasPck = Boolean(pckDiskPath) || manifestAndroid?.runtime === 'godot-pck';
    const pckBytes = pckDiskPath ? statSync(pckDiskPath).size : (Number(manifestAndroid?.bundle?.bytes) || 0);
    return {
      runtime: hasPck ? 'godot-pck' : 'web',
      requiredEngineVersion: hasPck ? (manifestAndroid?.engineVersion || '4.7.2') : null,
      minAppVersionCode: Number(manifestAndroid?.minAppVersionCode) || 1,
      pckUrl: hasPck ? (manifestAndroid?.bundle?.url || `/games/${gameId}/index.pck`) : null,
      pckBytes
    };
  }

  function enrichMobileGame(game, compliance, clientVersions = {}) {
    const rating = gameAgeRating(game);
    const meta = readGameAndroidMeta(game);
    const compat = checkVersionCompatibility({
      runtime: meta.runtime,
      requiredEngineVersion: meta.requiredEngineVersion,
      minAppVersionCode: meta.minAppVersionCode,
      clientEngineVersion: clientVersions.engineVersion,
      clientAppVersionCode: clientVersions.appVersionCode
    });
    const deployMode = game.deployMode || 'singleplay';
    const multiplayer = ugcMultiplayer?.descriptorForGame ? ugcMultiplayer.descriptorForGame(game) : null;
    return {
      id: game.id,
      title: game.title,
      description: game.description,
      genre: game.genre,
      tags: game.tags,
      controls: game.controls,
      orientation: game.orientation,
      coverUrl: game.coverUrl,
      entryUrl: game.entryUrl,
      buildId: game.buildId,
      saveSchemaVersion: game.saveSchemaVersion,
      source: game.source || 'static',
      deployMode,
      multiplayer,
      ageRating: rating,
      allowed: canPlayAgeRating(compliance.ageTier, rating, compliance.parentalConsentStatus),
      runtime: meta.runtime,
      compatibility: compat,
      android: meta.runtime === 'godot-pck'
        ? {
            engineVersion: meta.requiredEngineVersion,
            minAppVersionCode: meta.minAppVersionCode,
            pckUrl: meta.pckUrl,
            pckBytes: meta.pckBytes
          }
        : { minAppVersionCode: meta.minAppVersionCode }
    };
  }

  const social = createSocial({
    db,
    rootDir,
    catalogOptions: effectiveCatalogOptions,
    now,
    rate,
    audit,
    bearerPayload,
    ensureCompliance: getCompliance,
    rejectBrowserOrigin,
    config
  });

  async function publicRoute(req, res, url) {
    const path = url.pathname;
    if (!path.startsWith('/api/mobile/')) return false;
    setNativeHeaders(res);

    if (path.startsWith('/api/mobile/social/')) {
      if (await social.route(req, res, url)) return true;
    }

    function carryOverGuestUpgrade(existingBearer, userId, stamp) {
      if (!existingBearer || existingBearer.user.kind !== 'guest' || existingBearer.user.id === userId) return;
      const guestSaveCount = db.prepare('SELECT COUNT(*) AS n FROM save_slots WHERE principal_id=?').get(existingBearer.user.id).n;
      if (guestSaveCount > 0) {
        db.prepare(
          "INSERT INTO merge_requests(id,source_user,target_user,source_subject,target_subject,status,expires_at,result_json) VALUES(?,?,?,?,?,'pending',?,NULL)"
        ).run(uid(), existingBearer.user.id, userId, `m:${existingBearer.user.id}`, `m:${userId}`, stamp + 7 * 86400000);
      }
      const guestComp = db.prepare('SELECT * FROM user_age_compliance WHERE principal_id=?').get(existingBearer.user.id);
      const targetComp = db.prepare('SELECT * FROM user_age_compliance WHERE principal_id=?').get(userId);
      if (guestComp && !targetComp) {
        db.prepare(
          'INSERT INTO user_age_compliance(principal_id,region_code,age_tier,parental_consent_status,parental_consent_at,kyc_verified_at,updated_at) VALUES(?,?,?,?,?,?,?)'
        ).run(userId, guestComp.region_code, guestComp.age_tier, guestComp.parental_consent_status, guestComp.parental_consent_at, guestComp.kyc_verified_at, stamp);
      }
    }

    // 0. Discover available cross-platform auth providers (Email, Google, Naver, Guest)
    if (path === '/api/mobile/auth/providers' && req.method === 'GET') {
      rejectBrowserOrigin(req);
      json(res, 200, {
        providers: {
          email: config.auth?.emailEnabled !== false,
          google: Boolean(google?.enabled || verifyMobileGoogleToken),
          naver: Boolean(sso?.naver?.enabled || verifyMobileNaverToken || (config.naver?.clientId && config.naver?.clientSecret)),
          guest: true
        }
      });
      return true;
    }

    // 1. Guest immediate login (no Google required)
    if (path === '/api/mobile/auth/guest' && req.method === 'POST') {
      rejectBrowserOrigin(req);
      rate(`mobile:guest:${req.socket.remoteAddress}`, 60, 60000);
      const userId = uid();
      const stamp = now();
      let tokens;
      transaction(db, () => {
        db.prepare('INSERT INTO users(id,kind,display_name,created_at) VALUES(?,?,?,?)').run(userId, 'guest', null, stamp);
        tokens = issueTokenPair(userId);
      });
      const user = db.prepare('SELECT id, kind, display_name FROM users WHERE id=?').get(userId);
      json(res, 201, { ...tokens, profile: buildProfileResponse(user) });
      return true;
    }

    // 2. Google Credential Manager mobile login + optional Guest merge handoff
    if (path === '/api/mobile/auth/google' && req.method === 'POST') {
      rejectBrowserOrigin(req);
      rate(`mobile:google:${req.socket.remoteAddress}`, 30, 60000);
      const body = await readJson(req, 16384);
      if (!safeString(body.idToken, 32768)) throw new ApiError(422, 'GOOGLE_TOKEN_REQUIRED');
      const existingBearer = bearerPayload(req, false);

      let claims;
      if (verifyMobileGoogleToken) {
        claims = await verifyMobileGoogleToken(body.idToken, body.nonce || null);
      } else if (google?.verifyIdToken) {
        claims = await google.verifyIdToken(body.idToken, body.nonce || '');
      } else {
        throw new ApiError(503, 'GOOGLE_MOBILE_AUTH_UNAVAILABLE');
      }
      if (!claims || typeof claims.sub !== 'string' || !claims.sub) throw new ApiError(401, 'GOOGLE_TOKEN_INVALID');

      const stamp = now();
      let userId;
      let tokens;
      transaction(db, () => {
        const identity = db.prepare("SELECT user_id FROM identities WHERE provider='google' AND subject=?").get(claims.sub);
        if (identity) {
          userId = identity.user_id;
          if (claims.name) {
            db.prepare('UPDATE users SET display_name=COALESCE(?, display_name) WHERE id=?').run(String(claims.name).slice(0, 80), userId);
          }
        } else {
          userId = uid();
          db.prepare('INSERT INTO users(id,kind,display_name,created_at) VALUES(?,?,?,?)').run(
            userId,
            'registered',
            claims.name ? String(claims.name).slice(0, 80) : 'PlayHub Player',
            stamp
          );
          db.prepare("INSERT INTO identities(provider,subject,user_id) VALUES('google',?,?)").run(claims.sub, userId);
        }
        if (claims.email_verified === true && typeof claims.email === 'string') {
          const verifiedEmail = claims.email.trim().toLowerCase();
          if (verifiedEmail.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(verifiedEmail)) {
            db.prepare('DELETE FROM identities WHERE provider=? AND user_id=? AND subject!=?').run('google_email', userId, verifiedEmail);
            db.prepare('INSERT OR REPLACE INTO identities(provider,subject,user_id) VALUES(?,?,?)').run('google_email', verifiedEmail, userId);
          }
        }

        // Preserve existing guest saves via merge_requests when upgrading from a Guest mobile session
        if (existingBearer && existingBearer.user.kind === 'guest' && existingBearer.user.id !== userId) {
          const guestSaveCount = db.prepare('SELECT COUNT(*) AS n FROM save_slots WHERE principal_id=?').get(existingBearer.user.id).n;
          if (guestSaveCount > 0) {
            db.prepare(
              "INSERT INTO merge_requests(id,source_user,target_user,source_subject,target_subject,status,expires_at,result_json) VALUES(?,?,?,?,?,'pending',?,NULL)"
            ).run(uid(), existingBearer.user.id, userId, `m:${existingBearer.user.id}`, `m:${userId}`, stamp + 7 * 86400000);
          }
          // Carry forward stricter child compliance if guest was marked CHILD_PROTECTED
          const guestComp = db.prepare('SELECT * FROM user_age_compliance WHERE principal_id=?').get(existingBearer.user.id);
          const targetComp = db.prepare('SELECT * FROM user_age_compliance WHERE principal_id=?').get(userId);
          if (guestComp && !targetComp) {
            db.prepare(
              'INSERT INTO user_age_compliance(principal_id,region_code,age_tier,parental_consent_status,parental_consent_at,kyc_verified_at,updated_at) VALUES(?,?,?,?,?,?,?)'
            ).run(userId, guestComp.region_code, guestComp.age_tier, guestComp.parental_consent_status, guestComp.parental_consent_at, guestComp.kyc_verified_at, stamp);
          }
        }
        tokens = issueTokenPair(userId);
      });

      const user = db.prepare('SELECT id, kind, display_name FROM users WHERE id=?').get(userId);
      json(res, 200, { ...tokens, profile: buildProfileResponse(user) });
      return true;
    }

    // 2b. Mobile/Native Email Registration + optional Guest merge handoff
    if (path === '/api/mobile/auth/email/register' && req.method === 'POST') {
      rejectBrowserOrigin(req);
      if (config.auth?.emailEnabled === false) throw new ApiError(503, 'EMAIL_AUTH_DISABLED', '이메일 로그인 기능이 비활성화되어 있습니다.');
      rate(`mobile:email-register:${req.socket.remoteAddress}`, 10, 60000);
      const body = await readJson(req, 8192);
      const email = normalizeEmail(body.email);
      if (!email) throw new ApiError(422, 'EMAIL_INVALID', '올바른 이메일 주소를 입력해 주세요.');
      const password = validateNewPassword(body.password);
      const displayName = normalizeDisplayName(body.displayName, email);
      const existingBearer = bearerPayload(req, false);

      const duplicate = db.prepare('SELECT user_id FROM email_credentials WHERE email=?').get(email);
      if (duplicate) throw new ApiError(409, 'EMAIL_ALREADY_REGISTERED', '이미 가입된 이메일 주소입니다.');

      const { salt, passwordHash } = await hashPassword(password);
      const stamp = now();
      const userId = uid();
      let tokens;
      transaction(db, () => {
        if (db.prepare('SELECT user_id FROM email_credentials WHERE email=?').get(email)) {
          throw new ApiError(409, 'EMAIL_ALREADY_REGISTERED', '이미 가입된 이메일 주소입니다.');
        }
        db.prepare('INSERT INTO users(id,kind,display_name,created_at) VALUES(?,?,?,?)').run(userId, 'registered', displayName, stamp);
        db.prepare("INSERT INTO identities(provider,subject,user_id) VALUES('email',?,?)").run(email, userId);
        db.prepare(
          'INSERT INTO email_credentials(user_id,email,password_hash,salt,failed_attempts,locked_until,created_at,updated_at) VALUES(?,?,?,?,0,NULL,?,?)'
        ).run(userId, email, passwordHash, salt, stamp, stamp);
        carryOverGuestUpgrade(existingBearer, userId, stamp);
        audit('mobile_email_register', userId, { provider: 'email' });
        tokens = issueTokenPair(userId);
      });
      const user = db.prepare('SELECT id, kind, display_name FROM users WHERE id=?').get(userId);
      json(res, 201, { ...tokens, profile: buildProfileResponse(user) });
      return true;
    }

    // 2c. Mobile/Native Email Login + optional Guest merge handoff
    if (path === '/api/mobile/auth/email/login' && req.method === 'POST') {
      rejectBrowserOrigin(req);
      if (config.auth?.emailEnabled === false) throw new ApiError(503, 'EMAIL_AUTH_DISABLED', '이메일 로그인 기능이 비활성화되어 있습니다.');
      rate(`mobile:email-login:${req.socket.remoteAddress}`, 20, 60000);
      const body = await readJson(req, 8192);
      const email = normalizeEmail(body.email);
      const password = typeof body.password === 'string' ? body.password : '';
      if (!email || !password || password.length > 1024) {
        throw new ApiError(401, 'EMAIL_CREDENTIALS_INVALID', '이메일 또는 비밀번호가 올바르지 않습니다.');
      }
      const existingBearer = bearerPayload(req, false);
      const stamp = now();
      const cred = db.prepare('SELECT * FROM email_credentials WHERE email=?').get(email);
      if (!cred) {
        await verifyPassword(password, DUMMY_SALT, DUMMY_HASH);
        audit('mobile_email_login_failed', null, { reason: 'not_found' });
        throw new ApiError(401, 'EMAIL_CREDENTIALS_INVALID', '이메일 또는 비밀번호가 올바르지 않습니다.');
      }
      if (cred.locked_until && cred.locked_until > stamp) {
        const waitSeconds = Math.ceil((cred.locked_until - stamp) / 1000);
        throw new ApiError(429, 'EMAIL_ACCOUNT_LOCKED', `로그인 시도가 너무 많습니다. ${waitSeconds}초 후 다시 시도해 주세요.`);
      }
      const valid = await verifyPassword(password, cred.salt, cred.password_hash);
      if (!valid) {
        const attempts = (cred.failed_attempts || 0) + 1;
        const lockedUntil = attempts >= MAX_FAILED_ATTEMPTS ? stamp + LOCK_DURATION_MS : null;
        db.prepare('UPDATE email_credentials SET failed_attempts=?,locked_until=?,updated_at=? WHERE user_id=?')
          .run(attempts >= MAX_FAILED_ATTEMPTS ? 0 : attempts, lockedUntil, stamp, cred.user_id);
        audit('mobile_email_login_failed', cred.user_id, { locked: Boolean(lockedUntil) });
        if (lockedUntil) throw new ApiError(429, 'EMAIL_ACCOUNT_LOCKED', '로그인 실패가 누적되어 5분간 계정이 잠겼습니다.');
        throw new ApiError(401, 'EMAIL_CREDENTIALS_INVALID', '이메일 또는 비밀번호가 올바르지 않습니다.');
      }
      let tokens;
      transaction(db, () => {
        db.prepare('UPDATE email_credentials SET failed_attempts=0,locked_until=NULL,updated_at=? WHERE user_id=?').run(stamp, cred.user_id);
        carryOverGuestUpgrade(existingBearer, cred.user_id, stamp);
        audit('mobile_email_login', cred.user_id, { provider: 'email' });
        tokens = issueTokenPair(cred.user_id);
      });
      const user = db.prepare('SELECT id, kind, display_name FROM users WHERE id=?').get(cred.user_id);
      json(res, 200, { ...tokens, profile: buildProfileResponse(user) });
      return true;
    }

    // 2d. Mobile/Native Naver OAuth Login (SDK accessToken or auth code) + optional Guest merge handoff
    if (path === '/api/mobile/auth/naver' && req.method === 'POST') {
      rejectBrowserOrigin(req);
      rate(`mobile:naver:${req.socket.remoteAddress}`, 30, 60000);
      const body = await readJson(req, 16384);
      const existingBearer = bearerPayload(req, false);

      let profileInfo;
      if (verifyMobileNaverToken) {
        if (!safeString(body.accessToken, 4096) && !safeString(body.code, 4096)) {
          throw new ApiError(422, 'NAVER_TOKEN_REQUIRED');
        }
        profileInfo = await verifyMobileNaverToken(body);
      } else {
        let accessToken = safeString(body.accessToken, 4096) ? body.accessToken.trim() : '';
        if (!accessToken && safeString(body.code, 4096)) {
          const naverCfg = config.naver || {};
          if (!naverCfg.clientId || !naverCfg.clientSecret) {
            throw new ApiError(503, 'NAVER_MOBILE_AUTH_UNAVAILABLE');
          }
          try {
            const tokenRes = await fetchImpl('https://nid.naver.com/oauth2.0/token', {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({
                grant_type: 'authorization_code',
                client_id: naverCfg.clientId,
                client_secret: naverCfg.clientSecret,
                code: body.code,
                state: typeof body.state === 'string' ? body.state : ''
              }),
              signal: AbortSignal.timeout(10000)
            });
            const tokenJson = tokenRes.ok ? await tokenRes.json() : null;
            accessToken = typeof tokenJson?.access_token === 'string' ? tokenJson.access_token : '';
          } catch {
            throw new ApiError(502, 'NAVER_EXCHANGE_FAILED');
          }
          if (!accessToken) throw new ApiError(502, 'NAVER_EXCHANGE_FAILED');
        }
        if (!accessToken) throw new ApiError(422, 'NAVER_TOKEN_REQUIRED');
        let me;
        try {
          const meRes = await fetchImpl('https://openapi.naver.com/v1/nid/me', {
            method: 'GET',
            headers: { Authorization: `Bearer ${accessToken}` },
            signal: AbortSignal.timeout(10000)
          });
          me = meRes.ok ? await meRes.json() : null;
        } catch {
          throw new ApiError(502, 'NAVER_PROFILE_FAILED');
        }
        if (!me || me.resultcode !== '00' || !me.response || typeof me.response !== 'object') {
          throw new ApiError(401, 'NAVER_TOKEN_INVALID');
        }
        profileInfo = {
          sub: typeof me.response.id === 'string' ? me.response.id.trim() : '',
          name: (typeof me.response.nickname === 'string' && me.response.nickname.trim())
            || (typeof me.response.name === 'string' && me.response.name.trim())
            || '네이버 사용자'
        };
      }
      if (!profileInfo || typeof profileInfo.sub !== 'string' || !profileInfo.sub || profileInfo.sub.length > 255) {
        throw new ApiError(401, 'NAVER_TOKEN_INVALID');
      }
      const displayName = String(profileInfo.name || '네이버 사용자').replace(/[\x00-\x1f\x7f]/g, '').slice(0, 80) || '네이버 사용자';
      const stamp = now();
      let userId;
      let tokens;
      transaction(db, () => {
        const identity = db.prepare("SELECT user_id FROM identities WHERE provider='naver' AND subject=?").get(profileInfo.sub);
        if (identity) {
          userId = identity.user_id;
        } else {
          userId = uid();
          db.prepare('INSERT INTO users(id,kind,display_name,created_at) VALUES(?,?,?,?)').run(userId, 'registered', displayName, stamp);
          db.prepare("INSERT INTO identities(provider,subject,user_id) VALUES('naver',?,?)").run(profileInfo.sub, userId);
        }
        carryOverGuestUpgrade(existingBearer, userId, stamp);
        audit('mobile_naver_login', userId, { provider: 'naver' });
        tokens = issueTokenPair(userId);
      });
      const user = db.prepare('SELECT id, kind, display_name FROM users WHERE id=?').get(userId);
      json(res, 200, { ...tokens, profile: buildProfileResponse(user) });
      return true;
    }

    // 3. Rotating Refresh Token with reuse detection
    if (path === '/api/mobile/auth/refresh' && req.method === 'POST') {
      rejectBrowserOrigin(req);
      rate(`mobile:refresh:${req.socket.remoteAddress}`, 30, 60000);
      const body = await readJson(req, 4096);
      if (!safeString(body.refreshToken, 256)) throw new ApiError(400, 'REFRESH_TOKEN_REQUIRED');
      const tokenHash = digest(body.refreshToken);
      const row = db.prepare('SELECT * FROM mobile_tokens WHERE id_hash=?').get(tokenHash);
      const stamp = now();
      if (!row || row.expires_at <= stamp) throw new ApiError(401, 'REFRESH_TOKEN_INVALID');

      if (row.revoked_at !== null) {
        // Reuse of an already-rotated refresh token -> revoke entire token family immediately!
        db.prepare('UPDATE mobile_tokens SET revoked_at=COALESCE(revoked_at,?) WHERE family_id=?').run(stamp, row.family_id);
        audit('mobile_token_reuse_detected', row.principal_id, { familyId: row.family_id });
        throw new ApiError(401, 'TOKEN_REUSE_DETECTED');
      }

      let tokens;
      transaction(db, () => {
        const updated = db.prepare('UPDATE mobile_tokens SET revoked_at=? WHERE id_hash=? AND revoked_at IS NULL').run(stamp, tokenHash);
        if (updated.changes !== 1) throw new ApiError(401, 'TOKEN_REUSE_DETECTED');
        tokens = issueTokenPair(row.principal_id, row.family_id, tokenHash);
      });
      const user = db.prepare('SELECT id, kind, display_name FROM users WHERE id=?').get(row.principal_id);
      json(res, 200, { ...tokens, profile: buildProfileResponse(user) });
      return true;
    }

    // 4. Logout (revoke refresh family)
    if (path === '/api/mobile/auth/logout' && req.method === 'POST') {
      rejectBrowserOrigin(req);
      const auth = bearerPayload(req, true);
      db.prepare('UPDATE mobile_tokens SET revoked_at=COALESCE(revoked_at,?) WHERE family_id=?').run(now(), auth.familyId);
      json(res, 200, { ok: true });
      return true;
    }

    // 5. Current profile & capabilities
    if (path === '/api/mobile/me' && req.method === 'GET') {
      const auth = bearerPayload(req, true);
      json(res, 200, buildProfileResponse(auth.user));
      return true;
    }

    // 6. Neutral Age Gate submission (KR PIPA / COPPA / GDPR-K)
    if (path === '/api/mobile/age-gate' && req.method === 'POST') {
      rejectBrowserOrigin(req);
      const auth = bearerPayload(req, true);
      const body = await readJson(req, 4096);
      const regionCode = String(body.regionCode || 'KR').toUpperCase().slice(0, 8);
      if (!/^[A-Z]{2,8}$/.test(regionCode)) throw new ApiError(422, 'REGION_INVALID');
      const computedTier = classifyAgeTier(body.birthYear, body.birthMonth, now(), regionCode);

      const existing = db.prepare('SELECT * FROM user_age_compliance WHERE principal_id=?').get(auth.user.id);
      if (existing && existing.age_tier === 'CHILD_PROTECTED' && computedTier !== 'CHILD_PROTECTED' && !existing.kyc_verified_at) {
        throw new ApiError(403, 'AGE_TIER_LOCKED', '아동 보호 모드는 임의로 상향 변경할 수 없습니다.');
      }

      const consentStatus = computedTier === 'CHILD_PROTECTED'
        ? (existing?.parental_consent_status === 'verified' ? 'verified' : 'pending')
        : 'not_required';
      const stamp = now();
      db.prepare(
        `INSERT INTO user_age_compliance(principal_id,region_code,age_tier,parental_consent_status,parental_consent_at,kyc_verified_at,updated_at)
         VALUES(?,?,?,?,?,NULL,?)
         ON CONFLICT(principal_id) DO UPDATE SET
           region_code=excluded.region_code,
           age_tier=excluded.age_tier,
           parental_consent_status=excluded.parental_consent_status,
           updated_at=excluded.updated_at`
      ).run(auth.user.id, regionCode, computedTier, consentStatus, existing?.parental_consent_at || null, stamp);

      json(res, 200, buildProfileResponse(auth.user));
      return true;
    }

    // 7. Two-step Parental consent verification (for CHILD_PROTECTED)
    //    Step 1: Issue pending verification challenge + out-of-band short-lived code
    //    Step 2: Confirm challengeId + verificationCode to transition to 'verified'
    if (path === '/api/mobile/parental-consent' && req.method === 'POST') {
      rejectBrowserOrigin(req);
      const auth = bearerPayload(req, true);
      rate(`mobile:parental-consent:${auth.user.id}`, 10, 60000);
      rate(`mobile:parental-consent:ip:${req.socket.remoteAddress}`, 30, 60000);
      const body = await readJson(req, 4096);
      const existing = db.prepare('SELECT * FROM user_age_compliance WHERE principal_id=?').get(auth.user.id);
      if (!existing || existing.age_tier !== 'CHILD_PROTECTED') {
        throw new ApiError(409, 'PARENTAL_CONSENT_NOT_REQUIRED');
      }
      const stamp = now();
      const isVerifyStep =
        body.action === 'verify' ||
        body.challengeId !== undefined ||
        body.verificationCode !== undefined;

      if (isVerifyStep) {
        if (!safeString(body.challengeId, 128) || !safeString(body.verificationCode, 64)) {
          throw new ApiError(422, 'PARENTAL_CONSENT_CODE_REQUIRED');
        }
        const challenge = parentalChallenges.get(body.challengeId);
        if (!challenge || challenge.principalId !== auth.user.id) {
          throw new ApiError(403, 'PARENTAL_CONSENT_CHALLENGE_INVALID');
        }
        if (challenge.expiresAt <= stamp) {
          parentalChallenges.delete(body.challengeId);
          throw new ApiError(410, 'PARENTAL_CONSENT_CHALLENGE_EXPIRED');
        }
        challenge.attempts += 1;
        if (challenge.attempts > PARENTAL_CONSENT_MAX_ATTEMPTS) {
          parentalChallenges.delete(body.challengeId);
          throw new ApiError(429, 'PARENTAL_CONSENT_TOO_MANY_ATTEMPTS');
        }
        const candidateHash = digest(`${body.challengeId}:${body.verificationCode.trim()}`);
        if (!equal(candidateHash, challenge.codeHash)) {
          if (challenge.attempts >= PARENTAL_CONSENT_MAX_ATTEMPTS) {
            parentalChallenges.delete(body.challengeId);
          }
          throw new ApiError(403, 'PARENTAL_CONSENT_CODE_INVALID');
        }
        parentalChallenges.delete(body.challengeId);
        transaction(db, () => {
          db.prepare('INSERT INTO parental_consent_logs VALUES(?,?,?,?,?,?)').run(
            uid(),
            auth.user.id,
            challenge.guardianContactHash,
            challenge.method,
            'verified',
            stamp
          );
          db.prepare(
            "UPDATE user_age_compliance SET parental_consent_status='verified', parental_consent_at=?, updated_at=? WHERE principal_id=?"
          ).run(stamp, stamp, auth.user.id);
        });
        audit('mobile_parental_consent_verified', auth.user.id, { method: challenge.method, challengeId: body.challengeId });
        json(res, 200, buildProfileResponse(auth.user));
        return true;
      }

      if (!safeString(body.guardianContact, 200) || !['email', 'kyc_pass'].includes(body.method)) {
        throw new ApiError(422, 'PARENTAL_CONSENT_INVALID');
      }
      if (parentalChallenges.size > 1000) {
        for (const [k, v] of parentalChallenges) {
          if (v.expiresAt <= stamp) parentalChallenges.delete(k);
        }
      }
      const challengeId = uid();
      const verificationCode = randomBytes(6).toString('hex');
      const guardianContactHash = digest(body.guardianContact.trim().toLowerCase());
      const expiresAt = stamp + PARENTAL_CONSENT_TTL_MS;
      parentalChallenges.set(challengeId, {
        principalId: auth.user.id,
        guardianContactHash,
        method: body.method,
        codeHash: digest(`${challengeId}:${verificationCode}`),
        expiresAt,
        attempts: 0
      });
      db.prepare('INSERT INTO parental_consent_logs VALUES(?,?,?,?,?,?)').run(
        uid(),
        auth.user.id,
        guardianContactHash,
        body.method,
        'pending',
        stamp
      );
      if (typeof mobileConfig.onParentalConsentCode === 'function') {
        mobileConfig.onParentalConsentCode({
          challengeId,
          verificationCode,
          guardianContact: body.guardianContact.trim(),
          method: body.method,
          principalId: auth.user.id,
          expiresAt
        });
      }
      audit('mobile_parental_consent_requested', auth.user.id, { method: body.method, challengeId });
      const canExposeForTest = mobileConfig.exposeVerificationCodeForTest === true && config.secureCookies !== true;
      json(res, 202, {
        status: 'pending',
        verificationRequired: true,
        challengeId,
        method: body.method,
        expiresAt: new Date(expiresAt).toISOString(),
        profile: buildProfileResponse(auth.user),
        ...(canExposeForTest ? { verificationCode } : {})
      });
      return true;
    }

    // 8. Mobile Catalog (runtime-only, Forge excluded, ageRating & version compatibility annotated)
    if (path === '/api/mobile/catalog' && req.method === 'GET') {
      const auth = bearerPayload(req, false);
      const compliance = auth ? getCompliance(auth.user.id) : getCompliance(null);
      const clientVersions = {
        engineVersion: req.headers['x-playhub-engine-version'] || url.searchParams.get('engineVersion') || '4.7.2',
        appVersionCode: Number(req.headers['x-playhub-app-version-code'] || url.searchParams.get('appVersionCode') || 1)
      };
      const games = readCatalog(rootDir, db, effectiveCatalogOptions)
        .filter(g => g.enabled)
        .map(g => enrichMobileGame(g, compliance, clientVersions));
      json(res, 200, {
        forgeSupported: false,
        engineVersion: '4.7.2',
        ageCompliance: compliance,
        games
      });
      return true;
    }

    // 9. Mobile Play Session creation (Fail-Closed server-side ageRating + version compatibility check)
    if (path === '/api/mobile/play-sessions' && req.method === 'POST') {
      rejectBrowserOrigin(req);
      const auth = bearerPayload(req, true);
      const body = await readJson(req, 4096);
      const game = findGame(rootDir, db, assertId(body.gameId), true, effectiveCatalogOptions);
      const compliance = getCompliance(auth.user.id);
      const rating = normalizeAgeRating(gameAgeRating(game));
      if (!canPlayAgeRating(compliance.ageTier, rating, compliance.parentalConsentStatus)) {
        throw new ApiError(403, 'AGE_RATING_RESTRICTED', `연령 등급(${rating}) 제한으로 실행할 수 없습니다.`);
      }
      const meta = readGameAndroidMeta(game);
      const compat = checkVersionCompatibility({
        runtime: meta.runtime,
        requiredEngineVersion: meta.requiredEngineVersion,
        minAppVersionCode: meta.minAppVersionCode,
        clientEngineVersion: req.headers['x-playhub-engine-version'] || body.engineVersion || '4.7.2',
        clientAppVersionCode: Number(req.headers['x-playhub-app-version-code'] || body.appVersionCode || 1)
      });
      if (!compat.compatible) {
        throw new ApiError(409, compat.reason, compat.message, {
          requiredEngineVersion: meta.requiredEngineVersion,
          minAppVersionCode: meta.minAppVersionCode
        });
      }
      const id = uid();
      const stamp = now();
      db.prepare(
        'INSERT INTO play_sessions(id,session_hash,principal_id,subject_id,game_id,build_id,started_at,expires_at,traffic_type,qa_run_id) VALUES(?,?,?,?,?,?,?,?,?,?)'
      ).run(id, `mobile:${auth.familyId}`, auth.user.id, `m:${auth.user.id}`, game.id, game.buildId, stamp, stamp + 2 * 3600000, 'live', null);
      const deployMode = game.deployMode || 'singleplay';
      const baseMp = ugcMultiplayer?.descriptorForGame ? ugcMultiplayer.descriptorForGame(game) : null;
      let multiplayer = baseMp;
      if (baseMp && ugcMultiplayer?.issueMatchTicket) {
        try {
          const ticketInfo = ugcMultiplayer.issueMatchTicket({
            sub: auth.user.id,
            name: auth.user.display_name || 'MobilePlayer',
            platform: typeof body.platform === 'string' && body.platform ? body.platform : 'android',
            game,
            partyCode: typeof body.partyCode === 'string' ? body.partyCode : '',
            roomId: typeof body.roomId === 'string' ? body.roomId : ''
          });
          multiplayer = { ...baseMp, ...ticketInfo };
        } catch {}
      }
      json(res, 201, {
        id,
        gameId: game.id,
        buildId: game.buildId,
        runtime: meta.runtime,
        pckUrl: meta.pckUrl,
        deployMode,
        multiplayer,
        ageRating: rating,
        compatibility: compat,
        saveSchemaVersion: game.saveSchemaVersion
      });
      return true;
    }

    if (path === '/api/mobile/multiplayer/match' && req.method === 'POST') {
      const auth = bearerPayload(req, true);
      rate(`mobile:mpmatch:${auth.user.id}`, 60, 60000);
      const body = await readJson(req, 4096);
      const gameId = typeof body.gameId === 'string' ? body.gameId.trim() : '';
      if (!gameId) throw new ApiError(400, 'GAME_ID_REQUIRED');
      const game = findGame(rootDir, db, gameId, true);
      if (!ugcMultiplayer?.issueMatchTicket) throw new ApiError(503, 'MULTIPLAYER_UNAVAILABLE');
      const match = ugcMultiplayer.issueMatchTicket({
        sub: auth.user.id,
        name: auth.user.display_name || 'MobilePlayer',
        platform: typeof body.platform === 'string' && body.platform ? body.platform : 'android',
        game,
        partyCode: typeof body.partyCode === 'string' ? body.partyCode : '',
        roomId: typeof body.roomId === 'string' ? body.roomId : ''
      });
      json(res, 201, match);
      return true;
    }

    // 10. Mobile Cloud Saves (shared save_slots table with Web Hub + If-Match optimistic locking)
    const saveMatch = path.match(/^\/api\/mobile\/saves\/([a-zA-Z0-9_-]+)$/);
    if (saveMatch && req.method === 'GET') {
      const auth = bearerPayload(req, true);
      const game = findGame(rootDir, db, saveMatch[1], false, effectiveCatalogOptions);
      const slot = url.searchParams.get('slot') || 'main';
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(slot)) throw new ApiError(400, 'SAVE_SLOT_INVALID');
      const row = db.prepare('SELECT * FROM save_slots WHERE principal_id=? AND game_id=? AND slot=?').get(auth.user.id, game.id, slot);
      if (!row) throw new ApiError(404, 'SAVE_NOT_FOUND');
      res.setHeader('ETag', `"r${row.revision}"`);
      json(res, 200, {
        slot: row.slot,
        schemaVersion: row.schema_version,
        revision: row.revision,
        payload: JSON.parse(row.payload),
        updatedAt: new Date(row.updated_at).toISOString()
      });
      return true;
    }

    if (saveMatch && req.method === 'PUT') {
      rejectBrowserOrigin(req);
      const auth = bearerPayload(req, true);
      const game = findGame(rootDir, db, saveMatch[1], false, effectiveCatalogOptions);
      const slot = url.searchParams.get('slot') || 'main';
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(slot)) throw new ApiError(400, 'SAVE_SLOT_INVALID');
      const body = await readJson(req, 128 * 1024);
      if (!body.payload || typeof body.payload !== 'object' || JSON.stringify(body.payload).length > 65536) {
        throw new ApiError(422, 'SAVE_PAYLOAD_INVALID');
      }
      const ifMatch = req.headers['if-match'];
      const ifNoneMatch = req.headers['if-none-match'];
      const stamp = now();
      const saved = transaction(db, () => {
        const current = db.prepare('SELECT * FROM save_slots WHERE principal_id=? AND game_id=? AND slot=?').get(auth.user.id, game.id, slot);
        if (ifNoneMatch === '*' && current) throw new ApiError(412, 'SAVE_REVISION_CONFLICT');
        if (ifMatch && (!current || ifMatch !== `"r${current.revision}"`)) throw new ApiError(412, 'SAVE_REVISION_CONFLICT');
        const prior = db.prepare('SELECT last_revision FROM save_slot_versions WHERE principal_id=? AND game_id=? AND slot=?').get(auth.user.id, game.id, slot);
        const revision = Math.max(prior?.last_revision || 0, current?.revision || 0) + 1;
        db.prepare(
          'INSERT INTO save_slot_versions VALUES(?,?,?,?) ON CONFLICT(principal_id,game_id,slot) DO UPDATE SET last_revision=excluded.last_revision'
        ).run(auth.user.id, game.id, slot, revision);
        const payloadText = JSON.stringify(body.payload);
        db.prepare(
          'INSERT INTO save_slots(principal_id,game_id,slot,schema_version,revision,payload,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(principal_id,game_id,slot) DO UPDATE SET schema_version=excluded.schema_version,revision=excluded.revision,payload=excluded.payload,updated_at=excluded.updated_at'
        ).run(auth.user.id, game.id, slot, Number(body.schemaVersion) || 1, revision, payloadText, stamp);
        return { slot, schemaVersion: Number(body.schemaVersion) || 1, revision, updatedAt: new Date(stamp).toISOString() };
      });
      res.setHeader('ETag', `"r${saved.revision}"`);
      json(res, 200, saved);
      return true;
    }

    return false;
  }

  return { enabled: true, publicRoute };
}
