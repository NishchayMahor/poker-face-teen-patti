'use strict';
// Original SVG portraits for the two AI players. Eyes carry class="eye"
// so CSS can narrow them while they read you.

const bittu = `
<svg viewBox="0 0 100 100" role="img" aria-label="Bittu Mama">
  <circle cx="50" cy="50" r="48" fill="#2a2650"/>
  <path d="M18 100 Q20 76 50 74 Q80 76 82 100Z" fill="#f2efe4"/>
  <path d="M44 74 L50 86 L56 74Z" fill="#d9d3c0"/>
  <ellipse cx="50" cy="48" rx="24" ry="27" fill="#b9805a"/>
  <path d="M26 44 Q24 30 32 34 Q30 42 30 48Z M74 44 Q76 30 68 34 Q70 42 70 48Z" fill="#c9c4bb"/>
  <ellipse cx="24" cy="50" rx="4" ry="6" fill="#a8704c"/><ellipse cx="76" cy="50" rx="4" ry="6" fill="#a8704c"/>
  <circle cx="40" cy="47" r="8" fill="none" stroke="#2b2b2b" stroke-width="2"/>
  <circle cx="60" cy="47" r="8" fill="none" stroke="#2b2b2b" stroke-width="2"/>
  <path d="M48 47 h4" stroke="#2b2b2b" stroke-width="2"/>
  <ellipse class="eye" cx="40" cy="47" rx="2.4" ry="2.8" fill="#1b1b1b"/>
  <ellipse class="eye" cx="60" cy="47" rx="2.4" ry="2.8" fill="#1b1b1b"/>
  <path d="M34 37 q6 -4 12 0 M54 37 q6 -4 12 0" stroke="#d8d3ca" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  <path d="M50 50 q-3 8 0 10" stroke="#8d5a3c" stroke-width="2" fill="none"/>
  <path d="M34 62 Q42 56 50 60 Q58 56 66 62 Q58 66 50 63 Q42 66 34 62Z" fill="#e8e4dc"/>
  <path d="M44 68 q6 3 12 0" stroke="#7a4a30" stroke-width="2" fill="none" stroke-linecap="round"/>
</svg>`;

const dolly = `
<svg viewBox="0 0 100 100" role="img" aria-label="Dolly Aunty">
  <circle cx="50" cy="50" r="48" fill="#2a2650"/>
  <circle cx="50" cy="20" r="11" fill="#1a1414"/>
  <path d="M16 100 Q18 74 50 72 Q82 74 84 100Z" fill="#d6336c"/>
  <path d="M60 74 L84 100 L72 100 L54 76Z" fill="#e2b04a"/>
  <ellipse cx="50" cy="49" rx="23" ry="26" fill="#c98d68"/>
  <path d="M27 46 Q26 22 50 22 Q74 22 73 46 Q68 32 50 31 Q32 32 27 46Z" fill="#1a1414"/>
  <circle cx="26" cy="58" r="4" fill="#e2b04a"/><circle cx="74" cy="58" r="4" fill="#e2b04a"/>
  <circle cx="50" cy="39" r="3.2" fill="#b3122e"/>
  <path d="M36 42 q6 -3 11 0 M53 42 q6 -3 11 0" stroke="#1a1414" stroke-width="2" fill="none" stroke-linecap="round"/>
  <ellipse class="eye" cx="41" cy="48" rx="3" ry="2.6" fill="#1b1b1b"/>
  <ellipse class="eye" cx="59" cy="48" rx="3" ry="2.6" fill="#1b1b1b"/>
  <path d="M37 47 l-3 -2 M63 47 l3 -2" stroke="#1b1b1b" stroke-width="1.5"/>
  <path d="M50 51 q-2 6 1 8" stroke="#9c6446" stroke-width="1.8" fill="none"/>
  <circle cx="53" cy="56" r="1.2" fill="#e2b04a"/>
  <path d="M42 64 Q50 70 58 64 Q50 67 42 64Z" fill="#a3203f"/>
</svg>`;

module.exports = { bittu, dolly };
