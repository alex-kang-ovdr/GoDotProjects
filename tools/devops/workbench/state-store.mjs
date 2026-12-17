/**
 * PlayHub DevOps Workbench — Durable Atomic State Store
 *
 * Stores jobs (cap 120), pipeline runs (cap 50), presets, and activity events (cap 300)
 * under `<repoRoot>/artifacts/daily-builds/workbench-state/`.
 * Uses atomic temp-file rename (`writeJsonAtomic`) so crashes never corrupt history.
 * Marks stale running/queued records from dead owner PIDs as interrupted on startup.
 */

import fs from 'node:fs';
import path from 'node:path';
import { isExistingFile, writeJsonAtomic } from '../common.mjs';

const MAX_JOBS = 120;
const MAX_PIPELINES = 50;
const MAX_ACTIVITY = 300;

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readJsonSafe(filePath, fallback) {
  if (!isExistingFile(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

export class WorkbenchStateStore {
  constructor(stateDir) {
    this.stateDir = path.resolve(stateDir);
    this.jobsDir = path.join(this.stateDir, 'jobs');
    this.jobsFile = path.join(this.stateDir, 'jobs.json');
    this.pipelinesFile = path.join(this.stateDir, 'pipelines.json');
    this.presetsFile = path.join(this.stateDir, 'presets.json');
    this.activityFile = path.join(this.stateDir, 'activity.json');

    fs.mkdirSync(this.jobsDir, { recursive: true });

    this.jobs = new Map();
    this.pipelines = new Map();
    this.presetsState = { version: 1, custom: [], overrides: {}, hiddenBuiltins: [] };
    this.activity = [];
    this.activitySeq = 0;

    this._load();
    this._reconcileDeadOwners();
  }

  _load() {
    const jobsList = readJsonSafe(this.jobsFile, []);
    if (Array.isArray(jobsList)) {
      for (const j of jobsList) {
        if (j && j.jobId) this.jobs.set(j.jobId, j);
      }
    }
    const pipesList = readJsonSafe(this.pipelinesFile, []);
    if (Array.isArray(pipesList)) {
      for (const p of pipesList) {
        if (p && p.pipelineRunId) this.pipelines.set(p.pipelineRunId, p);
      }
    }
    const presets = readJsonSafe(this.presetsFile, null);
    if (presets && typeof presets === 'object') {
      this.presetsState = {
        version: 1,
        custom: Array.isArray(presets.custom) ? presets.custom : [],
        overrides: presets.overrides && typeof presets.overrides === 'object' ? presets.overrides : {},
        hiddenBuiltins: Array.isArray(presets.hiddenBuiltins) ? presets.hiddenBuiltins : [],
      };
    }
    const acts = readJsonSafe(this.activityFile, []);
    if (Array.isArray(acts)) {
      this.activity = acts.slice(-MAX_ACTIVITY);
      this.activitySeq = this.activity.reduce((m, a) => Math.max(m, Number(a.seq) || 0), 0);
    }
  }

  _reconcileDeadOwners() {
    let dirtyJobs = false;
    let dirtyPipes = false;
    const now = new Date().toISOString();

    for (const job of this.jobs.values()) {
      if ((job.status === 'running' || job.status === 'queued') && !isPidAlive(job.ownerPid)) {
        job.status = 'cancelled';
        job.stage = 'Interrupted (owner process exited)';
        job.finishedAt = job.finishedAt || now;
        job.updatedAt = now;
        dirtyJobs = true;
      }
    }
    for (const pipe of this.pipelines.values()) {
      if ((pipe.status === 'running' || pipe.status === 'queued') && !isPidAlive(pipe.ownerPid)) {
        pipe.status = 'cancelled';
        pipe.finishedAt = pipe.finishedAt || now;
        pipe.updatedAt = now;
        for (const node of pipe.nodes || []) {
          if (node.status === 'running' || node.status === 'queued' || node.status === 'pending') {
            node.status = 'cancelled';
            node.stage = 'Interrupted (owner process exited)';
          }
        }
        dirtyPipes = true;
      }
    }
    if (dirtyJobs) this._flushJobs();
    if (dirtyPipes) this._flushPipelines();
  }

  getJobLogPath(jobId) {
    return path.join(this.jobsDir, `${jobId}.log`);
  }

  saveJob(job) {
    this.jobs.set(job.jobId, { ...job, updatedAt: new Date().toISOString() });
    this._pruneJobs();
    this._flushJobs();
  }

  getJob(jobId) {
    return this.jobs.get(jobId) || null;
  }

  listJobs() {
    return [...this.jobs.values()].sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || '')),
    );
  }

  savePipeline(pipe) {
    this.pipelines.set(pipe.pipelineRunId, { ...pipe, updatedAt: new Date().toISOString() });
    this._prunePipelines();
    this._flushPipelines();
  }

  getPipeline(pipelineRunId) {
    return this.pipelines.get(pipelineRunId) || null;
  }

  listPipelines() {
    return [...this.pipelines.values()].sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || '')),
    );
  }

  getPresetsState() {
    return this.presetsState;
  }

  savePresetsState(nextState) {
    this.presetsState = nextState;
    writeJsonAtomic(this.presetsFile, this.presetsState);
  }

  recordActivity({ actor = 'user', tool = '', summary = '', meta = {} } = {}) {
    const entry = {
      seq: ++this.activitySeq,
      ts: new Date().toISOString(),
      actor,
      tool,
      summary,
      meta,
    };
    this.activity.push(entry);
    if (this.activity.length > MAX_ACTIVITY) {
      this.activity = this.activity.slice(-MAX_ACTIVITY);
    }
    writeJsonAtomic(this.activityFile, this.activity);
    return entry;
  }

  listActivity(sinceSeq = 0, limit = 60) {
    const filtered = sinceSeq > 0 ? this.activity.filter((a) => a.seq > sinceSeq) : this.activity;
    return filtered.slice(-limit);
  }

  _pruneJobs() {
    const sorted = this.listJobs();
    if (sorted.length <= MAX_JOBS) return;
    const drop = sorted.slice(MAX_JOBS);
    for (const j of drop) {
      if (j.status === 'running' || j.status === 'queued') continue;
      this.jobs.delete(j.jobId);
      const lp = this.getJobLogPath(j.jobId);
      try {
        if (fs.existsSync(lp)) fs.unlinkSync(lp);
      } catch {
        // ignore
      }
    }
  }

  _prunePipelines() {
    const sorted = this.listPipelines();
    if (sorted.length <= MAX_PIPELINES) return;
    const drop = sorted.slice(MAX_PIPELINES);
    for (const p of drop) {
      if (p.status === 'running' || p.status === 'queued') continue;
      this.pipelines.delete(p.pipelineRunId);
    }
  }

  _flushJobs() {
    writeJsonAtomic(this.jobsFile, this.listJobs());
  }

  _flushPipelines() {
    writeJsonAtomic(this.pipelinesFile, this.listPipelines());
  }
}
