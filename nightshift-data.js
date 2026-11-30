/* WMNight: Night Shift data for nightshift.html and admin.html (Night Shift pages).
   Cloud mode talks to Supabase (supabase/nightshift.sql): ns_episodes, ns_supporters, ns_tip_links, ns_pitches,
   and the storage buckets ns-videos (private, plays through signed links) and ns-covers (public stills).
   Demo mode (no Supabase keys) keeps everything in this browser only. */
(function () {
  function cloud() { return !!(window.WMCloud && WMCloud.enabled && WMCloud.client); }
  function sb() { return WMCloud.client; }
  function ls(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function lw(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function ok(r) { if (r && r.error) throw new Error(r.error.message || 'Database error'); return r ? r.data : null; }
  function user() { return window.WMAuth ? WMAuth.user() : null; }
  function isAdmin() { var u = user(); return !!(u && u.role === 'admin'); }
  var TIP_IDS = ['t3', 't6', 't9', 'custom'];
  function cleanEp(e) {
    var st = ['draft', 'early', 'public'].indexOf(e.status) >= 0 ? e.status : 'draft';
    return { id: String(e.id || '').trim() || ('ep' + (parseInt(e.number, 10) || Date.now())), number: parseInt(e.number, 10) || 0,
      title: String(e.title || '').trim().slice(0, 80), teaser: String(e.teaser || '').slice(0, 200), length: String(e.length || '').slice(0, 10),
      status: st, video_path: String(e.video_path || '').slice(0, 200), cover_url: String(e.cover_url || '').trim().slice(0, 400),
      posted_at: e.posted_at || null };
  }
  function ext(name, d) { var m = /\.([a-z0-9]{2,5})$/i.exec(name || ''); return m ? m[1].toLowerCase() : d; }

  var N = {
    cloud: cloud,
    ready: function () { return window.WMAuth ? WMAuth.ready() : Promise.resolve(); },

    /* Episodes visible on the page (early + public), oldest first. Each gets .locked for this viewer. */
    episodes: function () {
      var p = cloud() ? sb().from('ns_episodes').select('*').in('status', ['early', 'public']).order('number').then(ok)
        : Promise.resolve((ls('ns_episodes', []) || []).filter(function (e) { return e.status !== 'draft'; }));
      return Promise.all([p, N.isSupporter()]).then(function (r) {
        var sup = r[1] || isAdmin();
        return (r[0] || []).sort(function (a, b) { return a.number - b.number; }).map(function (e) {
          e.locked = e.status === 'early' && !sup; return e;
        });
      });
    },
    /* A short-lived signed link to play the episode. The database refuses it if the viewer may not watch. */
    videoUrl: function (ep) {
      if (!ep || !ep.video_path) return Promise.resolve('');
      if (!cloud()) return Promise.resolve(ep.video_path);
      return sb().storage.from('ns-videos').createSignedUrl(ep.video_path, 60 * 60 * 3).then(function (r) {
        if (r.error) throw new Error('locked'); return r.data.signedUrl;
      });
    },
    isSupporter: function () {
      var u = user(); if (!u) return Promise.resolve(false);
      if (!cloud()) return Promise.resolve(!!ls('ns_supporter', false));
      return sb().from('ns_supporters').select('user_id').eq('user_id', u.id).maybeSingle().then(function (r) { return !!(r && r.data); }, function () { return false; });
    },
    tipLinks: function () {
      var p = cloud() ? sb().from('ns_tip_links').select('*').then(ok) : Promise.resolve(ls('ns_tip_links', []));
      return p.then(function (rows) { var o = {}; (rows || []).forEach(function (r) { o[r.id] = r; }); return o; });
    },
    /* Stripe link for a tip, tied to the signed-in account so the webhook can unlock early episodes. */
    tipUrl: function (link) {
      if (!link || !link.url) return '';
      var u = user(), url;
      try { url = new URL(link.url); } catch (e) { return ''; }
      if (url.protocol !== 'https:') return '';
      if (u) { url.searchParams.set('client_reference_id', u.id); if (u.email) url.searchParams.set('prefilled_email', u.email); }
      return url.href;
    },
    pitch: function (p, file) {
      var row = { name: String(p.name || '').trim().slice(0, 40), kind: String(p.kind || '').slice(0, 30), buys: String(p.buys || '').slice(0, 60),
        deal: String(p.deal || '').slice(0, 280), handle: String(p.handle || '').slice(0, 40) };
      if (!row.name) return Promise.reject(new Error('Give your character a name first.'));
      var ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
      if (file) {
        if (!ext[file.type]) return Promise.reject(new Error('Pictures must be PNG, JPG, WEBP or GIF.'));
        if (file.size > 5 * 1024 * 1024) return Promise.reject(new Error('That picture is over 5 MB. Try a smaller one.'));
      }
      if (cloud()) {
        var up = Promise.resolve('');
        if (file) {
          var id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2);
          var path = 'pitches/' + id + '.' + ext[file.type];
          up = sb().storage.from('ns-pitch-art').upload(path, file, { contentType: file.type, upsert: false })
            .then(function (r) { if (r.error) throw new Error('The picture did not upload. Try again, or send it without one.'); return path; });
        }
        return up.then(function (path) { row.image_path = path; return sb().from('ns_pitches').insert(row).then(ok); });
      }
      var all = ls('ns_pitches', []); row.id = 'p' + Date.now(); row.created_at = new Date().toISOString(); all.unshift(row); lw('ns_pitches', all);
      return Promise.resolve();
    },
    /* signed, 1-hour link to a pitch picture (admin only: the bucket is private) */
    pitchArt: function (path) {
      if (!path || !cloud()) return Promise.resolve('');
      return sb().storage.from('ns-pitch-art').createSignedUrl(path, 3600).then(function (r) { return (r.data && r.data.signedUrl) || ''; });
    },

    /* ── admin ── */
    listAll: function () {
      return (cloud() ? sb().from('ns_episodes').select('*').order('number').then(ok) : Promise.resolve(ls('ns_episodes', []))).then(function (r) { return r || []; });
    },
    save: function (e) {
      e = cleanEp(e); if (!e.title) return Promise.reject(new Error('Give the episode a title.'));
      if (cloud()) return sb().from('ns_episodes').upsert(e).then(ok).then(function () { return e; });
      var all = ls('ns_episodes', []), i = all.findIndex(function (x) { return x.id === e.id; });
      if (i < 0) all.push(e); else all[i] = e; lw('ns_episodes', all); return Promise.resolve(e);
    },
    remove: function (id) {
      if (cloud()) return sb().from('ns_episodes').delete().eq('id', id).then(ok);
      lw('ns_episodes', ls('ns_episodes', []).filter(function (x) { return x.id !== id; })); return Promise.resolve();
    },
    uploadVideo: function (epId, file) {
      var path = epId + '-' + Date.now() + '.' + ext(file.name, 'mp4');
      if (!cloud()) return Promise.resolve(URL.createObjectURL(file));
      return sb().storage.from('ns-videos').upload(path, file, { contentType: file.type || 'video/mp4', upsert: false })
        .then(function (r) { if (r.error) throw new Error(r.error.message); return path; });
    },
    uploadCover: function (epId, file) {
      var path = epId + '-' + Date.now() + '.' + ext(file.name, 'jpg');
      if (!cloud()) return Promise.resolve(URL.createObjectURL(file));
      return sb().storage.from('ns-covers').upload(path, file, { contentType: file.type || 'image/jpeg', upsert: false })
        .then(function (r) { if (r.error) throw new Error(r.error.message); return sb().storage.from('ns-covers').getPublicUrl(path).data.publicUrl; });
    },
    saveTipLinks: function (o) {
      var rows = TIP_IDS.map(function (id) { var r = o[id] || {}; return { id: id, url: String(r.url || '').trim().slice(0, 400), payment_link: String(r.payment_link || '').trim().slice(0, 80) }; });
      if (cloud()) return sb().from('ns_tip_links').upsert(rows).then(ok);
      lw('ns_tip_links', rows); return Promise.resolve();
    },
    supporters: function () {
      if (cloud()) return sb().from('ns_supporters').select('user_id,total_cents,tips,source,last_tip_at,profiles(name,email)').order('last_tip_at', { ascending: false }).limit(300).then(ok);
      return Promise.resolve([]);
    },
    grantSupporter: function (email) {
      email = String(email || '').trim().toLowerCase(); if (!email) return Promise.reject(new Error('Enter the member email.'));
      if (!cloud()) { lw('ns_supporter', true); return Promise.resolve(); }
      return sb().from('profiles').select('id').eq('email', email).maybeSingle().then(ok).then(function (p) {
        if (!p) throw new Error('No account with that email yet. They need to sign up first.');
        return sb().from('ns_supporters').upsert({ user_id: p.id, source: 'admin' }, { onConflict: 'user_id', ignoreDuplicates: true }).then(ok);
      });
    },
    revokeSupporter: function (userId) {
      if (!cloud()) { lw('ns_supporter', false); return Promise.resolve(); }
      return sb().from('ns_supporters').delete().eq('user_id', userId).then(ok);
    },
    pitches: function () {
      if (cloud()) return sb().from('ns_pitches').select('*').order('created_at', { ascending: false }).limit(300).then(ok);
      return Promise.resolve(ls('ns_pitches', []));
    },
    removePitch: function (id, path) {
      if (cloud()) return (path ? sb().storage.from('ns-pitch-art').remove([path]) : Promise.resolve())
        .then(function () { return sb().from('ns_pitches').delete().eq('id', id).then(ok); });
      lw('ns_pitches', ls('ns_pitches', []).filter(function (x) { return x.id !== id; })); return Promise.resolve();
    }
  };
  window.WMNight = N;
})();
