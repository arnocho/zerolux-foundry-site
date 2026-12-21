// Classic head script. The page works with no script, and an interrupted build always
// returns the real elements to their normal positions. Coordinates are local to the hero.
(() => {
  const root = document.documentElement;
  const motion = matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
  const paper = matchMedia('print');
  if (!Element.prototype.animate) return;
  const one = selector => document.querySelector(selector);
  let layer, animations = [], deadline, replay, pressing = false;
  function finish() {
    deadline?.cancel();
    for (const animation of animations) animation.cancel();
    animations = [];
    layer?.remove();
    layer = null;
    pressing = false;
    root.classList.remove('priming', 'constructing');
  }
  if (motion.matches && !paper.matches && !location.hash && !document.hidden) {
    // Let a slow font or a blocked module fall back to the full page within 850 ms.
    deadline = root.animate(null, 850);
    deadline.onfinish = finish;
    root.classList.add('priming');
  }
  function build() {
    if (!motion.matches || document.hidden) return finish();
    if (layer) finish();
    deadline?.cancel();
    root.classList.add('constructing');
    try { assemble(); } catch { finish(); }
    root.classList.remove('priming');
  }
  function assemble() {
    const hero = one('.hero'), width = hero.clientWidth, height = hero.offsetHeight;
    const small = width <= 760, reach = Math.min(175, width * .16);
    const graphite = '#242226', orange = '#f0520b', violet = '#7654cc';
    const agent = root.lang === 'en' ? 'AI agent' : 'Agent IA';
    // Scale all delays and durations together so each cursor lands with its element.
    const lastFrame = 2420, pace = 4000 / lastFrame;
    const ease = 'cubic-bezier(.25,.78,.22,1)', move = 'cubic-bezier(.46,0,.18,1)';
    layer = document.createElement('div');
    layer.className = 'construction';
    layer.setAttribute('aria-hidden', 'true');
    layer.style.height = height + 'px';
    document.body.append(layer);
    function animate(el, frames, delay, duration, easing = ease) {
      const a = el.animate(frames, { delay:delay*pace, duration:duration*pace, fill:'both', easing });
      animations.push(a);
      return a;
    }
    const shift = (x, y) => 'translate3d(' + x + 'px,' + y + 'px,0)';
    function part(name, ink, x, y) {
      const el = document.createElement('div');
      el.className = name;
      el.style.setProperty('--ink', ink);
      el.style.left = x + 'px'; el.style.top = y + 'px';
      layer.append(el);
      return el;
    }
    function click(ink, x, y, at) {
      animate(part('drop', ink, x, y), [
        { transform:'scale(0)', opacity:0 }, { transform:'scale(.32)', opacity:.88, offset:.12 },
        { transform:'scale(1.3)', opacity:0 }
      ], at, Math.min(310, lastFrame-at));
    }
    function hand(name, ink, points) {
      const cursor = part('pointer', ink, 0, 0);
      cursor.innerHTML = '<svg class="builder" viewBox="0 0 28 32" fill="currentColor" stroke="white" stroke-width="1.8" stroke-linejoin="round"><path d="M1 1 4.7 27 11 20 16.8 30 22 27 16 17.3 26 16Z"/></svg>';
      const label = document.createElement('span'), role = document.createElement('span');
      label.className = 'agent';
      role.textContent = agent;
      label.append(name, role);
      cursor.append(label);
      if (ink === violet) cursor.classList.add('reverse');
      const begin = points[0][0], end = points.at(-1)[0];
      return animate(cursor, points.map(([t,x,y,opacity = 1]) => ({
        offset:(t-begin)/(end-begin), transform:shift(x,y), opacity, easing:move
      })), begin, end-begin, 'linear');
    }
    // The pointer and the frame share the same trajectory, right down to the grab point.
    function drag(node, ink, at, duration, dx, dy, grip = .84) {
      const { left, top:viewportY, width:w, height:h } = node.getBoundingClientRect();
      const top = viewportY + scrollY;
      dx = Math.max(12-left, Math.min(dx, width-left-w-12));
      const x = left + w * grip, y = top + h + 5;
      const frame = part('guide', ink, left-6, top-5);
      frame.style.width = w+12+'px'; frame.style.height = h+10+'px';
      frame.innerHTML = '<b></b>'.repeat(4);
      const path = [{ transform:shift(dx,dy) }, { transform:shift(0,0) }];
      for (const el of [node, frame]) animate(el, path, at, duration, move);
      animate(node, [{opacity:0},{opacity:1}], at-65, 165);
      animate(frame, [{opacity:0},{opacity:.8,offset:.12},{opacity:.8,offset:.76},{opacity:0}], at-45, duration+230);
      click(ink, x, y, at+duration);
      return [[at, x+dx, y+dy], [at+duration, x, y]];
    }
    function place(el, at, dx, dy) {
      animate(el, [{opacity:0,transform:shift(dx,dy)}, {opacity:1,transform:shift(0,0)}], at, 350);
    }
    const heading = one('#titre'), bounds = heading.getBoundingClientRect();
    const left = drag(one('header .brand'), graphite, 165, 440, small ? 12 : reach, 40, small ? .45 : .84);
    const title = drag(heading, orange, 235, 575, -reach*.75, 58, .81);
    const right = drag(one('header .repo'), violet, 305, 455, small ? -8 : -reach*.64, 40, small ? .75 : .56);
    const primary = drag(one('.hero .button'), orange, 1120, 440, -reach*.55, 59, small ? .36 : .19);
    const secondary = drag(one('.hero .pale'), violet, 1180, 425, reach*.5, 48, small ? .62 : .81);
    const logos = [...hero.querySelectorAll('.logos>span')];
    const last = logos.at(-1).getBoundingClientRect(), first = logos[0].getBoundingClientRect();
    // The label sits below Ada on mobile and extends to her right on larger screens.
    const rail = Math.max(first.bottom, last.bottom) + scrollY + 18;
    const end = Math.min(width - (small ? 56 : 132), last.right-10);
    // Let Lou fade out and reappear beside the button when the name won't fit past the title.
    const edge = width - (small ? 56 : 18);
    const detour = edge - bounds.right < 145
      ? [[915,edge,right[1][2]+12,0], [990,edge,secondary[0][2]-40,0]]
      : [[855,edge,right[1][2]+10], [985,edge,bounds.bottom+scrollY+12]];
    hand('Sam', graphite, [[25, width*.32, height*.22,0], ...left, [835,width*.37,60],
      [1130,width*.55,65], [1360,width*.62,61,0]]);
    const lastHand = hand('Ada', orange, [[55,width*.31,height*.47,0], ...title, ...primary,
      [1840,Math.max(56,first.left),rail], [2200,end,rail], [lastFrame,end,rail,0]]);
    hand('Lou', violet, [[115,edge,98,0], ...right, ...detour, ...secondary,
      [1850,Math.min(edge,width*.84),secondary[1][2]+12], [2110,edge,secondary[1][2]+4,0]]);
    [...document.querySelectorAll('#links a, header .menu, header .lang')].forEach((el,i) =>
      place(el, 470+i*65, -20, 7));
    place(one('.intro p'), 985, 0, 16);
    animate(one('.hero .mist'), [{opacity:0}, {opacity:1}], 685, 1200, 'ease-in-out');
    place(one('.tools p'), 1740, 0, 14);
    logos.forEach((logo,i) => place(logo, 1800+i*52, small ? -8 : -20, 20));
    click(orange, end, rail, 2200);
    lastHand.onfinish = finish;
  }
  const interrupt = () => { if (layer || root.classList.contains('priming')) finish(); };
  // Hold a moving link under the pointer until the browser has dispatched the click.
  addEventListener('pointerdown', event => {
    if (!layer || !event.target.closest?.('header a,header button,.hero a')) return interrupt();
    pressing = true;
    for (const animation of animations) animation.pause();
  }, { passive:true });
  addEventListener('focusin', () => { if (!pressing) interrupt(); });
  addEventListener('pointerup', () => { if (pressing) requestAnimationFrame(interrupt); });
  for (const event of ['pointercancel','keydown','scroll','resize','beforeprint','pagehide','blur'])
    addEventListener(event, interrupt, { passive:true });
  document.addEventListener('visibilitychange', interrupt);
  paper.addEventListener('change', interrupt);
  motion.addEventListener('change', () => { finish(); if (replay) replay.hidden = !motion.matches; });
  document.addEventListener('DOMContentLoaded', async () => {
    replay = one('.rebuild');
    replay.hidden = !motion.matches;
    replay.addEventListener('click', build);
    if (!root.classList.contains('priming')) return;
    await document.fonts.ready;
    if (root.classList.contains('priming') && !scrollY) build();
    else finish();
  });
})();
