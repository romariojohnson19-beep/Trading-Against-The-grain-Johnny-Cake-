/* Johnny and Dæv react to every play, the page takes your side, and three plays tell you how you trade. */
(function () {
  var root = document.documentElement, $ = function (i) { return document.getElementById(i); };
  var dav = $('p-dav'), jc = $('p-jc'), talk = $('talk'), pair = dav.parentNode, picks = [], KEY = 'wm_type';
  var POSE = { davIdle: 'dv-point', davPick: 'dv-wave', davWin: 'dv-point', davLose: 'dv-shock', davNone: 'dv-shrug', davWait: 'dv-think', jcIdle: 'jc-think', jcPick: 'jc-binoculars', jcWin: 'jc-wave', jcLose: 'jc-shrug', jcNone: 'jc-stand' };
  Object.keys(POSE).forEach(function (k) { new Image().src = 'media/' + POSE[k] + '.webp'; });
  function pose(el, k) { el.src = 'media/' + POSE[k] + '.webp'; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  function speak(w, t) { talk.hidden = !t; if (!t) return; talk.dataset.w = w; talk.textContent = t; talk.style.animation = 'none'; void talk.offsetWidth; talk.style.animation = ''; }
  function side(s) { if (s === 'johnny' || !s) delete root.dataset.side; else root.dataset.side = s; }
  document.addEventListener('sim:load', function (e) { pair.dataset.on = ''; pose(dav, 'davIdle'); pose(jc, 'jcIdle'); if (e.detail.i) speak('dav', e.detail.i === 1 ? 'This one’s mine.' : 'Easy. Get in.'); else speak(); });
  document.addEventListener('sim:pick', function (e) {
    var w = e.detail.who; side(w);
    pair.dataset.on = w === 'dav' ? 'dav' : w === 'johnny' ? 'jc' : '';
    if (w === 'dav') { pose(dav, 'davPick'); speak('dav', 'Finally. Let’s go.'); }
    else if (w === 'johnny') { pose(jc, 'jcPick'); speak('jc', 'Good. Now we watch.'); }
    else if (w === 'skip') { pose(dav, 'davWait'); speak('dav', 'You’re just gonna sit there?'); }
    else { pose(jc, 'jcPick'); speak('jc', 'Show me.'); }
  });
  document.addEventListener('sim:end', function (e) {
    var d = e.detail; pair.dataset.on = '';
    pose(dav, d.dav > 0 ? 'davWin' : d.dav < 0 ? 'davLose' : 'davNone'); pose(jc, d.johnny > 0 ? 'jcWin' : d.johnny < 0 ? 'jcLose' : 'jcNone');
    if (d.dav > d.johnny) speak('dav', 'What did I say?'); else if (d.johnny > 0) speak('jc', 'Worth the wait.'); else speak('jc', 'I lost that one too.');
    picks[d.i] = { who: d.who, good: d.good };
    if (d.i === d.of - 1 && picks.filter(Boolean).length === d.of) result();
  });
  var T = {
    dav: ['You trade like Dæv', 'You like the best price, and you’ll take the hit when it’s wrong. Watch where everybody’s stop sits before you do that again.', 2],
    johnny: ['You trade like Johnny', 'You’d sooner pay more and be sure. It keeps you out of some bad ones, and you’ll miss a few good ones too.', 1],
    skip: ['You’d rather sit out', 'Staying out costs nothing, and sometimes it’s the best call on the board. Try taking the next few and see how it feels.', 0],
    own: ['You do your own thing', 'You set your own entry and your own stop. The other 21 setups will show you if it holds up.', 1],
    mix: ['You switch sides', 'You didn’t trade the same way twice. That’s fine for now. Pick one way in and play it for ten setups.', 1]
  }, N = { dav: 'Dæv', johnny: 'Johnny', skip: 'Skip', own: 'Yours' };
  function result() {
    var c = {}, best = 'mix'; picks.forEach(function (p) { c[p.who] = (c[p.who] || 0) + 1; if (c[p.who] > 1) best = p.who; });
    side(best === 'mix' ? picks[picks.length - 1].who : best);
    show(best); try { localStorage.setItem(KEY, best); } catch (x) {}
  }
  function show(k) {
    var t = T[k], box = $('type'); if (!t) return; box.hidden = false; box.innerHTML = '';
    var h = document.createElement('h2'); h.textContent = t[0]; var p = document.createElement('p'); p.textContent = t[1]; box.append(h, p);
    var row = document.createElement('div'); row.className = 'picks';
    picks.forEach(function (x) { var s = document.createElement('span'); s.className = x.who; s.textContent = N[x.who]; var m = document.createElement('small'); m.textContent = x.good ? 'Good call' : 'Not this time'; s.appendChild(m); row.appendChild(s); });
    box.appendChild(row);
    var b = document.createElement('button'); b.className = 'b'; b.type = 'button'; b.textContent = 'Save this and keep playing'; b.onclick = function () { WMAuth.openModal({ mode: 'signup', redirect: 'members.html#sim' }); }; box.appendChild(b);
    var sh = document.createElement('button'); sh.className = 'send'; sh.type = 'button'; sh.textContent = 'Ask a friend how they trade';
    sh.onclick = function () { var d = { text: t[0] + '. How do you trade?', url: 'https://www.smartmoneystore.com/' }; if (navigator.share) navigator.share(d).catch(function () {}); else if (navigator.clipboard) navigator.clipboard.writeText(d.text + ' ' + d.url).then(function () { sh.textContent = 'Copied. Paste it to them'; }, function () {}); }; box.appendChild(sh);
    document.querySelectorAll('.clip em').forEach(function (x) { x.remove(); });
    var clip = document.querySelectorAll('.clip')[t[2]]; if (clip) { var em = document.createElement('em'); em.textContent = 'Start here'; clip.querySelector('span').appendChild(em); clip.parentNode.scrollLeft = clip.offsetLeft - clip.parentNode.offsetLeft - 20; }
  }
  // people who come back are greeted by how they traded last time
  try { var k = localStorage.getItem(KEY); if (T[k] && k !== 'mix') { document.querySelector('.top h1').textContent = T[k][0] + '. Still?'; document.querySelector('.top .say').textContent = 'That’s how it looked last time. Play them again and see if you’ve changed.'; } } catch (x) {}
})();
