{
  let fake = false;
  const b = document.body, lines = [...document.querySelectorAll('.ln')];
  const shots = [...document.querySelectorAll('.cphone img')];
  const focusAt = +(b.dataset.focus || .5); // where on screen the sharp reading line sits (0 top, 1 bottom)
  const band = +(b.dataset.band || .15), reach = +(b.dataset.reach || .34);
  let raf = 0;
  const tick = () => {
    raf = 0;
    const h = innerHeight, mid = h * focusAt;
    b.classList.toggle('atend', scrollY + innerHeight > document.documentElement.scrollHeight - innerHeight * .45);
    b.classList.toggle('scrolled', fake || scrollY > h * .3);
    let best = null, bestD = 9;
    for (const l of lines) {
      const r = l.getBoundingClientRect();
      const dist = Math.abs(r.top + r.height / 2 - mid);
      const d = Math.min(1, Math.max(0, (dist - band * h) / (reach * h)));
      l.style.setProperty('--d', d.toFixed(3));
      if (d < .12) l.querySelectorAll('.x').forEach(x => x.style.setProperty('--cut', 1));
      if (d < bestD) { bestD = d; best = l; }
    }
    if (shots.length && best && best.dataset.shot) shots.forEach((s, i) => s.classList.toggle('on', i === +best.dataset.shot));
  };
  addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(tick); }, { passive: true });
  addEventListener('resize', tick);
  // preview hook for screenshots: #s fakes a scrolled view without scrolling the window
  fake = location.hash.startsWith('#s');
  if (fake) { const t = document.querySelector('.track'); if (t) t.style.transform = `translateY(${-innerHeight * (+location.hash.slice(2) || 1.75)}px)`; }
  tick();
  // like frenzy: hovering "get the app" pulls every line into focus
  const cta = document.querySelector('.cta');
  if (cta && b.dataset.hoverfocus !== 'off') {
    cta.addEventListener('mouseenter', () => b.classList.add('focus'));
    cta.addEventListener('mouseleave', () => b.classList.remove('focus'));
  }
}
