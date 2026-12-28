/* Milo Fitness: one synchronized WebGL + ScrollTrigger opening scene.
   Requires GSAP and ScrollTrigger loaded before this file. */
(() => {
  const hero = document.querySelector('#hero');
  const photo = hero?.querySelector('.hero-bg');
  const content = hero?.querySelector('.hero-content');
  const hint = hero?.querySelector('.hero-scroll-hint');
  const opening = hero?.querySelector('.hero-opening');
  const scrollButton = opening?.querySelector('.hero-opening__scroll');
  const nav = document.getElementById('navbar');
  // The early head script prevents the original photograph flashing while
  // dependencies load. Every failure path restores the normal homepage.
  function releasePending() {
    clearTimeout(window.__miloIntroTimer);
    document.documentElement.classList.remove('milo-cinematic-pending');
  }
  if (!hero || !photo || !content || !opening || !window.gsap || !window.ScrollTrigger) {
    releasePending();
    return;
  }

  const gsap = window.gsap;
  const ScrollTrigger = window.ScrollTrigger;
  gsap.registerPlugin(ScrollTrigger);
  const mq = gsap.matchMedia();
  const CLEAN = '/static/images/UI/home_bg_clean.png';
  // Source photo dimensions and centers of the two plates, measured in photo pixels.
  const SOURCE = { width: 2014, height: 1068, left: [1331, 698], right: [1587, 798] };
  // Adjust after visually comparing against the original on your computer.
  const CALIBRATION = { x: 0, y: 0, scale: 1, yaw: -0.70 };

  mq.add('(min-width: 950px) and (pointer: fine) and (prefers-reduced-motion: no-preference)', () => {
    let disposed = false;
    let cleanup = () => {};
    init().catch(error => { cleanup(); releasePending(); console.warn('Milo cinematic hero: original image retained.', error); });
    return () => { disposed = true; cleanup(); releasePending(); };

    async function init() {
      const THREE = await import('https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js');
      const clean = new Image();
      clean.src = CLEAN;
      await clean.decode(); // No edited image? Keep the original homepage.
      if (disposed || window.__miloIntroExpired || window.scrollY > 80) {
        releasePending();
        return;
      }

      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.domElement.className = 'cinematic-canvas';
      renderer.domElement.setAttribute('aria-hidden', 'true');

      const scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 5000);
      camera.position.z = 2000;
      const hemi = new THREE.HemisphereLight(0xe8edf1, 0x47423e, 1.25);
      scene.add(hemi);
      const key = new THREE.DirectionalLight(0xf6f4ef, 2.2);
      key.position.set(200, 600, 400); scene.add(key);
      const fill = new THREE.DirectionalLight(0xc3d2e1, .8);
      fill.position.set(500, 160, 400); scene.add(fill);

      // Studio reflection environment: soft white panels, not another image asset.
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x343434);
      const panel = (w, h, x, y, z, intensity) => {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(intensity, intensity, intensity), side: THREE.DoubleSide }));
        mesh.position.set(x,y,z); mesh.lookAt(0,0,0); envScene.add(mesh);
      };
      panel(5,3,-4,5,3,3); panel(3,6,4,1,3,1.5); panel(6,2,0,-4,5,.8);
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTarget = pmrem.fromScene(envScene, 0.04);
      scene.environment = envTarget.texture;
      pmrem.dispose();
      envScene.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });

      const bar = makeBarbell(THREE);
      scene.add(bar);
      let width = 1, height = 1;
      let current = 0;
      let timeline, observer, skip;
      let active = false;

      clean.className = 'cinematic-clean';
      clean.alt = '';
      clean.setAttribute('aria-hidden', 'true');
      // The clean plate is stretched to the exact reference-image area, avoiding cover drift.
      clean.style.objectFit = 'fill';
      clean.style.inset = 'auto';
      const handMask = clean.cloneNode();
      handMask.className = 'cinematic-clean cinematic-hand-mask';
      const veil = document.createElement('div');
      veil.className = 'cinematic-veil';
      veil.setAttribute('aria-hidden','true');
      const shadow = document.createElement('div');
      shadow.className = 'cinematic-floor-shadow';
      shadow.setAttribute('aria-hidden','true');
      const shade = document.createElement('div');
      shade.className = 'cinematic-handoff-shade';
      shade.setAttribute('aria-hidden','true');
      photo.append(clean, veil, shadow, renderer.domElement, handMask, shade);
      const contextLost = (event) => { event.preventDefault(); cleanup(); };
      renderer.domElement.addEventListener('webglcontextlost', contextLost);

      function draw(progress) {
        if (disposed || !active) return;
        current = progress;
        // Recreate background-size: cover and background-position: center.
        const cover = Math.max(width / SOURCE.width, height / SOURCE.height);
        const imageW = SOURCE.width * cover, imageH = SOURCE.height * cover;
        const imageX = (width - imageW) / 2, imageY = (height - imageH) / 2;
        clean.style.left = `${imageX}px`; clean.style.top = `${imageY}px`;
        clean.style.width = `${imageW}px`; clean.style.height = `${imageH}px`;
        handMask.style.left = clean.style.left; handMask.style.top = clean.style.top;
        handMask.style.width = clean.style.width; handMask.style.height = clean.style.height;
        const dx = (SOURCE.right[0] - SOURCE.left[0]) * cover;
        const dy = (SOURCE.right[1] - SOURCE.left[1]) * cover;
        const angle = -Math.atan2(dy, dx);
        const targetX = imageX + (SOURCE.left[0] + SOURCE.right[0]) * cover / 2 + CALIBRATION.x * cover;
        const targetY = imageY + (SOURCE.left[1] + SOURCE.right[1]) * cover / 2 + CALIBRATION.y * cover;
        const targetScale = Math.hypot(dx, dy) / (2.40 * Math.cos(CALIBRATION.yaw)) * CALIBRATION.scale;
        const ease = (v) => { const t = THREE.MathUtils.clamp(v, 0, 1); return t * t * (3 - 2 * t); };
        // One continuous three-act sequence: fall, land, lift.
        const drop = THREE.MathUtils.clamp((progress - .035) / .205, 0, 1);
        const falling = drop * drop; // accelerating fall
        const bounceT = THREE.MathUtils.clamp((progress - .24) / .085, 0, 1);
        const bounce = Math.sin(bounceT * Math.PI) * height * .019;
        const travel = ease((progress - .34) / .46);
        const studioLight = ease((progress - .025) / .16);

        const startScale = Math.min(targetScale * 1.65, width * .42 / 3.5, height * .27 / .65);
        const startX = width * .50;
        const floorY = height - startScale * .67 - height * .075;
        const cx = THREE.MathUtils.lerp(startX, targetX, travel);
        let cy = progress < .24
          ? THREE.MathUtils.lerp(-startScale * 1.2, floorY, falling)
          : floorY - bounce;
        if (progress >= .34) {
          cy = THREE.MathUtils.lerp(floorY, targetY, travel) - Math.sin(travel * Math.PI) * height * .045;
        }
        bar.position.set(cx - width / 2, height / 2 - cy, 0);

        const dropRoll = THREE.MathUtils.lerp(.34, -.08, falling);
        const dropYaw = THREE.MathUtils.lerp(-.98, -.65, falling);
        bar.rotation.set(
          THREE.MathUtils.lerp(.08, 0, travel),
          THREE.MathUtils.lerp(dropYaw, CALIBRATION.yaw, travel),
          THREE.MathUtils.lerp(dropRoll, angle, travel),
          'ZYX'
        );
        bar.scale.setScalar(THREE.MathUtils.lerp(startScale, targetScale, travel));

        // The contact shadow strengthens as the falling bar reaches the floor,
        // then remains grounded as the model lifts toward the athlete.
        shadow.style.left = `${startX}px`;
        shadow.style.top = `${floorY + startScale * .59}px`;
        shadow.style.width = `${startScale * 3.1}px`;
        shadow.style.height = `${Math.max(12,startScale * .30)}px`;
        shadow.style.opacity = String(.96 * ease((drop - .55) / .45) * (1 - ease((progress - .34) / .35)));
        veil.style.setProperty('--studio-light', String(studioLight));

        // Reveal the photograph from right to left, not a ghostly full-frame fade.
        const reveal = ease((progress - .39) / .36);
        const edge = 115 - reveal * 145;
        veil.style.maskImage = `linear-gradient(to right, #000 ${edge - 15}%, transparent ${edge + 15}%)`;
        veil.style.opacity = reveal >= 1 ? '0' : '1';

        // No simultaneous real/CG bar: switch both layers in the same frame.
        // The local lighting dip conceals the geometry change.
        const swap = progress >= .83;
        clean.style.opacity = swap ? '0' : '1';
        renderer.domElement.style.opacity = swap ? '0' : String(ease((progress - .035) / .04));
        handMask.style.opacity = swap ? '0' : String(ease((progress - .67) / .13));
        const dip = ease((progress - .76) / .07) * (1 - ease((progress - .83) / .11));
        shade.style.left = `${targetX}px`;
        shade.style.top = `${targetY}px`;
        shade.style.width = `${imageW * .44}px`;
        shade.style.height = `${imageH * .56}px`;
        shade.style.opacity = String(dip * .94);
        renderer.render(scene, camera);
      }

      function resize() {
        const rect = photo.getBoundingClientRect();
        width = Math.max(1, rect.width); height = Math.max(1, rect.height);
        renderer.setSize(width,height,false);
        camera.left = -width/2; camera.right = width/2;
        camera.top = height/2; camera.bottom = -height/2;
        camera.updateProjectionMatrix();
        draw(current);
      }

      // Pace only the pinned introduction. Native scrolling elsewhere is unchanged.
      // A full queued intro traversal takes at least this long.
      const INTRO_MIN_MS = 2800;
      let paceTarget = null, paceFrame = 0, paceTime = 0, paceWritten = null, pacePosition = 0;
      const getTrigger = () => timeline?.scrollTrigger;
      const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

      function stopPace() {
        if (paceFrame) cancelAnimationFrame(paceFrame);
        paceFrame = 0;
        paceTarget = null;
        paceWritten = null;
      }

      function tickPace(now) {
        paceFrame = 0;
        const trigger = getTrigger();
        if (!active || !trigger || paceTarget === null) return stopPace();

        const y = window.scrollY;
        // Respect deliberate native scrolling (scrollbar dragging, Home/End).
        if (paceWritten !== null && Math.abs(y - paceWritten) > 4) return stopPace();
        const target = clamp(paceTarget, trigger.start, trigger.end);
        const remaining = target - pacePosition;
        const dt = clamp(now - paceTime, 1, 48);
        paceTime = now;
        const maxStep = Math.max(.1, (trigger.end - trigger.start) * dt / INTRO_MIN_MS);
        const next = Math.abs(remaining) <= maxStep
          ? target
          : pacePosition + Math.sign(remaining) * maxStep;
        pacePosition = next;
        window.scrollTo({top: next, behavior:'instant'});
        paceWritten = window.scrollY;
        ScrollTrigger.update();
        if (Math.abs(target - pacePosition) < .01) return stopPace();
        paceFrame = requestAnimationFrame(tickPace);
      }

      function paceTo(target) {
        const trigger = getTrigger();
        if (!active || !trigger) return;
        paceTarget = clamp(target, trigger.start, trigger.end);
        if (!paceFrame) {
          paceTime = performance.now();
          paceWritten = window.scrollY;
          pacePosition = paceWritten;
          paceFrame = requestAnimationFrame(tickPace);
        }
      }

      function routeScroll(delta) {
        const trigger = getTrigger();
        if (!active || !trigger || !delta) return false;
        const y = window.scrollY;
        if (y < trigger.start - 2 || y > trigger.end + 2) return false;
        // Release the page at the start and end of the cinematic section.
        if ((delta > 0 && y >= trigger.end - 1) ||
            (delta < 0 && y <= trigger.start + 1)) {
          stopPace();
          return false;
        }
        // Continue toward a queued destination; reversing cancels that queue.
        const sameDirection = paceTarget !== null &&
          Math.sign(paceTarget - y) === Math.sign(delta);
        paceTo((sameDirection ? paceTarget : y) + delta);
        return true;
      }

      function onWheel(event) {
        // Never interfere with browser zoom, horizontal gestures or noncancelable input.
        if (!event.cancelable || event.ctrlKey || event.shiftKey ||
            Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
        if (routeScroll(event.deltaY * unit)) event.preventDefault();
      }

      function onKey(event) {
        if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
        if (event.target instanceof Element &&
            event.target.closest('a, button, input, textarea, select, [contenteditable="true"]')) return;
        const distances = {
          ArrowDown: 80, ArrowUp: -80,
          PageDown: window.innerHeight * .85, PageUp: -window.innerHeight * .85,
          ' ': window.innerHeight * .85 * (event.shiftKey ? -1 : 1)
        };
        if (Object.prototype.hasOwnProperty.call(distances, event.key) &&
            routeScroll(distances[event.key])) event.preventDefault();
      }

      let tornDown = false;
      cleanup = () => {
        if (tornDown) return;
        tornDown = true;
        active = false;
        stopPace();
        window.removeEventListener('wheel', onWheel);
        window.removeEventListener('keydown', onKey);
        if (timeline) { timeline.scrollTrigger?.kill(true); timeline.kill(); }
        observer?.disconnect(); skip?.remove();
        hero.classList.remove('cinematic-ready');
        releasePending();
        clean.remove(); veil.remove(); shadow.remove(); handMask.remove(); shade.remove(); renderer.domElement.removeEventListener('webglcontextlost', contextLost);
        renderer.domElement.remove();
        gsap.set([content, ...content.children, ...content.querySelectorAll('.title-line')], { clearProps:'opacity,visibility,transform,transformOrigin' });
        if (hint) gsap.set(hint, { clearProps:'opacity,visibility' });
        if (nav) gsap.set(nav,{clearProps:'opacity,visibility'});
        if (scrollButton) scrollButton.removeEventListener('click', advance);
        gsap.set(opening, {clearProps:'opacity,visibility,transform'});
        bar.traverse(o => { if (o.isMesh) { o.geometry.dispose(); if (Array.isArray(o.material)) o.material.forEach(m => m.dispose()); else o.material.dispose(); } });
        envTarget.dispose(); renderer.dispose();
      };
      function advance() {
        if (!timeline?.scrollTrigger) return;
        const trigger = timeline.scrollTrigger;
        paceTo(trigger.start + (trigger.end - trigger.start) * .29);
      }
      hero.classList.add('cinematic-ready');
      active = true;
      const title = content.querySelectorAll('.title-line');
      const eyebrow = content.querySelector('.hero-eyebrow');
      const tagline = content.querySelector('.hero-tagline');
      const cta = content.querySelector('.hero-cta');
      // First scene is the centered studio opening.
      // Existing homepage copy and buttons appear with the real photograph.
      gsap.set(opening, { autoAlpha: 1, y: 0 });
      if (nav) gsap.set(nav,{autoAlpha:0});
      if (hint) gsap.set(hint,{autoAlpha:0});
      if (scrollButton) scrollButton.addEventListener('click', advance);
      gsap.set(content, { autoAlpha: 0, x: -22 });
      if (eyebrow) gsap.set(eyebrow, { opacity: 1 });
      gsap.set(title, { opacity: 1 });
      if (tagline) gsap.set(tagline, { opacity: 1 });
      if (cta) gsap.set(cta, { autoAlpha: 1, y: 0 });
      resize();
      observer = new ResizeObserver(resize); observer.observe(photo);
      const state = { progress: 0 };
      timeline = gsap.timeline({ scrollTrigger: {
        trigger: hero, start:'top top', end: '+=220%', pin: true, scrub: true,
        invalidateOnRefresh:true
      }});
      timeline.to(state, { progress:1, duration:1, ease:'none', onUpdate: () => draw(state.progress) }, 0);
      timeline.to(opening,{ autoAlpha:0, y:-12, duration:.10, ease:'power1.inOut' },.025);
      if (nav) timeline.to(nav,{ autoAlpha:1, duration:.16, ease:'power1.out' },.50);
      timeline.to(content,{ autoAlpha:1, x:0, duration:.27, ease:'power1.out' },.55);
      if (hint) timeline.to(hint,{autoAlpha:0,duration:.18},.70);
      skip = document.createElement('button'); skip.type='button'; skip.className='cinematic-skip'; skip.textContent='Skip intro';
      skip.addEventListener('click', () => { stopPace(); window.scrollTo({ top:timeline.scrollTrigger.end + 1, behavior:'instant' }); ScrollTrigger.update(); });
      hero.append(skip);
      gsap.set(skip,{autoAlpha:0});
      timeline.to(skip,{autoAlpha:1,duration:.12},.09);
      timeline.to(skip,{autoAlpha:0,duration:.12},.88);
      ScrollTrigger.refresh();
      window.addEventListener('wheel', onWheel, {passive:false});
      window.addEventListener('keydown', onKey);
      releasePending();
    }
  });

  function makeBarbell(T) {
    const group = new T.Group();
    const steel = new T.MeshStandardMaterial({color:0x9ca2a5, metalness:.9, roughness:.35});
    const rubber = new T.MeshStandardMaterial({color:0x161719, metalness:.15, roughness:.62});
    const edge = new T.MeshStandardMaterial({color:0x3b3e42, metalness:.45, roughness:.4});
    const add = (geometry, material, x=0,y=0,z=0) => { const mesh=new T.Mesh(geometry,material);mesh.position.set(x,y,z);group.add(mesh);return mesh; };
    const cylinder = (r1,r2,length,x,material) => { const mesh=add(new T.CylinderGeometry(r1,r2,length,48),material,x);mesh.rotation.z=Math.PI/2;return mesh; };
    // Curved EZ shaft, not a straight Olympic bar.
    const points = [[-1.70,0,0],[-.92,0,0],[-.67,.10,0],[-.37,.10,0],[0,-.07,0],[.37,.10,0],[.67,.10,0],[.92,0,0],[1.70,0,0]].map(p=>new T.Vector3(...p));
    add(new T.TubeGeometry(new T.CatmullRomCurve3(points),96,.050,16,false),steel);
    // Plate model with hand-grip holes.
    for (const sign of [-1,1]) {
      const x=sign*1.20;
      const shape=new T.Shape();shape.absarc(0,0,.59,0,Math.PI*2,false);
      for (let n=0;n<3;n++) {
        const theta=n*Math.PI*2/3+Math.PI/2;
        const hole = new T.Path();
        hole.absellipse(Math.cos(theta)*.37,Math.sin(theta)*.37,.10,.15,0,Math.PI*2,true,theta);
        shape.holes.push(hole);
      }
      const geom=new T.ExtrudeGeometry(shape,{depth:.105,bevelEnabled:true,bevelThickness:.025,bevelSize:.020,bevelSegments:3,curveSegments:32,steps:1});
      geom.translate(0,0,-.0525);
      const plate=add(geom,rubber,x);plate.rotation.y=Math.PI/2;
      const rim=add(new T.TorusGeometry(.562,.020,12,72),edge,x+sign*.060);rim.rotation.y=Math.PI/2;
      cylinder(.14,.14,.15,x,edge);
      cylinder(.086,.086,.54,sign*1.42,steel);
      cylinder(.092,.092,.035,sign*1.69,edge);
      cylinder(.16,.16,.065,sign*1.07,edge);
    }
    return group;
  }
})();
