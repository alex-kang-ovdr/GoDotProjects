#!/usr/bin/env node
/**
 * Zero-dependency Firebase App Distribution (Android App Tester) uploader.
 * Works both locally (via gcloud OAuth token) and in GitHub Actions (via WIF access token).
 *
 * Usage:
 *   node tools/aos/distribute-app-tester.mjs \
 *     --apk android/app/build/outputs/apk/cfgTest/release/app-cfgTest-release.apk \
 *     --app-id 1:88778617121:android:9a7441b4d5c30cc8bb0e60 \
 *     --groups internal-qa \
 *     --release-notes "PlayHub AOS Test Build"
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        out[key] = 'true';
      } else {
        out[key] = next;
        i++;
      }
    }
  }
  return out;
}

function loadLocalDefaults() {
  const metaPath = path.join(os.homedir(), '.playhub-secrets', 'playhub-aos-test.env.json');
  if (!fs.existsSync(metaPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch {
    return {};
  }
}

function resolveAccessToken(explicitToken) {
  if (explicitToken) return explicitToken.trim();
  if (process.env.FIREBASE_ACCESS_TOKEN) return process.env.FIREBASE_ACCESS_TOKEN.trim();
  if (process.env.GOOGLE_OAUTH_ACCESS_TOKEN) return process.env.GOOGLE_OAUTH_ACCESS_TOKEN.trim();
  const cmd = process.platform === 'win32' ? 'cmd.exe' : 'gcloud';
  const args = process.platform === 'win32'
    ? ['/c', 'gcloud', 'auth', 'print-access-token', '--quiet']
    : ['auth', 'print-access-token', '--quiet'];
  return execFileSync(cmd, args, { encoding: 'utf8' }).trim();
}

async function apiJson(url, token, projectId, { method = 'GET', body = null } = {}) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json'
  };
  if (projectId) headers['X-Goog-User-Project'] = projectId;
  if (body !== null) headers['Content-Type'] = 'application/json';
  const res = await fetch(url, {
    method,
    headers,
    ...(body !== null ? { body: JSON.stringify(body) } : {})
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${method} ${url}: ${text}`);
  }
  return json;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const localDefaults = loadLocalDefaults();

  const apkPath = path.resolve(
    args.apk || 'android/app/build/outputs/apk/cfgTest/release/app-cfgTest-release.apk'
  );
  if (!fs.existsSync(apkPath)) {
    throw new Error(`APK file not found: ${apkPath}`);
  }

  const appId = args['app-id'] || process.env.FIREBASE_ANDROID_APP_ID_TEST || localDefaults.firebaseAppIdTest;
  if (!appId) {
    throw new Error('Missing Firebase App ID (--app-id or FIREBASE_ANDROID_APP_ID_TEST)');
  }

  // Firebase App ID format: 1:<projectNumber>:android:<hex>
  const parsedProjNum = appId.split(':')[1] || '';
  const projectNumber = args['project-number'] || process.env.FIREBASE_PROJECT_NUMBER || localDefaults.firebaseProjectNumber || parsedProjNum;
  const projectId = args['project-id'] || process.env.FIREBASE_PROJECT_ID || localDefaults.firebaseProjectId || 'playhub-dev-2611';
  const groupAliases = (args.groups || process.env.FIREBASE_TESTER_GROUPS || localDefaults.testerGroup || 'internal-qa')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const testerEmails = (args.testers || process.env.FIREBASE_TESTER_EMAILS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const releaseNotes = (args['release-notes'] || process.env.FIREBASE_RELEASE_NOTES || '').trim();

  const token = resolveAccessToken(args['access-token']);
  const apkBuf = fs.readFileSync(apkPath);
  const filename = path.basename(apkPath);
  const sizeMiB = (apkBuf.length / (1024 * 1024)).toFixed(2);

  console.log(`Uploading ${filename} (${sizeMiB} MiB) to Firebase App Distribution...`);
  console.log(`  Project : ${projectId} (${projectNumber})`);
  console.log(`  App ID  : ${appId}`);
  console.log(`  Groups  : ${groupAliases.join(', ') || '(none)'}`);

  // 1. Upload APK binary (raw protocol)
  const uploadUrl = `https://firebaseappdistribution.googleapis.com/upload/v1/projects/${projectNumber}/apps/${appId}/releases:upload`;
  const uploadRes = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'X-Goog-User-Project': projectId,
      'X-Goog-Upload-Protocol': 'raw',
      'X-Goog-Upload-File-Name': filename,
      'Content-Type': 'application/octet-stream'
    },
    body: apkBuf
  });
  const uploadText = await uploadRes.text();
  if (!uploadRes.ok) {
    throw new Error(`Upload failed (HTTP ${uploadRes.status}): ${uploadText}`);
  }
  const uploadOp = JSON.parse(uploadText);
  const opName = uploadOp.name;
  if (!opName) {
    throw new Error(`Unexpected upload response (missing operation name): ${uploadText}`);
  }

  // 2. Poll Long-Running Operation until release is processed
  let opResult = null;
  for (let attempt = 0; attempt < 60; attempt++) {
    await new Promise(r => setTimeout(r, 2000));
    const polled = await apiJson(
      `https://firebaseappdistribution.googleapis.com/v1/${opName}`,
      token,
      projectId
    );
    if (polled.done) {
      if (polled.error) {
        throw new Error(`Release processing failed: ${JSON.stringify(polled.error)}`);
      }
      opResult = polled.response;
      break;
    }
  }
  if (!opResult?.release?.name) {
    throw new Error(`Timed out waiting for Firebase App Distribution release processing (${opName})`);
  }

  const release = opResult.release;
  console.log(`Release processed (${opResult.result || 'OK'}): ${release.name}`);
  console.log(`  Version : ${release.displayVersion} (build ${release.buildVersion})`);

  // 3. Patch release notes if provided
  if (releaseNotes) {
    await apiJson(
      `https://firebaseappdistribution.googleapis.com/v1/${release.name}?updateMask=release_notes.text`,
      token,
      projectId,
      {
        method: 'PATCH',
        body: { releaseNotes: { text: releaseNotes } }
      }
    );
  }

  // 4. Distribute to tester groups / emails
  if (groupAliases.length > 0 || testerEmails.length > 0) {
    const distBody = {};
    if (groupAliases.length > 0) distBody.groupAliases = groupAliases;
    if (testerEmails.length > 0) distBody.testerEmails = testerEmails;
    await apiJson(
      `https://firebaseappdistribution.googleapis.com/v1/${release.name}:distribute`,
      token,
      projectId,
      {
        method: 'POST',
        body: distBody
      }
    );
    console.log('Distributed to testers successfully.');
  }

  const summary = [
    '=== Firebase App Distribution (Android App Tester) Result ===',
    `Result      : ${opResult.result || 'RELEASE_CREATED'}`,
    `Version     : ${release.displayVersion} (versionCode ${release.buildVersion})`,
    `Groups      : ${groupAliases.join(', ') || '(none)'}`,
    `Testing URI : ${release.testingUri || '(check Firebase Console)'}`,
    `Console URI : ${release.firebaseConsoleUri || '(none)'}`
  ].join('\n');
  console.log('\n' + summary);

  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### Firebase App Distribution (Android App Tester)\n- **Version:** \`${release.displayVersion}\` (\`versionCode ${release.buildVersion}\`)\n- **Groups:** \`${groupAliases.join(', ')}\`\n- **App Tester Link:** ${release.testingUri || 'N/A'}\n- **Firebase Console:** ${release.firebaseConsoleUri || 'N/A'}\n`
    );
  }
}

main().catch(err => {
  console.error(err.message || err);
  process.exit(1);
});
