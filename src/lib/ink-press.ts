/* r13 ink-press: the central SVG engraving read "too clean and vector-sharp" (jury gap
   across 3 rounds). An inline SVG filter gives the linework real letterpress physics:
   1. turbulence displacement — microscopic ink-spread wobble on every stroke
   2. roughen — edge raggedness like ink biting into rough stock
   The drop-shadow groove pair from r10 stays. Applied via .heat-engraving/.hero-engraving
   { filter: url(#ink-press) ... } in CardArt.svelte. Defined once in index.html so both
   the play card and stage mode reference the same def. */
if (typeof document !== 'undefined' && !document.getElementById('ink-press-defs')) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `<svg id="ink-press-defs" aria-hidden="true" focusable="false" width="0" height="0" style="position:absolute">
    <defs>
      <filter id="ink-press" x="-4%" y="-4%" width="108%" height="108%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="0.9" xChannelSelector="R" yChannelSelector="G" result="disp" />
        <feTurbulence type="fractalNoise" baseFrequency="0.42" numOctaves="3" seed="9" result="r" />
        <feDisplacementMap in="disp" in2="r" scale="1.1" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </defs>
  </svg>`;
  document.body.appendChild(wrap);
}
