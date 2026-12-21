'use strict';
// Local, fixture-only rehearsal. No HTTP server, credentials, network transport or production DB.
const fs = require('node:fs');
const path = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {createHash, randomUUID} = require('node:crypto');
const uuid = v => typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const identifier = v => typeof v === 'string' && /^[A-Za-z0-9_.~-]{1,160}$/.test(v);
const digest = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const hash = v => createHash('sha256').update(v).digest('hex');
const receiptStates = new Set(['initializing', 'preparing', 'uploading', 'processing', 'awaiting_creator', 'ready_to_publish', 'publishing', 'published', 'unknown', 'publish_unknown', 'failed']);
const pollStates = new Set(['processing', 'awaiting_creator', 'ready_to_publish', 'unknown', 'publish_unknown']);
const LEASE_MS = 15 * 60 * 1000;
function exact(value, keys) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
}
function specification(input) {
  if (!exact(input, ['id','provider','accountId','media','captionSha256']) || !uuid(input.id)
      || !['tiktok','instagram'].includes(input.provider) || !identifier(input.accountId)
      || input.provider === 'instagram' && !/^\d{1,40}$/.test(input.accountId)
      || !exact(input.media, ['exportId','sha256','size','mime','width','height','duration'])
      || !uuid(input.media.exportId) || !digest(input.media.sha256)
      || input.media.mime !== 'video/mp4' || !Number.isSafeInteger(input.media.size)
      || input.media.size < 1 || input.media.size > 64 * 1024 * 1024
      || !['width','height'].every(k => Number.isSafeInteger(input.media[k]) && input.media[k] > 0 && input.media[k] <= 4096)
      || !Number.isFinite(input.media.duration) || input.media.duration <= 0 || input.media.duration > 600
      || !digest(input.captionSha256) || input.provider === 'tiktok' && input.captionSha256 !== hash('')) {
    throw Error('Invalid bounded MP4 operation metadata.');
  }
  // Stable order, allowlisted values only. Never accept filenames, URLs, captions or grants.
  const {id,provider,accountId,captionSha256,media:m} = input;
  return {id:id.toLowerCase(),provider,accountId,media:{exportId:m.exportId.toLowerCase(),sha256:m.sha256,size:m.size,mime:m.mime,width:m.width,height:m.height,duration:m.duration},captionSha256};
}
function privateDatabase(directory) {
  if (!path.isAbsolute(directory)) throw Error('Use an absolute private journal directory.');
  // Refuse symlink components; callers must not place rehearsal data in shared directories.
  let cursor = path.parse(directory).root;
  for (const part of directory.slice(cursor.length).split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, part);
    if (fs.existsSync(cursor) && fs.lstatSync(cursor).isSymbolicLink()) throw Error('Journal paths cannot contain symlinks.');
  }
  fs.mkdirSync(directory, {recursive:true,mode:0o700});
  const stat = fs.lstatSync(directory);
  if (!stat.isDirectory() || stat.mode & 0o077) throw Error('The journal directory must be private (0700).');
  const file = path.join(directory, 'publishing.sqlite');
  try { fs.closeSync(fs.openSync(file, 'wx', 0o600)); }
  catch (error) { if (error.code !== 'EEXIST') throw Error('Cannot create the local journal.'); }
  const item = fs.lstatSync(file);
  if (!item.isFile() || item.isSymbolicLink() || item.nlink !== 1 || item.mode & 0o077) throw Error('The journal file must be private and unlinked (0600).');
  return new DatabaseSync(file);
}
function publishingJournal({mode, directory, currentOwner, makeAdapter, resolveMedia, now = Date.now}) {
  if (mode !== 'mock' || typeof currentOwner !== 'function' || typeof makeAdapter !== 'function' || typeof resolveMedia !== 'function') throw Error('Live publishing is unavailable.');
  const db = privateDatabase(directory), active = new Map();
  db.exec('PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;');
  const version = db.prepare('PRAGMA user_version').get().user_version;
  if (![0,1].includes(version)) { db.close(); throw Error('Unsupported local journal version.'); }
  db.exec(`
    CREATE TABLE IF NOT EXISTS jobs (
      owner TEXT NOT NULL, id TEXT NOT NULL, spec TEXT NOT NULL, spec_hash TEXT NOT NULL,
      state TEXT NOT NULL, receipt TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL,
      send_consent INTEGER, hosting_consent INTEGER, rights_consent INTEGER, publish_consent INTEGER,
      lease_token TEXT, lease_until INTEGER, action TEXT, next_poll INTEGER NOT NULL DEFAULT 0,
      poll_failures INTEGER NOT NULL DEFAULT 0, poll_attempts INTEGER NOT NULL DEFAULT 0, error_code TEXT,
      PRIMARY KEY(owner,id)
    );
    CREATE TABLE IF NOT EXISTS events (
      seq INTEGER PRIMARY KEY, owner TEXT NOT NULL, id TEXT NOT NULL, state TEXT NOT NULL,
      at INTEGER NOT NULL, code TEXT,
      FOREIGN KEY(owner,id) REFERENCES jobs(owner,id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS limits (
      owner TEXT NOT NULL, provider TEXT NOT NULL, account TEXT NOT NULL, action TEXT NOT NULL,
      next_at INTEGER NOT NULL, PRIMARY KEY(owner,provider,account,action)
    );
    PRAGMA user_version=1;
  `);
  const time = () => { const n=now(); if (!Number.isSafeInteger(n) || n<0) throw Error('Invalid journal clock.'); return n; };
  const owner = value => { if (!uuid(value) || currentOwner() !== value) throw Error('Your account changed.'); return value; };
  const find = (o,id) => { const row=db.prepare('SELECT * FROM jobs WHERE owner=? AND id=?').get(o,id); if (!row) throw Error('Operation is missing or belongs to another account.'); return row; };
  const read = (o,id) => { owner(o); if (!uuid(id)) throw Error('Invalid operation ID.'); return find(o,id.toLowerCase()); };
  function tx(action) { db.exec('BEGIN IMMEDIATE'); try { const result=action(); db.exec('COMMIT'); return result; } catch(error) { db.exec('ROLLBACK'); throw error; } }
  function event(row, state, code=null) { db.prepare('INSERT INTO events(owner,id,state,at,code) VALUES(?,?,?,?,?)').run(row.owner,row.id,state,time(),code); }
  const visible = row => ({mode:'mock',id:row.id,provider:JSON.parse(row.spec).provider,state:row.state,published:row.state==='published',busy:!!row.lease_token,created:row.created,updated:row.updated,nextPollAt:row.next_poll,pollFailures:row.poll_failures,pollAttempts:row.poll_attempts,errorCode:row.error_code,sendConsentAt:row.send_consent,hostingConsentAt:row.hosting_consent,rightsConsentAt:row.rights_consent,publishConsentAt:row.publish_consent});
  function fenced(claim) {
    const row=find(claim.owner,claim.id);
    if (row.lease_token!==claim.lease_token || row.lease_until<=time()) throw Error('Worker claim expired; reconcile the operation.');
    return row;
  }
  function checkpoint(input) {
    const claim=active.get(input?.owner+':'+input?.id);
    if (!claim) throw Error('A durable worker claim is required.');
    owner(claim.owner);
    tx(() => {
      const row=fenced(claim),spec=JSON.parse(row.spec),previous=row.receipt && JSON.parse(row.receipt);
      if (!exact(input,['version','id','owner','provider','accountId','state','remoteId','mediaId','transferredBytes','totalBytes','sha256'])
          || input.version!==1 || input.provider!==spec.provider || input.accountId!==spec.accountId
          || !receiptStates.has(input.state) || !identifier(input.remoteId)
          || input.mediaId!==null && !identifier(input.mediaId)
          || input.sha256!==null && input.sha256!==spec.media.sha256
          || input.totalBytes!==null && input.totalBytes!==spec.media.size
          || !Number.isSafeInteger(input.transferredBytes) || input.transferredBytes<0 || input.transferredBytes>(input.totalBytes||0)
          || previous && previous.remoteId!==input.remoteId) throw Error('Durable provider receipt mismatch.');
      const receipt={version:1,id:row.id,owner:row.owner,provider:input.provider,accountId:input.accountId,state:input.state,remoteId:input.remoteId,mediaId:input.mediaId,transferredBytes:input.transferredBytes,totalBytes:input.totalBytes,sha256:input.sha256};
      db.prepare('UPDATE jobs SET receipt=?,updated=? WHERE owner=? AND id=?').run(JSON.stringify(receipt),time(),row.owner,row.id);
    });
  }
  let adapter;
  try { adapter = makeAdapter({onCheckpoint:checkpoint,currentOwner}); }
  catch { db.close(); throw Error('The isolated fixture adapter could not be initialized.'); }
  if (adapter?.mode !== 'mock') { db.close(); throw Error('Only the isolated fixture adapter is supported.'); }
  function connected(row) {
    const spec=JSON.parse(row.spec),a=adapter.connection({ownerId:row.owner,provider:spec.provider});
    if (!a.connected || a.accountId!==spec.accountId) throw Error('Reconnect the original account with publishing permission.');
    return spec;
  }
  function claim(o,id,action) {
    owner(o);
    return tx(() => {
      const row=read(o,id),spec=connected(row),at=time();
      if (row.lease_token) throw Error('Operation is claimed; recover an expired worker first.');
      const allowed=action==='send'?row.state==='queued':action==='publish'?row.state==='ready_to_publish'&&spec.provider==='instagram':pollStates.has(row.state)&&!!row.receipt;
      if (!allowed) throw Error('This operation cannot be sent again; check its state.');
      if (action==='poll' && (row.poll_failures>=10 || row.poll_attempts>=120)) throw Error('Status retries exhausted; reconcile with the destination account.');
      if (action==='poll' && row.next_poll>at) throw Error('Wait for the next status check.');
      const limit=db.prepare('SELECT next_at FROM limits WHERE owner=? AND provider=? AND account=? AND action=?').get(o,spec.provider,spec.accountId,action);
      if (limit && limit.next_at>at) throw Error('Wait for the provider request interval.');
      db.prepare('INSERT INTO limits VALUES(?,?,?,?,?) ON CONFLICT(owner,provider,account,action) DO UPDATE SET next_at=excluded.next_at').run(o,spec.provider,spec.accountId,action,at+(action==='poll'?60000:10000));
      const state=action==='send'?'preparing':action==='publish'?'publishing':row.state;
      const token=randomUUID();
      db.prepare('UPDATE jobs SET state=?,lease_token=?,lease_until=?,action=?,updated=?,publish_consent=CASE WHEN ?=\'publish\' THEN ? ELSE publish_consent END,poll_attempts=poll_attempts+CASE WHEN ?=\'poll\' THEN 1 ELSE 0 END WHERE owner=? AND id=?').run(state,token,at+LEASE_MS,action,at,action,at,action,o,row.id);
      event(row,state,action); return find(o,row.id);
    });
  }
  function finish(claim,state,code=null,pollFailure=false) {
    return tx(() => {
      const row=fenced(claim),at=time(),failures=pollFailure?Math.min(row.poll_failures+1,10):0;
      const delay=pollFailure?Math.min(900000,60000*2**(failures-1)):60000;
      db.prepare('UPDATE jobs SET state=?,error_code=?,lease_token=NULL,lease_until=NULL,action=NULL,updated=?,next_poll=?,poll_failures=? WHERE owner=? AND id=?').run(state,code,at,at+delay,failures,row.owner,row.id);
      event(row,state,code);return find(row.owner,row.id);
    });
  }
  async function execute(o,id,action) {
    const c=claim(o,id,action),key=o+':'+c.id;active.set(key,c);
    let attempted=false;
    try {
      const spec=JSON.parse(c.spec); let result;
      if (action==='send') {
        const payload=await resolveMedia({ownerId:o,spec:JSON.parse(c.spec)});
        owner(o);fenced(c);connected(c);
        if (!payload || JSON.stringify(specification({...spec,media:payload.media}))!==c.spec
            || typeof payload.caption!=='string' || payload.caption.length>2200 || hash(payload.caption)!==spec.captionSha256) throw Error('The approved media or caption changed.');
        attempted=true;
        result=spec.provider==='tiktok'
          ? await adapter.uploadTikTok({ownerId:o,id:c.id,media:{...payload.media,read:payload.read},consent:true})
          : await adapter.prepareInstagram({ownerId:o,id:c.id,videoURL:payload.videoURL,caption:payload.caption,consent:true,hostingConsent:true});
      } else {
        adapter.restore({...JSON.parse(c.receipt),state:c.state==='publishing'?'ready_to_publish':c.state});
        owner(o);fenced(c);attempted=true;
        result=action==='publish'?await adapter.publishInstagram({ownerId:o,id:c.id,confirmPublish:true}):await adapter.status({ownerId:o,id:c.id});
      }
      owner(o);fenced(c);
      if (result?.mode!=='mock' || result.id!==c.id || !receiptStates.has(result.state)) throw Error('Unconfirmed provider outcome.');
      const row=finish(c,result.state);return visible(row);
    } catch (_) {
      // Error text may contain URLs or credentials. Persist an enum, never the exception.
      let row;
      try {
        row=finish(c,action==='poll'?c.state:attempted?(action==='publish'?'publish_unknown':'unknown'):'failed',action==='poll'?'status_unavailable':attempted?'provider_uncertain':'media_or_connection_unavailable',action==='poll');
      } catch { throw Error('Worker claim expired. Recover and check the destination; do not resend.'); }
      owner(o); return visible(row);
    } finally { active.delete(key); }
  }
  return {
    mode:'mock',
    enqueue({ownerId,spec:input}) {
      owner(ownerId);const spec=specification(input),encoded=JSON.stringify(spec),fingerprint=hash(encoded);
      return tx(() => {
        const existing=db.prepare('SELECT * FROM jobs WHERE owner=? AND id=?').get(ownerId,spec.id);
        if (existing) { if(existing.spec_hash!==fingerprint) throw Error('Operation identity conflict.'); return visible(existing); }
        if (db.prepare('SELECT count(*) AS count FROM jobs WHERE owner=?').get(ownerId).count>=1000) throw Error('Local history is full. Review and explicitly erase it before continuing.');
        const at=time();db.prepare('INSERT INTO jobs(owner,id,spec,spec_hash,state,created,updated) VALUES(?,?,?,?,?,?,?)').run(ownerId,spec.id,encoded,fingerprint,'awaiting_confirmation',at,at);
        const row=find(ownerId,spec.id);event(row,row.state);return visible(row);
      });
    },
    confirm({ownerId,id,sendConsent,rightsConsent,hostingConsent=false}) {
      return tx(() => {
        const row=read(ownerId,id),spec=JSON.parse(row.spec);
        if (sendConsent!==true || rightsConsent!==true || spec.provider==='instagram' && hostingConsent!==true) throw Error('Explicit rights, sending and hosting consent is required.');
        if (row.state!=='awaiting_confirmation') throw Error('This operation has already been confirmed or finished.');
        connected(row);const at=time();db.prepare('UPDATE jobs SET state=\'queued\',send_consent=?,hosting_consent=?,rights_consent=?,updated=? WHERE owner=? AND id=?').run(at,spec.provider==='instagram'?at:null,at,at,ownerId,row.id);
        event(row,'queued','send_confirmed');return visible(find(ownerId,row.id));
      });
    },
    send:({ownerId,id})=>execute(ownerId,id,'send'),
    poll:({ownerId,id})=>execute(ownerId,id,'poll'),
    publish({ownerId,id,confirmPublish}) {
      read(ownerId,id);if(confirmPublish!==true)throw Error('Explicit final Instagram publication confirmation is required.');
      return execute(ownerId,id,'publish');
    },
    recover({ownerId}) {
      owner(ownerId);return tx(() => {
        const rows=db.prepare('SELECT * FROM jobs WHERE owner=? AND lease_token IS NOT NULL AND lease_until<=?').all(ownerId,time());
        for (const row of rows) {
          const receipt=row.receipt && JSON.parse(row.receipt);
          const state=receipt?.state==='published'&&receipt.mediaId?'published':row.action==='publish'?'publish_unknown':row.action==='send'?'unknown':row.state;
          db.prepare('UPDATE jobs SET state=?,lease_token=NULL,lease_until=NULL,action=NULL,updated=?,error_code=\'worker_interrupted\',next_poll=? WHERE owner=? AND id=?').run(state,time(),time()+60000,ownerId,row.id);event(row,state,'worker_interrupted');
        }
        return rows.length;
      });
    },
    cancel({ownerId,id}) {
      return tx(() => { const row=read(ownerId,id);if (row.lease_token || !['awaiting_confirmation','queued'].includes(row.state)) throw Error('A sent operation cannot be cancelled locally; check the destination.');
        db.prepare('UPDATE jobs SET state=\'cancelled\',updated=? WHERE owner=? AND id=?').run(time(),ownerId,row.id);event(row,'cancelled');return visible(find(ownerId,row.id)); });
    },
    receipt:({ownerId,id})=>visible(read(ownerId,id)),
    history({ownerId}) { owner(ownerId);return db.prepare('SELECT * FROM jobs WHERE owner=? ORDER BY created,id').all(ownerId).map(visible); },
    events({ownerId,id}) { const row=read(ownerId,id);return db.prepare('SELECT state,at,code FROM events WHERE owner=? AND id=? ORDER BY seq').all(ownerId,row.id).map(r=>({...r})); },
    eraseOwnerHistory({ownerId,confirmForget}) {
      owner(ownerId);if(confirmForget!==true)throw Error('Confirm forgetting local deduplication history; this does not delete remote posts.');
      return tx(() => { if(db.prepare('SELECT 1 FROM jobs WHERE owner=? AND lease_token IS NOT NULL').get(ownerId))throw Error('An active worker must stop before history erasure.');
        const count=db.prepare('DELETE FROM jobs WHERE owner=?').run(ownerId).changes;db.prepare('DELETE FROM limits WHERE owner=?').run(ownerId);return count; });
    },
    close() { if(active.size)throw Error('Wait for this worker to finish before closing.');db.close(); },
  };
}
module.exports={publishingJournal,specification,LEASE_MS};
