function getBotReply(input) {
  const text = (input || '').toLowerCase().trim();
  if (!text) return { type: "text", content: "Hech narsa yozilmadi." };

   // --- MATH HANDLER: paste this BEFORE the `switch (true)` ---
  // (after `const text = ...` and `if (!text) ...`)

  // 1) Two common regexes: symbol-based (5+8, 5 / 8 nechi) and Uzbek-wordish (5 ga 8 qosh)
  const mathSymbolRe = /^\s*([-+]?\d+(?:\.\d+)?)\s*([+\-×xX*\/])\s*([-+]?\d+(?:\.\d+)?)(?:\s*(?:[\?=]|nechi|qancha|nechchi).*)?$/i;
  const mathUzRe = /^\s*([-+]?\d+(?:\.\d+)?)\s*(?:ga|bilan|dan)?\s*([-+]?\d+(?:\.\d+)?)(?:\s+(qo'?sh|qosh|qo'sh|qoshsa|qoshganda|ayir|ayirish|ayirsa|kopaytir|kopaytirish|kop|ko'paytir|bo'lin|bolin|bolish|bo'lish|nechi|qancha|plus|minus|times|divide).*)?$/i;

  let m = text.match(mathSymbolRe);
  let aRaw, opRaw, bRaw;

  if (m) {
    // symbol case: groups 1=numA, 2=operator symbol, 3=numB
    aRaw = m[1];
    opRaw = m[2];
    bRaw = m[3];
  } else {
    m = text.match(mathUzRe);
    if (m) {
      // Uzbek-wordish case: groups 1=numA, 2=numB, 3=maybe operator word
      aRaw = m[1];
      bRaw = m[2];
      opRaw = m[3] || ''; // may be undefined
    }
  }

  if (m) {
    // Normalize operator
    let op = null;
    if (/[+\-×xX*\/]/.test(opRaw)) {
      op = (opRaw === '×' || opRaw.toLowerCase() === 'x') ? '*' : opRaw;
    } else {
      const w = (opRaw || '').toLowerCase();
      if (/qo'?sh|qosh|plus|add/.test(w)) op = '+';
      else if (/ayir|minus|subtract|ayirish|ayirsa/.test(w)) op = '-';
      else if (/kopaytir|times|copy|ko'paytir|kop/.test(w)) op = '*';
      else if (/bo'lin|bolin|divide|bo'lish|bo\.?lish/.test(w)) op = '/';
      // if operator word was missing (e.g. "5 ga 8"), we prefer to accept explicit only;
      // but if user typed symbol we already matched above.
    }

    // parse numbers — decide whether to use BigInt for integer-only big numbers
    const isIntA = /^[-+]?\d+$/.test(aRaw);
    const isIntB = /^[-+]?\d+$/.test(bRaw);
    const useBigInt = isIntA && isIntB && (aRaw.length > 15 || bRaw.length > 15); // heuristic

    // Helper: produce decimal from BigInt division with fixed digits
    function bigIntDivToDecimal(aBig, bBig, digits = 12) {
      if (bBig === 0n) return null;
      const sign = (aBig < 0n) !== (bBig < 0n) ? '-' : '';
      aBig = aBig < 0n ? -aBig : aBig;
      bBig = bBig < 0n ? -bBig : bBig;
      const intPart = aBig / bBig;
      let rem = aBig % bBig;
      if (rem === 0n) return sign + intPart.toString();
      let frac = '';
      for (let i = 0; i < digits; i++) {
        rem *= 10n;
        const d = rem / bBig;
        frac += d.toString();
        rem = rem % bBig;
        if (rem === 0n) { i++; break; }
      }
      // trim trailing zeros
      frac = frac.replace(/0+$/, '');
      return sign + intPart.toString() + (frac ? '.' + frac : '');
    }

    // Format function for JS numbers (avoid scientific)
    function fmtNumber(n) {
      if (!isFinite(n)) return String(n);
      // if integer
      if (Math.abs(Math.round(n) - n) < 1e-12) return String(Math.round(n));
      // else show up to 12 significant decimals trimmed
      let s = Number(n).toFixed(12);
      s = s.replace(/\.?0+$/, '');
      return s;
    }

    // Now compute
    if (useBigInt && (op === '+' || op === '-' || op === '*' || op === '/')) {
      try {
        const aBig = BigInt(aRaw);
        const bBig = BigInt(bRaw);

        const intro = { type: "text", content: "Keling, bosqichma-bosqich tekshirib chiqamiz:" };
        if (op === '+') {
          const res = aBig + bBig;
          return [
            intro,
            { type: "text", content: `${aRaw} ga ${bRaw} qo'shamiz.` },
            { type: "text", content: `${aRaw} + ${bRaw} = ${res.toString()}. ✅` },
            { type: "text", content: `Javob: ${res.toString()}` }
          ];
        }
        if (op === '-') {
          const res = aBig - bBig;
          return [
            intro,
            { type: "text", content: `${aRaw} dan ${bRaw} ayiramiz.` },
            { type: "text", content: `${aRaw} - ${bRaw} = ${res.toString()}. ✅` },
            { type: "text", content: `Javob: ${res.toString()}` }
          ];
        }
        if (op === '*') {
          const res = aBig * bBig;
          return [
            intro,
            { type: "text", content: `${aRaw} ni ${bRaw} ga ko'paytiramiz.` },
            { type: "text", content: `${aRaw} * ${bRaw} = ${res.toString()}. ✅` },
            { type: "text", content: `Javob: ${res.toString()}` }
          ];
        }
        if (op === '/') {
          if (bBig === 0n) {
            return [{ type: "text", content: "Nolga bo'lib bo'lmaydi." }];
          }
          const decimal = bigIntDivToDecimal(aBig, bBig, 12);
          // If decimal is null (shouldn't), fallback
          return [
            intro,
            { type: "text", content: `${aRaw} bo'lingan ${bRaw} barobar ?` },
            { type: "text", content: `${aRaw} / ${bRaw} = ${decimal ? decimal + '.' : ''} aniq javob✅` },
            { type: "text", content: `Javob aniq` }
          ];
        }
      } catch (err) {
        // fall through to normal number handling if BigInt failed
      }
    } else {
      // Use normal Number parsing
      const aNum = parseFloat(aRaw);
      const bNum = parseFloat(bRaw);
      const intro = { type: "text", content: "Keling, bosqichma-bosqich tekshirib chiqamiz:" };

      if (op === '+') {
        const res = aNum + bNum;
        return [
          intro,
          { type: "text", content: `${aRaw} ga ${bRaw} qo'shamiz.` },
          { type: "text", content: `${aRaw} + ${bRaw} = ${fmtNumber(res)}. ✅` },
          { type: "text", content: `Javob: ${fmtNumber(res)}` }
        ];
      }
      if (op === '-') {
        const res = aNum - bNum;
        return [
          intro,
          { type: "text", content: `${aRaw} dan ${bRaw} ayiramiz.` },
          { type: "text", content: `${aRaw} - ${bRaw} = ${fmtNumber(res)}. ✅` },
          { type: "text", content: `Javob: ${fmtNumber(res)}` }
        ];
      }
      if (op === '*') {
        const res = aNum * bNum;
        return [
          intro,
          { type: "text", content: `${aRaw} ni ${bRaw} ga ko'paytiramiz.` },
          { type: "text", content: `${aRaw} * ${bRaw} = ${fmtNumber(res)}. ✅` },
          { type: "text", content: `Javob: ${fmtNumber(res)}` }
        ];
      }
      if (op === '/') {
        if (Math.abs(bNum) < 1e-15) {
          return [{ type: "text", content: "Nolga bo'lib bo'lmaydi." }];
        }
        const res = aNum / bNum;
        return [
          intro,
          { type: "text", content: `${aRaw} bo'lingan ${bRaw} barobar ?` },
          { type: "text", content: `${aRaw} / ${bRaw} = ${fmtNumber(res)}. ✅` },
          { type: "text", content: `Javob: ${fmtNumber(res)}` }
        ];
      }
    }
    // if we matched numbers but couldn't deduce operator:
    return { type: "text", content: "Amalni aniqlay olmadim — iltimos + - * yoki / belgisi yoki 'qosh', 'ayir', 'kopaytir', 'bo'lin' so'zlaridan birini ishlating." };
  }
  // --- end MATH HANDLER ---

  switch (true) {
    case text.includes('salom'):
      return { type: "text", content: "Salom! Qanday yordam bera olaman?" };

    // 2+2 yoki ikki qo‘sh ikki savollari
    case /2\s*\+\s*2/.test(text):
    case text.includes('2+2'):
    case text.includes('ikki qoshu ikki'):
    case text.includes('ikki qo\'sh ikki'):
    case text.includes('2 ga 2'):
    case text.includes('ikki qoshiq ikki'):
      return [
        { type: "text", content: "Keling, bosqichma-bosqich tekshirib chiqamiz:" },
        { type: "text", content: "2 ga 2 qo‘shamiz." },
        { type: "text", content: "2 + 2 = 4. ✅" },
        { type: "text", content: "Javob: 4" }
      ];

   // --- paste this into your getBotReply switch/ifs ---
case text.includes('google'):
case text.includes('qidiruv'):
case text.includes('qidiruv sahifa'):
case text.includes('google qidiruv'):
  return [
    { type: "text", content: "Mana Google uslubidagi professional qidiruv sahifasi (single-file HTML):" },
    { type: "code", content: `<!doctype html>

<html lang="uz">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Google Style Search — Juda Professional Demo</title>
  <meta name="description" content="Google uslubidagi juda professional qidiruv sahifasi demo." />
  <style>
    :root{
      --bg:#fff;--text:#202124;--muted:#5f6368;--accent:#1a73e8;--shadow:0 4px 14px rgba(0,0,0,0.1);
      font-family:'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
    }
    *{box-sizing:border-box;margin:0;padding:0}
    html,body{height:100%;background:var(--bg);color:var(--text)}
    body{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:40px}
    .topbar{position:absolute;top:0;left:0;width:100%;padding:12px 24px;display:flex;justify-content:flex-end;align-items:center;gap:18px;font-size:14px;color:var(--muted)}
    .topbar a{text-decoration:none;color:var(--muted)}
    .topbar a:hover{color:var(--text)}
    .logo{font-size:72px;font-weight:700;letter-spacing:-1px;margin-bottom:24px;}
    .logo span:nth-child(1){color:#4285F4}
    .logo span:nth-child(2){color:#EA4335}
    .logo span:nth-child(3){color:#FBBC05}
    .logo span:nth-child(4){color:#4285F4}
    .logo span:nth-child(5){color:#34A853}
    .logo span:nth-child(6){color:#EA4335}
    .searchbar{display:flex;align-items:center;justify-content:space-between;width:100%;max-width:640px;background:#fff;border:1px solid #dadce0;border-radius:24px;padding:6px 12px;box-shadow:var(--shadow)}
    .searchbar input{flex:1;border:none;outline:none;font-size:16px;padding:10px}
    .searchbar .icons{display:flex;align-items:center;gap:12px;color:var(--muted)}
    .searchbar .icons span{cursor:pointer}
    .buttons{margin-top:24px;display:flex;gap:12px;justify-content:center}
    .buttons button{padding:10px 18px;border:none;border-radius:6px;background:#f8f9fa;color:#3c4043;font-size:14px;cursor:pointer;transition:.2s}
    .buttons button:hover{background:#f1f3f4}
    .results{margin-top:40px;width:100%;max-width:680px;text-align:left}
    .result{margin-bottom:24px}
    .result .link{font-size:14px;color:var(--muted)}
    .result a{font-size:18px;font-weight:500;color:#1a0dab;text-decoration:none}
    .result a:hover{text-decoration:underline}
    .result .desc{margin-top:4px;color:#4d5156;font-size:14px;line-height:1.4}
    .footer{margin-top:auto;padding:24px;font-size:13px;color:var(--muted);text-align:center;border-top:1px solid #e4e4e4;width:100%}
    @media(max-width:600px){.logo{font-size:56px}.searchbar{max-width:90%}}
  </style>
</head>
<body>
  <div class="topbar">
    <a href="#">Gmail</a>
    <a href="#">Rasmlar</a>
    <a href="#">Kirish</a>
  </div>
  <div class="logo"><span>G</span><span>o</span><span>o</span><span>g</span><span>l</span><span>e</span></div>
  <div class="searchbar" role="search">
    <input id="q" placeholder="Qidiruvni kiriting..." aria-label="Qidiruv maydoni" />
    <div class="icons">
      <span title="Ovozli qidiruv">🎤</span>
      <span title="Rasm orqali qidiruv">📷</span>
    </div>
  </div>
  <div class="buttons">
    <button id="searchBtn">Google Qidiruvi</button>
    <button id="luckyBtn">Omadimni sinab ko‘rish</button>
  </div>
  <div class="results" id="results"></div>
  <div class="footer">© 2025 Google Demo — Qidiruv interfeysi namunasi. Vaqt: <span id="time"></span></div>
  <script>
    document.getElementById('time').textContent=new Date().toLocaleString('uz-UZ');
    function renderResults(q){
      const mock=[
        {title:q+" rasmiy sahifasi",link:"https://www.example.com/"+encodeURIComponent(q),desc:"Bu sahifa qidiruv natijalari namunasi sifatida ko‘rsatilmoqda."},
        {title:q+" — Wikipedia",link:"https://uz.wikipedia.org/wiki/"+encodeURIComponent(q),desc:"Ensiklopedik ma’lumot (demo)."},
        {title:"Yangiliklar: "+q,link:"https://news.example.com/search?q="+encodeURIComponent(q),desc:"So‘nggi yangiliklar namoyishi (demo)."}
      ];
      const res=document.getElementById('results');res.innerHTML='';
      mock.forEach(m=>{
        const div=document.createElement('div');div.className='result';
        div.innerHTML=\`<div class='link'>\${m.link}</div><a href='\${m.link}' target='_blank'>\${m.title}</a><div class='desc'>\${m.desc}</div>\`;
        res.appendChild(div);
      });
    }
    function doSearch(){const q=document.getElementById('q').value.trim();if(!q)return;window.open('https://www.google.com/search?q='+encodeURIComponent(q),'_blank');renderResults(q);}
    document.getElementById('searchBtn').addEventListener('click',doSearch);
    document.getElementById('luckyBtn').addEventListener('click',()=>{const q=document.getElementById('q').value.trim();if(!q)return;window.open('https://www.google.com/search?btnI=1&q='+encodeURIComponent(q),'_blank');});
    document.getElementById('q').addEventListener('keydown',(e)=>{if(e.key==='Enter')doSearch();});
  </script>
</body>
</html>` }
  ];
    // --- Paste this inside switch(true) in uzbgptanswers.js ---

// Triggers: ios, iphone, ayos, ayphon, ayfon, + "yasa" variants
case text.includes('ios'):
case text.includes('iphone'):
case text.includes('iphone 17'):
case text.includes('ios yasa'):
case text.includes('iphone yasa'):
case text.includes('ayos'):
case text.includes('ayos'):
case text.includes('ayphon'):
case text.includes('ayfon'):
case text.includes('ayos yasa'):
case text.includes('ayphon yasa'):
case text.includes('ayfon yasa'):
  return [
    { type: "text", content: "Zo‘r — Mana iPhone-uslubidagi single-file HTML (copy/run qiling):" },
    { type: "code", content: `<!doctype html>
<html lang="uz">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>iPhone 17 Pro — Simulated UI (Single-file)</title>
  <meta name="description" content="iPhone 17 Pro style web UI mock — dynamic island, control center, widgets, app grid, translucent sheets." />
  <style>
    /* iPhone 17 Pro inspired single-file CSS */
    :root{
      --bg:#0b1020;
      --card:#0f1724;
      --glass:rgba(255,255,255,0.06);
      --muted:#9aa4b2;
      --accent:#0a84ff;
      --radius:18px;
      --safe-top:env(safe-area-inset-top);
      --safe-bottom:env(safe-area-inset-bottom);
      font-family: -apple-system, SF Pro Text, "Segoe UI", Roboto, 'Helvetica Neue', Arial;
    }
    *{box-sizing:border-box}
    html,body{height:100%;margin:0;background:linear-gradient(180deg,#071026 0%, #071826 60%);color:#e6eef8}
    body{padding-top:calc(var(--safe-top) + 12px);padding-bottom:calc(var(--safe-bottom) + 80px);display:flex;justify-content:center}

    /* mock phone container */
    .phone{width:430px;max-width:94vw;border-radius:36px;padding:18px;background:linear-gradient(180deg, rgba(255,255,255,0.03), rgba(255,255,255,0.01));box-shadow:0 30px 80px rgba(2,6,23,0.7);border:1px solid rgba(255,255,255,0.03);overflow:hidden}

    /* status bar */
    .status{display:flex;justify-content:space-between;align-items:center;padding:6px 10px;font-size:13px;color:var(--muted)}
    .status .left, .status .right{display:flex;gap:8px;align-items:center}

    /* Dynamic Island (center) */
    .dynamic-island{margin:12px auto 18px;display:flex;align-items:center;justify-content:center}
    .island{
      width:220px;height:44px;border-radius:22px;background:linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.02));
      backdrop-filter: blur(10px);display:flex;align-items:center;gap:12px;padding:8px 14px;color:#fff;box-shadow:0 8px 24px rgba(2,6,23,0.6);border:1px solid rgba(255,255,255,0.04)
    }
    .island .app{width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,var(--accent),#00d4ff);font-weight:700}
    .island .text{font-size:14px;font-weight:600}

    /* main content area */
    .content{padding:6px}
    .searchbar{display:flex;gap:10px;align-items:center;margin:8px 0}
    .searchbar input{flex:1;padding:12px;border-radius:14px;border:none;background:rgba(255,255,255,0.03);color:#dbe9ff;font-size:15px}

    /* widgets row */
    .widgets{display:flex;gap:12px;margin-top:8px}
    .widget{flex:1;background:linear-gradient(180deg, rgba(255,255,255,0.02), rgba(255,255,255,0.01));padding:14px;border-radius:16px;border:1px solid rgba(255,255,255,0.03);}
    .widget h4{margin:0 0 6px 0;font-size:13px}
    .widget p{margin:0;color:var(--muted);font-size:12px}

    /* app grid */
    .apps{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-top:14px}
    .app{background:linear-gradient(180deg, rgba(255,255,255,0.02), rgba(255,255,255,0.01));border-radius:14px;padding:14px;text-align:center;border:1px solid rgba(255,255,255,0.03);cursor:pointer;transition:transform .15s ease}
    .app:active{transform:scale(.98)}
    .icon{width:64px;height:64px;border-radius:16px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:20px;color:white;box-shadow:0 8px 20px rgba(2,6,23,0.6)}
    .app .label{margin-top:8px;font-size:12px;color:var(--muted)}

    /* floating dock */
    .dock{position:relative;margin-top:18px;background:linear-gradient(180deg, rgba(255,255,255,0.02), rgba(255,255,255,0.01));backdrop-filter:blur(8px);padding:10px;border-radius:20px;border:1px solid rgba(255,255,255,0.03);display:flex;gap:12px;justify-content:center}
    .dock .dock-app{width:56px;height:56px;border-radius:14px;display:flex;align-items:center;justify-content:center}

    /* control center sheet */
    .sheet{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(var(--safe-bottom) + 18px);width:420px;max-width:94vw;border-radius:22px;padding:16px;background:linear-gradient(180deg, rgba(10,12,20,0.9), rgba(6,8,12,0.7));box-shadow:0 30px 80px rgba(2,6,23,0.7);display:none}
    .sheet .controls{Display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
    .control{padding:14px;border-radius:12px;background:linear-gradient(180deg,rgba(255,255,255,0.02),rgba(255,255,255,0.01));text-align:center}
    .control small{display:block;color:var(--muted);font-size:12px;margin-top:6px}

    /* home indicator */
    .home-indicator{position:fixed;left:50%;transform:translateX(-50%);bottom:8px;width:134px;height:6px;background:rgba(255,255,255,0.08);border-radius:999px}

    /* modal overlay */
    .overlay{position:fixed;inset:0;background:linear-gradient(180deg, rgba(4,6,12,0.5), rgba(2,4,8,0.6));display:none;align-items:center;justify-content:center}
    .modal{background:linear-gradient(180deg,#0b1220,#07101a);padding:18px;border-radius:16px;width:88%;max-width:420px;border:1px solid rgba(255,255,255,0.04)}
    .modal h3{margin:0 0 8px 0}
    .modal p{color:var(--muted);margin:0 0 14px 0}
    .btn{display:inline-block;padding:10px 14px;border-radius:12px;border:none;background:var(--accent);color:white;font-weight:600}

    /* small screens tweak */
    @media (max-width:380px){.apps{grid-template-columns:repeat(3,1fr)}.island{width:180px}}
  </style>
</head>
<body>
  <div class="phone" role="application" aria-label="iPhone 17 Pro mock">

    <div class="status" aria-hidden="false">
      <div class="left"><span>◷</span><span>12:41</span></div>
      <div class="right"><span>🔋 88%</span><span>📶</span></div>
    </div>

    <div class="dynamic-island">
      <div class="island" id="island">
        <div class="app">♪</div>
        <div class="text">Musiqa — Qoshiq nomi</div>
      </div>
    </div>

    <div class="content">
      <div class="searchbar">
        <input id="search" placeholder="Spotlight qidiruvi — qo'shiq, kontakt yoki sozlamalar" />
        <button class="btn" onclick="toggleSheet()">Control</button>
      </div>

      <div class="widgets">
        <div class="widget">
          <h4>Ob-havo</h4>
          <p>Toshkent, 27°C · Quyoshli</p>
        </div>
        <div class="widget">
          <h4>Sog'liq</h4>
          <p>Qadamlar: 7,234 · Jismoniy faollik yaxshi</p>
        </div>
      </div>

      <div class="apps" aria-label="App grid">
        <div class="app" onclick="openApp('Messages')"><div class="icon" style="background:linear-gradient(135deg,#34c759,#8bf7b4)">💬</div><div class="label">Messages</div></div>
        <div class="app" onclick="openApp('Calendar')"><div class="icon" style="background:linear-gradient(135deg,#ff375f,#ff7a8a)">📅</div><div class="label">Calendar</div></div>
        <div class="app" onclick="openApp('Photos')"><div class="icon" style="background:linear-gradient(135deg,#ff9500,#ffd36b)">📷</div><div class="label">Photos</div></div>
        <div class="app" onclick="openApp('Settings')"><div class="icon" style="background:linear-gradient(135deg,#007aff,#00d4ff)">⚙️</div><div class="label">Settings</div></div>

        <div class="app" onclick="openApp('Music')"><div class="icon" style="background:linear-gradient(135deg,#6b5bff,#a89bff)">♪</div><div class="label">Music</div></div>
        <div class="app" onclick="openApp('Maps')"><div class="icon" style="background:linear-gradient(135deg,#00c6a7,#5ef3a2)">🗺️</div><div class="label">Maps</div></div>
        <div class="app" onclick="openApp('App Store')"><div class="icon" style="background:linear-gradient(135deg,#0a84ff,#4fc3ff)">A</div><div class="label">App Store</div></div>
        <div class="app" onclick="openApp('Wallet')"><div class="icon" style="background:linear-gradient(135deg,#ff2d55,#ff7a7a)">💳</div><div class="label">Wallet</div></div>
      </div>

      <div class="dock" aria-hidden="false">
        <div class="dock-app" onclick="openApp('Phone')"><div class="icon" style="width:56px;height:56px;border-radius:12px;background:linear-gradient(135deg,#34c759,#8bf7b4)">📞</div></div>
        <div class="dock-app" onclick="openApp('Safari')"><div class="icon" style="width:56px;height:56px;border-radius:12px;background:linear-gradient(135deg,#0a84ff,#00d4ff)">🌐</div></div>
        <div class="dock-app" onclick="openApp('Messages')"><div class="icon" style="width:56px;height:56px;border-radius:12px;background:linear-gradient(135deg,#ff9500,#ffd36b)">💬</div></div>
      </div>

    </div>

  </div>

  <!-- control center sheet -->
  <div id="sheet" class="sheet" role="dialog" aria-hidden="true">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
      <strong>Control Center</strong>
      <button onclick="toggleSheet()" class="btn" style="background:transparent;border:1px solid rgba(255,255,255,0.06);color:#dbe9ff">Yopish</button>
    </div>
    <div class="controls">
      <div class="control">🔆<small>Yorqinlik</small></div>
      <div class="control">🔊<small>Ovoz</small></div>
      <div class="control">📶<small>Wi-Fi</small></div>
      <div class="control">🔒<small>Qulf</small></div>
    </div>
  </div>

  <div id="overlay" class="overlay" onclick="closeModal()">
    <div class="modal" onclick="event.stopPropagation()">
      <h3 id="modalTitle">Ilova</h3>
      <p id="modalText">Ilova ochildi — demo. Bu yerda siz xohlagan funksiyalarni qo'shishingiz mumkin.</p>
      <div style="text-align:right;margin-top:12px"><button class="btn" onclick="closeModal()">Yopish</button></div>
    </div>
  </div>

  <div class="home-indicator" aria-hidden="true"></div>

  <script>
    function toggleSheet(){
      const s = document.getElementById('sheet');
      const open = s.style.display === 'block';
      s.style.display = open ? 'none' : 'block';
      s.setAttribute('aria-hidden', String(open));
    }
    function openApp(name){
      document.getElementById('modalTitle').textContent = name;
      document.getElementById('modalText').textContent = name + ' ilovasi demo rejimida ochildi.';
      document.getElementById('overlay').style.display = 'flex';
    }
    function closeModal(){ document.getElementById('overlay').style.display = 'none'; }

    // Simulate dynamic island activity change
    const island = document.getElementById('island');
    const states = ["Musiqa — Qoshiq nomi", "FaceTime: +998 90 123 45 67", "Aloqa davom etmoqda"];
    let idx = 0;
    setInterval(()=>{ idx = (idx+1) % states.length; island.querySelector('.text').textContent = states[idx]; }, 3000);

    // Accessibility: close sheet on ESC
    document.addEventListener('keydown', (e)=>{ if(e.key==='Escape'){ closeModal(); document.getElementById('sheet').style.display='none'; } });
  </script>
</body>
</html>` }
  ];

  // paste this inside your switch(true) in getBotReply
case text.includes('uzum'):
case text.includes('uzum market'):
case text.includes('uzumga'):
case text.includes('uzumga o\'xshash'):
case text.includes('market'):
  return [
    { type: "text", content: "Mana Uzum-like Market demo fayli (single-file HTML):" },
    { type: "code", content: `<!doctype html>
<html lang="uz">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1" />
  <title>Uzum-like Market — Professional Demo</title>
  <meta name="description" content="Professional single-file Uzum-like marketplace demo — catalog, product detail, cart, checkout mock, search, filters, seller cards, ratings, responsive and accessible." />
  <style>
    /* Clean, professional mobile-first e-commerce UI */
    :root{
      --bg:#f6f7fb; --surface:#ffffff; --muted:#6b7280; --accent:#ff4b3a; --accent-2:#ff8a5a; --success:#16a34a; --radius:14px; --shadow:0 12px 32px rgba(12,20,40,0.08);
      font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial;
      color:#0f1724; font-size:15px; line-height:1.35;
    }
    *{box-sizing:border-box}
    html,body{height:100%;margin:0;background:var(--bg)}
    body{display:flex;justify-content:center;padding:14px}
    .app{width:100%;max-width:980px}

    /* Top navigation */
    .top{display:flex;align-items:center;gap:12px;padding:12px;border-radius:12px;background:linear-gradient(180deg,#fff,#f8fafc);box-shadow:var(--shadow)}
    .brand{display:flex;align-items:center;gap:12px}
    .logo{width:52px;height:52px;border-radius:12px;background:linear-gradient(135deg,var(--accent),var(--accent-2));display:flex;align-items:center;justify-content:center;color:white;font-weight:800}
    .search{flex:1;display:flex;gap:8px}
    .search input{flex:1;padding:12px;border-radius:12px;border:1px solid rgba(12,20,40,0.06);background:transparent}
    .actions{display:flex;gap:8px}
    .icon-btn{width:44px;height:44px;border-radius:12px;background:var(--surface);display:flex;align-items:center;justify-content:center;box-shadow:0 8px 18px rgba(12,20,40,0.04);cursor:pointer}

    /* Layout */
    .layout{display:grid;grid-template-columns:320px 1fr;gap:18px;margin-top:14px}

    /* Sidebar filters */
    .sidebar{background:var(--surface);padding:14px;border-radius:12px;box-shadow:var(--shadow)}
    .sidebar h4{margin:0 0 12px 0}
    .facet{margin-bottom:12px}
    .facet label{display:block;margin-bottom:6px;font-weight:600}
    .facet .chips{display:flex;flex-wrap:wrap;gap:8px}
    .chip{background:#fff;border:1px solid rgba(12,20,40,0.05);padding:8px 10px;border-radius:10px;cursor:pointer}

    /* Catalog */
    .catalog{display:flex;flex-direction:column;gap:12px}
    .controls{display:flex;justify-content:space-between;align-items:center}
    .sort{display:flex;gap:8px;align-items:center}
    .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:12px}
    .card{background:var(--surface);border-radius:12px;padding:12px;border:1px solid rgba(12,20,40,0.04);box-shadow:0 8px 20px rgba(12,20,40,0.04);display:flex;flex-direction:column;gap:8px}
    .media{height:160px;border-radius:10px;overflow:hidden;background:#f3f5f7}
    .media img{width:100%;height:100%;object-fit:cover}
    .title{font-weight:700}
    .meta{color:var(--muted);font-size:13px}
    .price-row{display:flex;justify-content:space-between;align-items:center}
    .price{font-weight:800;color:var(--accent)}
    .rating{background:#fffbef;padding:6px 8px;border-radius:8px;color:#b76b2a;font-weight:700}

    /* Seller card */
    .seller{display:flex;gap:10px;align-items:center;padding:10px;border-radius:10px;background:#fff;border:1px solid rgba(12,20,40,0.04)}
    .seller .avatar{width:48px;height:48px;border-radius:10px;background:linear-gradient(135deg,#6b5bff,#a89bff);display:flex;align-items:center;justify-content:center;color:white}

    /* Product detail modal */
    .overlay{position:fixed;inset:0;background:rgba(2,6,23,0.5);display:none;align-items:center;justify-content:center;padding:16px;z-index:60}
    .modal{width:100%;max-width:920px;background:var(--surface);border-radius:12px;padding:18px;display:grid;grid-template-columns:1fr 380px;gap:18px}
    .modal .bigimg{height:420px;border-radius:10px;overflow:hidden}
    .modal .bigimg img{width:100%;height:100%;object-fit:cover}
    .modal h2{margin:0}
    .modal .buy{display:flex;gap:8px;margin-top:12px}

    /* Footer cart bar */
    .cartbar{position:fixed;left:50%;transform:translateX(-50%);bottom:18px;width:calc(100% - 28px);max-width:980px;background:linear-gradient(180deg,#fff,#fbfbfd);border-radius:12px;padding:12px;display:flex;justify-content:space-between;align-items:center;box-shadow:0 18px 40px rgba(12,20,40,0.08)}
    .cartbar .summary{display:flex;gap:12px;align-items:center}
    .checkout{background:linear-gradient(90deg,var(--accent),var(--accent-2));color:white;padding:10px 14px;border-radius:12px;border:none;font-weight:700}

    /* Responsive */
    @media (max-width:980px){ .layout{grid-template-columns:1fr} .grid{grid-template-columns:repeat(2,1fr)} }
    @media (max-width:640px){ .grid{grid-template-columns:repeat(1,1fr)} .modal{grid-template-columns:1fr} }
  </style>
</head>
<body>
  <div class="app" role="application" aria-label="Uzum-like professional marketplace demo">
    <header class="top">
      <div class="brand"><div class="logo">UM</div><div><div style="font-weight:800">UzumPro</div><div style="font-size:13px;color:var(--muted)">Professional demo</div></div></div>
      <div class="search" role="search"><input id="q" placeholder="Qidiruv: mahsulot, brend yoki kategoriya" aria-label="Qidiruv" /></div>
      <div class="actions"><div class="icon-btn" id="wishBtn" title="Wish">♡</div><div class="icon-btn" id="accBtn" title="Account">👤</div></div>
    </header>

    <main class="layout">
      <aside class="sidebar" aria-label="Filtrlar">
        <h4>Filtrlar</h4>
        <div class="facet"><label>Kategoriya</label><div class="chips"><button class="chip" data-cat="all">Barchasi</button><button class="chip" data-cat="elec">Elektronika</button><button class="chip" data-cat="home">Uy</button><button class="chip" data-cat="fashion">Kiyim</button></div></div>
        <div class="facet"><label>Narx</label><div style="display:flex;gap:8px"><input id="minPrice" placeholder="min" style="flex:1;padding:8px;border-radius:8px;border:1px solid rgba(12,20,40,0.06)" /><input id="maxPrice" placeholder="max" style="flex:1;padding:8px;border-radius:8px;border:1px solid rgba(12,20,40,0.06)" /></div></div>
        <div class="facet"><label>Fikrlar</label><div class="chips"><button class="chip" data-rating="4">4★ va yuqori</button><button class="chip" data-rating="3">3★+</button></div></div>
        <div style="margin-top:12px"><strong>Sotuvchilar</strong><div style="margin-top:8px" id="sellers"></div></div>
      </aside>

      <section class="catalog">
        <div class="controls">
          <div><strong id="resultsCount">6</strong> natija</div>
          <div class="sort"><label for="sortSel">Tartib:</label><select id="sortSel" style="padding:8px;border-radius:8px;border:1px solid rgba(12,20,40,0.06)"><option value="popular">Mashhurlik</option><option value="price_asc">Narx: past→yuq</option><option value="price_desc">Narx: yuq→past</option></select></div>
        </div>

        <div class="grid" id="grid"></div>

      </section>
    </main>

    <div class="cartbar" role="region" aria-label="Savat">
      <div class="summary"><div><strong id="cartCount">0</strong> ta mahsulot</div><div style="color:var(--muted)">Jami: <span id="cartTotal">$0</span></div></div>
      <div><button class="checkout" id="goCheckout">To'lovga o'tish</button></div>
    </div>

  </div>

  <!-- Product modal -->
  <div id="overlay" class="overlay" role="dialog" aria-hidden="true">
    <div class="modal" role="document">
      <div>
        <div class="bigimg"><img id="modalImg" src="" alt="" /></div>
      </div>
      <aside>
        <h2 id="modalTitle">Mahsulot nomi</h2>
        <div style="display:flex;gap:8px;align-items:center;margin-top:8px"><div class="rating" id="modalRating">4.6</div><div style="color:var(--muted)">( <span id="modalReviews">128</span> fikr )</div></div>
        <div style="margin-top:12px"><div class="price" id="modalPrice">$199</div><div style="color:var(--muted);margin-top:6px" id="modalStock">Mavjud: 12</div></div>
        <p id="modalDesc" style="margin-top:12px;color:var(--muted)">Mahsulot haqida qisqacha ma'lumot.</p>
        <div class="buy"><button class="checkout" id="addCart">Savatga qo'shish</button><button class="icon-btn" id="buyNow">Xozir sotib olish</button></div>
        <div style="margin-top:12px"><strong>Sotuvchi</strong><div id="modalSeller" class="seller" style="margin-top:8px"><div class="avatar">S</div><div><div style="font-weight:700">Seller Name</div><div style="color:var(--muted)">99% ijobiy</div></div></div></div>
      </aside>
    </div>
  </div>

  <script>
    // Demo dataset (extendable). For production, fetch from API with pagination.
    const DATA = [
      {id:1,name:"Smartfon Neo X",price:249,cat:'elec',img:'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?q=80&w=1200&auto=format&fit=crop&s=placeholder',desc:'6.7\" AMOLED, 128GB',rating:4.6,reviews:428,stock:12,seller:{name:'Uzum Store',rating:4.9}},
      {id:2,name:"Simli Quloqchin",price:39,cat:'elec',img:'https://images.unsplash.com/photo-1512496015851-a90fb38ba796?q=80&w=1200&auto=format&fit=crop&s=placeholder',desc:'Noise cancelling',rating:4.4,reviews:98,stock:45,seller:{name:'AudioPlus',rating:4.7}},
      {id:3,name:"Stol Lampasi",price:29,cat:'home',img:'https://images.unsplash.com/photo-1524758631624-e2822e304c36?q=80&w=1200&auto=format&fit=crop&s=placeholder',desc:'LED, dimmable',rating:4.8,reviews:210,stock:22,seller:{name:'HomeLife',rating:4.8}},
      {id:4,name:"Sport Krossovka",price:79,cat:'fashion',img:'https://images.unsplash.com/photo-1542293787938-c9e299b8805b?q=80&w=1200&auto=format&fit=crop&s=placeholder',desc:'Breathable, light',rating:4.3,reviews:64,stock:30,seller:{name:'RunFast',rating:4.5}},
      {id:5,name:"Kamera Tripod",price:49,cat:'elec',img:'https://images.unsplash.com/photo-1526178612023-5f4a2d9b1b0c?q=80&w=1200&auto=format&fit=crop&s=placeholder',desc:'Portable tripod',rating:4.5,reviews:78,stock:10,seller:{name:'FotoMarket',rating:4.6}},
      {id:6,name:"Powerbank 10000mAh",price:29,cat:'elec',img:'https://images.unsplash.com/photo-1495567720989-cebdbdd97913?q=80&w=1200&auto=format&fit=crop&s=placeholder',desc:'Quick charge',rating:4.7,reviews:310,stock:80,seller:{name:'ChargeUp',rating:4.8}}
    ];

    const grid = document.getElementById('grid');
    const sellersEl = document.getElementById('sellers');

    // Render sellers (unique)
    function renderSellers(){
      const sellers = Array.from(new Map(DATA.map(d=>[d.seller.name,d.seller])).values());
      sellersEl.innerHTML = '';
      sellers.forEach(s=>{
        const el = document.createElement('div'); el.className='seller'; el.innerHTML = \`<div class="avatar">\${s.name[0]}</div><div><div style="font-weight:700">\${s.name}</div><div style="color:var(--muted)">\${s.rating} ijobiy</div></div>\`;
        sellersEl.appendChild(el);
      });
    }

    // Render grid
    function render(list){
      grid.innerHTML='';
      list.forEach(p=>{
        const c = document.createElement('div'); c.className='card';
        c.innerHTML = \`
          <div class="media"><img loading="lazy" src="\${p.img}" alt="\${p.name}" /></div>
          <div class="title">\${p.name}</div>
          <div class="meta">\${p.desc}</div>
          <div class="price-row"><div class="price">$\${p.price}</div><div class="rating">\${p.rating}★</div></div>
          <div style="display:flex;gap:8px;margin-top:8px"><button class="icon-btn" data-id="\${p.id}">Batafsil</button><button class="icon-btn" data-add="\${p.id}">🛒</button></div>
        \`;
        grid.appendChild(c);
      });
      document.getElementById('resultsCount').textContent = list.length;
    }

    render(DATA); renderSellers();

    // CART (simple in-memory)
    const CART = new Map();
    function updateCartUI(){
      let count=0,total=0;
      CART.forEach(i=>{count+=i.qty; total+=i.qty*i.price});
      document.getElementById('cartCount').textContent = count;
      document.getElementById('cartTotal').textContent = '$' + total.toFixed(2);
    }

    // Delegated click
    document.body.addEventListener('click',(e)=>{
      const det = e.target.closest('[data-id]'); if(det){ const id=+det.getAttribute('data-id'); openModal(id); return; }
      const add = e.target.closest('[data-add]'); if(add){ const id=+add.getAttribute('data-add'); addToCart(id); return; }
    });

    function addToCart(id){ const p = DATA.find(d=>d.id===id); if(!p) return; if(CART.has(id)){ CART.get(id).qty+=1 } else { CART.set(id,{...p,qty:1}) } updateCartUI(); flash('Savatga qo\\'shildi'); }

    // Modal
    const overlay = document.getElementById('overlay');
    function openModal(id){ const p = DATA.find(d=>d.id===id); if(!p) return; document.getElementById('modalImg').src=p.img; document.getElementById('modalTitle').textContent=p.name; document.getElementById('modalPrice').textContent='$'+p.price; document.getElementById('modalDesc').textContent=p.desc; document.getElementById('modalRating').textContent=p.rating; document.getElementById('modalReviews').textContent=p.reviews; document.getElementById('modalStock').textContent='Mavjud: '+p.stock; document.getElementById('modalSeller').querySelector('div div').textContent=p.seller.name; overlay.style.display='flex'; overlay.setAttribute('aria-hidden','false'); }
    overlay.addEventListener('click',()=>{ overlay.style.display='none'; overlay.setAttribute('aria-hidden','true'); });
    document.querySelector('.modal').addEventListener('click',e=>e.stopPropagation());

    document.getElementById('addCart').addEventListener('click',()=>{ const name=document.getElementById('modalTitle').textContent; const p=DATA.find(d=>d.name===name); if(p){ addToCart(p.id); overlay.style.display='none'; } });

    // Basic search & filters
    document.getElementById('q').addEventListener('input',(e)=>{ const q=e.target.value.trim().toLowerCase(); if(!q) return render(DATA.filter(d=>d.name.toLowerCase().includes(q) || d.desc.toLowerCase().includes(q))); render(DATA); });
    document.querySelectorAll('.chip').forEach(ch=>ch.addEventListener('click', (e)=>{ const cat=e.target.getAttribute('data-cat') || null; if(cat && cat!=='all'){ render(DATA.filter(d=>d.cat===cat)); } else render(DATA); }));
    document.getElementById('sortSel').addEventListener('change',(e)=>{ const v=e.target.value; let arr = [...DATA]; if(v==='price_asc') arr.sort((a,b)=>a.price-b.price); else if(v==='price_desc') arr.sort((a,b)=>b.price-a.price); else arr.sort((a,b)=>b.reviews-b.reviews); render(arr); });

    // Small toast
    function flash(msg){ const t=document.createElement('div'); t.textContent=msg; t.style.position='fixed'; t.style.left='50%'; t.style.transform='translateX(-50%)'; t.style.bottom='96px'; t.style.background='rgba(0,0,0,0.8)'; t.style.color='#fff'; t.style.padding='10px 14px'; t.style.borderRadius='10px'; t.style.zIndex=100; document.body.appendChild(t); setTimeout(()=>t.remove(),1600); }

    // Accessibility: ESC closes overlay
    document.addEventListener('keydown',(e)=>{ if(e.key==='Escape'){ overlay.style.display='none'; } });

    // Performance & production notes (console)
    console.info('Production tips: 1) Serve product lists via paginated API; 2) Use CDN and image resizing; 3) Implement server-side search & filtering; 4) Add authentication & payments.');
  </script>
</body>
</html>` }
  ];
// --- end case block ---
    // 1+1 yoki bir qo‘sh bir savollari
    case /1\s*\+\s*1/.test(text):
    case text.includes('1+1'):
    case text.includes('bir qoshu bir'):
    case text.includes('bir qo\'sh bir'):
    case text.includes('1 ga 1'):
    case text.includes('bir qoshiq bir'):
      return [
        { type: "text", content: "Keling, bosqichma-bosqich tekshirib chiqamiz:" },
        { type: "text", content: "1 ga 1 qo‘shamiz." },
        { type: "text", content: "1 + 1 = 2. ✅" },
        { type: "text", content: "Javob: 2" }
      ];
      // 3+3 yoki uch qo‘sh uch savollari
    case /3\s*\+\s*3/.test(text):
    case text.includes('3+3'):
    case text.includes('uch qoshu uch'):
    case text.includes('uch qo\'sh uch'):
    case text.includes('3 ga 3'):
    case text.includes('uch qoshiq uch'):
      return [
        { type: "text", content: "Keling, bosqichma-bosqich tekshirib chiqamiz:" },
        { type: "text", content: "3 ga 3 qo‘shamiz." },
        { type: "text", content: "3 + 3 = 6. ✅" },
        { type: "text", content: "Javob: 6" }
      ];
   // 4+4 yoki to‘rt qo‘sh to‘rt savollari
    case /4\s*\+\s*4/.test(text):
    case text.includes('4+4'):
    case text.includes('tort qoshu tort'):
    case text.includes('to\'rt qoshu to\'rt'):
    case text.includes('tort qo\'sh tort'):
    case text.includes('to\'rt qo\'sh to\'rt'):
    case text.includes('4 ga 4'):
    case text.includes('tort qoshiq tort'):
    case text.includes('to\'rt qoshiq to\'rt'):
      return [
        { type: "text", content: "Keling, bosqichma-bosqich tekshirib chiqamiz:" },
        { type: "text", content: "4 ga 4 qo‘shamiz." },
        { type: "text", content: "4 + 4 = 8. ✅" },
        { type: "text", content: "Javob: 8" }
      ];
    // 5+5 yoki besh qo‘sh besh savollari
    case /5\s*\+\s*5/.test(text):
    case text.includes('5+5'):
    case text.includes('besh qoshu besh'):
    case text.includes('besh qo\'sh besh'):
    case text.includes('5 ga 5'):
    case text.includes('besh qoshiq besh'):
      return [
        { type: "text", content: "Keling, bosqichma-bosqich tekshirib chiqamiz:" },
        { type: "text", content: "5 ga 5 qo‘shamiz." },
        { type: "text", content: "5 + 5 = 10. ✅" },
        { type: "text", content: "Javob: 10" }
      ];
     // --- Professional e-commerce trigger (nusxa) ---
case text.includes('menga juda professional e-commerce yarat'):
case text.includes('juda professional e-commerce yarat'):
case text.includes('ecommerse'):
case text.includes('e-commerce'):
case text.includes("internet do'kon"):
case text.includes("online do'kon"):
case text.includes("do'kon yarat"):
case text.includes('professional do\'kon'):
  return [
    { type: "text", content: "Ajoyib — mana professional e-commerce demo (to‘liq frontend fayli). Copy/Run qilishingiz mumkin." },
    { type: "code", content: `<!DOCTYPE html>
<html lang="uz">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Pro E-commerce — Demo</title>
  <!-- Tailwind CDN for quick, professional styles (no build step) -->
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    /* Small custom tweaks */
    html,body{height:100%;}
    .card-img{height:220px;object-fit:cover;border-radius:8px}
    .glass{background:rgba(255,255,255,0.03);backdrop-filter:blur(6px)}
    body{font-family:Inter,Arial,sans-serif;margin:0}
  </style>
</head>
<body class="bg-gray-900 text-gray-100 antialiased">
  <!-- Top navigation -->
  <header class="sticky top-0 z-40 bg-gradient-to-r from-slate-900 via-slate-800 to-gray-900/60 border-b border-gray-800">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="flex items-center justify-between h-16">
        <div class="flex items-center gap-4">
          <a href="#" class="flex items-center gap-3">
            <div class="w-10 h-10 bg-emerald-500 rounded-lg flex items-center justify-center font-bold">E</div>
            <div class="hidden sm:block">
              <div class="text-lg font-semibold">E-Do'kon</div>
              <div class="text-xs text-gray-400">Professional demo</div>
            </div>
          </a>
          <nav class="hidden md:flex items-center gap-2 text-sm text-gray-300">
            <a href="#products" class="px-3 py-2 hover:text-white">Mahsulotlar</a>
            <a href="#about" class="px-3 py-2 hover:text-white">Biz haqimizda</a>
            <a href="#contact" class="px-3 py-2 hover:text-white">Kontakt</a>
          </nav>
        </div>

        <div class="flex items-center gap-4">
          <div class="hidden sm:flex items-center bg-gray-800/40 border border-gray-800 rounded-lg px-3 py-1 text-sm text-gray-300">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
            <input id="search" placeholder="Mahsulot qidiring..." class="bg-transparent outline-none text-sm" />
          </div>

          <button id="cartBtn" class="relative p-2 rounded-md hover:bg-gray-800/40">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 3h2l.4 2M7 13h10l4-8H5.4"/></svg>
            <span id="cartCount" class="absolute -top-1 -right-1 bg-rose-500 text-white rounded-full text-xs w-5 h-5 inline-flex items-center justify-center">0</span>
          </button>

          <button id="signin" class="hidden sm:inline-flex items-center gap-2 px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-sm">Kirish</button>
        </div>
      </div>
    </div>
  </header>

  <!-- Hero -->
  <main class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
    <section class="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
      <div class="md:col-span-2">
        <h1 class="text-4xl sm:text-5xl font-extrabold tracking-tight">Sifatli mahsulotlar — Tez yetkazib berish</h1>
        <p class="mt-4 text-gray-400 max-w-2xl">Bu sahifa to‘liq frontend demo. Mahsulot kartalari, filtrlar, savatcha va soddalashtirilgan checkout mavjud. Backend qo‘shilishi bilan to‘liq ishlaydi.</p>

        <div class="mt-6 flex gap-3">
          <a href="#products" class="px-5 py-3 rounded-md bg-emerald-600 hover:bg-emerald-500 font-semibold">Mahsulotlarni ko‘rish</a>
          <a href="#about" class="px-5 py-3 rounded-md border border-gray-700">Biz haqimizda</a>
        </div>
      </div>

      <div class="glass rounded-xl p-4 flex items-center justify-center">
        <img src="https://images.unsplash.com/photo-1523275335684-37898b6baf30?q=80&w=900&auto=format&fit=crop&ixlib=rb-4.0.3&s=abcd" alt="hero" class="rounded-lg shadow-lg max-h-60 object-cover" />
      </div>
    </section>

    <!-- Products -->
    <section id="products" class="mt-12">
      <div class="flex items-center justify-between">
        <h2 class="text-2xl font-semibold">Mahsulotlar</h2>
        <div class="flex items-center gap-2">
          <label class="text-sm text-gray-400">Sort:</label>
          <select id="sort" class="bg-gray-800 border border-gray-700 rounded-md px-2 py-1 text-sm">
            <option value="default">Tavsiya etilgan</option>
            <option value="price-asc">Narx: pastdan yuqoriga</option>
            <option value="price-desc">Narx: yuqoridan pastga</option>
          </select>
        </div>
      </div>

      <div id="productsGrid" class="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        <!-- Product cards injected by JS -->
      </div>
    </section>

    <!-- About -->
    <section id="about" class="mt-16 bg-gray-800/30 border border-gray-800 rounded-xl p-6">
      <h3 class="text-xl font-semibold">Biz haqimizda</h3>
      <p class="mt-2 text-gray-400">Xizmatlarimiz: rostdan ham professional yondashuv, mijozlar qo‘llab-quvvatlashi, va tez yetkazib berish. Bu demo sahifa frontend bo‘lib, istalgan backend bilan osongina bog‘lanadi.</p>
    </section>

    <!-- Contact -->
    <section id="contact" class="mt-8">
      <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div class="p-6 bg-gray-800/20 rounded-lg">
          <h4 class="font-semibold">Kontakt</h4>
          <p class="mt-2 text-gray-400">Savollar bo‘lsa elektron pochta yoki telefon orqali bog‘laning.</p>
          <ul class="mt-3 text-sm text-gray-300">
            <li>Email: demo@edokon.uz</li>
            <li>Telefon: +998 90 000 00 00</li>
          </ul>
        </div>
        <form class="p-6 bg-gray-800/20 rounded-lg" onsubmit="event.preventDefault(); alert('Rahmat! Sizning xabaringiz qabul qilindi (demo).')">
          <h4 class="font-semibold">Xabar qoldiring</h4>
          <input required class="w-full mt-3 p-3 rounded-md bg-gray-900 border border-gray-700" placeholder="Ism" />
          <input required class="w-full mt-3 p-3 rounded-md bg-gray-900 border border-gray-700" placeholder="Email" type="email" />
          <textarea required class="w-full mt-3 p-3 rounded-md bg-gray-900 border border-gray-700" rows="4" placeholder="Xabar"></textarea>
          <button class="mt-3 px-4 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500">Yuborish</button>
        </form>
      </div>
    </section>

  </main>

  <!-- Floating cart drawer -->
  <aside id="cartDrawer" class="fixed right-4 bottom-4 w-96 max-w-full bg-gray-900/95 border border-gray-800 rounded-xl shadow-xl p-4 transform transition-transform translate-y-6 opacity-0 pointer-events-none">
    <div class="flex items-center justify-between">
      <h3 class="font-semibold">Savatcha</h3>
      <button id="closeCart" class="text-sm text-gray-400">Yopish</button>
    </div>
    <div id="cartItems" class="mt-3 space-y-3 text-gray-300">
      <p>Savatcha bo‘sh.</p>
    </div>
    <div class="mt-4 flex items-center justify-between">
      <div>
        <div class="text-sm text-gray-400">Jami:</div>
        <div id="cartTotal" class="font-semibold text-lg">0 UZS</div>
      </div>
      <div class="flex gap-2">
        <button id="clearCart" class="px-3 py-2 rounded-md border border-gray-700 text-sm">Tozalash</button>
        <button id="checkout" class="px-3 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500">Checkout</button>
      </div>
    </div>
  </aside>

  <!-- Footer -->
  <footer class="mt-12 pb-8 text-gray-400 text-sm">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="flex items-center justify-between">
        <div>© <strong>E-Do'kon</strong> — Demo. Barcha huquqlar himoyalangan.</div>
        <div>Made with ❤</div>
      </div>
    </div>
  </footer>

  <!-- Demo JS: products, cart behavior -->
  <script>
    // Example product dataset (replace with API later)
    const PRODUCTS = [
      {id:1, title:'Wireless Headphones', price:120000, img:'https://images.unsplash.com/photo-1518444023826-7f4b2a6c7f7b?q=80&w=900&auto=format&fit=crop&ixlib=rb-4.0.3&s=111'},
      {id:2, title:'Stylish Backpack', price:89000, img:'https://images.unsplash.com/photo-1520975911086-2a3b7fba8f7b?q=80&w=900&auto=format&fit=crop&ixlib=rb-4.0.3&s=222'},
      {id:3, title:'Smart Watch', price:210000, img:'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?q=80&w=900&auto=format&fit=crop&ixlib=rb-4.0.3&s=333'},
      {id:4, title:'Coffee Mug', price:15000, img:'https://images.unsplash.com/photo-1509042239860-f550ce710b93?q=80&w=900&auto=format&fit=crop&ixlib=rb-4.0.3&s=444'},
      {id:5, title:'Sunglasses', price:76000, img:'https://images.unsplash.com/photo-1512496015851-a90fb38ba796?q=80&w=900&auto=format&fit=crop&ixlib=rb-4.0.3&s=555'},
      {id:6, title:'Minimal Lamp', price:99000, img:'https://images.unsplash.com/photo-1505691723518-36a5b490b2c3?q=80&w=900&auto=format&fit=crop&ixlib=rb-4.0.3&s=666'}
    ];

    // State
    const state = { cart: {} };

    function money(n){ return n.toLocaleString('uz-UZ') + ' UZS'; }

    // Render products
    function renderProducts(list){
      const grid = document.getElementById('productsGrid');
      grid.innerHTML = '';
      list.forEach(function(p) {
        const card = document.createElement('article');
        card.className = 'bg-gray-800/30 rounded-xl p-4';
        card.innerHTML =
          '<img src="' + p.img + '" alt="' + p.title + '" class="card-img w-full mb-3 rounded-md" />' +
          '<h4 class="font-semibold">' + p.title + '</h4>' +
          '<div class="mt-2 flex items-center justify-between">' +
            '<div class="text-emerald-400 font-semibold">' + money(p.price) + '</div>' +
            '<div class="flex items-center gap-2">' +
              '<button class="addBtn px-3 py-1 rounded-md border border-gray-700 text-sm" data-id="' + p.id + '">Savatchaga</button>' +
            '</div>' +
          '</div>';
        grid.appendChild(card);
      });

      // attach add listeners
      document.querySelectorAll('.addBtn').forEach(function(btn) {
        btn.addEventListener('click', function(e){
          const id = +e.currentTarget.dataset.id;
          addToCart(id,1);
        });
      });
    }

    function addToCart(id, qty){
      qty = qty || 1;
      const prod = PRODUCTS.find(function(x){ return x.id === id; });
      if(!prod) return;
      if(!state.cart[id]) state.cart[id] = { id:prod.id, title:prod.title, price:prod.price, img:prod.img, qty:0 };
      state.cart[id].qty += qty;
      updateCartUI();
      openCart();
    }

    function removeFromCart(id){
      delete state.cart[id];
      updateCartUI();
    }

    function changeQty(id, qty){
      if(qty<=0){ removeFromCart(id); return; }
      if(state.cart[id]) state.cart[id].qty = qty;
      updateCartUI();
    }

    function clearCart(){ state.cart = {}; updateCartUI(); }

    function cartItemsArray(){ return Object.values(state.cart); }

    function cartTotal(){ return cartItemsArray().reduce(function(s,i){ return s + i.price * i.qty; }, 0); }

    function updateCartUI(){
      const count = cartItemsArray().reduce(function(s,i){ return s + i.qty; }, 0);
      document.getElementById('cartCount').textContent = count;

      const container = document.getElementById('cartItems');
      container.innerHTML = '';
      const items = cartItemsArray();
      if(items.length===0){ container.innerHTML = '<p>Savatcha bo\\'sh.</p>'; }
      else{
        items.forEach(function(it){
          const el = document.createElement('div');
          el.className = 'flex items-center gap-3';
          el.innerHTML =
            '<img src="' + it.img + '" class="w-12 h-12 rounded-md object-cover" />' +
            '<div class="flex-1 text-sm">' +
              '<div class="font-semibold">' + it.title + '</div>' +
              '<div class="text-gray-400 text-xs">' + money(it.price) + ' x ' + it.qty + '</div>' +
            '</div>' +
            '<div class="flex flex-col items-end gap-1">' +
              '<input type="number" min="0" value="' + it.qty + '" data-id="' + it.id + '" class="w-16 p-1 rounded bg-gray-900 border border-gray-700 text-sm qtyInput" />' +
              '<button data-id="' + it.id + '" class="text-rose-400 text-xs removeBtn">O\\'chirish</button>' +
            '</div>';
          container.appendChild(el);
        });

        // attach listeners
        document.querySelectorAll('.removeBtn').forEach(function(b){ b.addEventListener('click', function(e){ removeFromCart(+e.currentTarget.dataset.id); }); });
        document.querySelectorAll('.qtyInput').forEach(function(i){ i.addEventListener('change', function(e){ changeQty(+e.currentTarget.dataset.id, +e.currentTarget.value); }); });
      }

      document.getElementById('cartTotal').textContent = money(cartTotal());
    }

    // Cart drawer open/close
    const cartDrawer = document.getElementById('cartDrawer');
    function openCart(){
      cartDrawer.style.transform = 'translateY(0)';
      cartDrawer.style.opacity = '1';
      cartDrawer.style.pointerEvents = 'auto';
    }
    function closeCart(){
      cartDrawer.style.transform = 'translateY(6px)';
      cartDrawer.style.opacity = '0';
      cartDrawer.style.pointerEvents = 'none';
    }

    document.getElementById('cartBtn').addEventListener('click', function(){
      const visible = cartDrawer.style.pointerEvents === 'auto';
      if(visible) closeCart(); else openCart();
    });
    document.getElementById('closeCart').addEventListener('click', closeCart);
    document.getElementById('clearCart').addEventListener('click', function(){ if(confirm('Savatchani tozalaysizmi?')) clearCart(); });
    document.getElementById('checkout').addEventListener('click', function(){ if(cartItemsArray().length===0) return alert('Savatcha bo\\'sh'); alert('Checkout demo: serverga so\\'rov yuborilishi kerak.'); });

    // Sorting & search
    document.getElementById('sort').addEventListener('change', applyFilters);
    document.getElementById('search').addEventListener('input', applyFilters);

    function applyFilters(){
      const q = document.getElementById('search').value.trim().toLowerCase();
      const sort = document.getElementById('sort').value;
      let list = PRODUCTS.filter(function(p){ return p.title.toLowerCase().includes(q); });
      if(sort==='price-asc') list.sort(function(a,b){ return a.price - b.price; });
      if(sort==='price-desc') list.sort(function(a,b){ return b.price - a.price; });
      renderProducts(list);
    }

    // Init
    renderProducts(PRODUCTS);
    updateCartUI();

    // Small UX: close cart when clicking outside
    document.addEventListener('click', function(e){
      if(!cartDrawer.contains(e.target) && !document.getElementById('cartBtn').contains(e.target)){
        closeCart();
      }
    });
  </script>
</body>
</html>` }
  ];

   // Matematika bo'yicha yordam
    case text.includes('matematika'):
    case text.includes('matematikadan yordam'):
    case text.includes('matematika yordam kerak'):
    case text.includes('hisoblash yordam'):
    case text.includes('masala yechish'):
      return [
        { type: "text", content: "Albatta! 🙂 Matematikada aynan qaysi bo‘lim yoki mavzu bo‘yicha yordam kerak?" },
        { type: "text", content: "Masalan:\n\n- Oddiy arifmetika (qo‘shish, ayirish, ko‘paytirish, bo‘lish)\n- Algebra (tenglamalar, ifodalar, ildizlar)\n- Geometriya (figuralar, yuzasi, perimetri, hajm)\n- Trigonometriya (sin, cos, tg, graduslar)\n- Matematik tahlil (hosila, integral, limitlar)\n- Yoki masalalar yechish (amaliy topshiriqlar)." },
        { type: "text", content: "Qaysi turdagi matematik yordamni xohlaysan?" }
      ];

    case text.includes('isming'):
      return { type: "text", content: "Men Uzb-GPT Miniman — sizning yordamchingiz." };

    case text.includes('soat'):
      return { type: "text", content: "Hozir soat: " + new Date().toLocaleTimeString('uz-UZ', { hour12: false }) };

    case text.includes('kod yubor'):
      return [
        { type: "text", content: "Mana oddiy HTML kod:" },
        { type: "code", content: `<!DOCTYPE html>
<html lang="uz">
<head><meta charset="utf-8"/><title>Demo</title></head>
<body><h1>Salom!</h1><p>Bu demo kod.</p></body>
</html>` }
      ];

    case text.includes('android'):
      return [
        { type: "text", content: "Zo‘r 👍 Mana mini Android oynasi maketi:" },
        { type: "code", content: `<!DOCTYPE html>
<html lang="uz">
<head>
  <meta charset="UTF-8">
  <title>Mini Android</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    body {display:flex;justify-content:center;align-items:center;height:100vh;background:#222;font-family:sans-serif;}
    .phone {width:360px;height:720px;background:#fff;border:12px solid #000;border-radius:40px;box-shadow:0 0 20px rgba(0,0,0,0.8);overflow:hidden;display:flex;flex-direction:column;}
    .status-bar {background:#000;color:#fff;padding:5px 10px;font-size:14px;display:flex;justify-content:space-between;}
    .screen {flex:1;background:linear-gradient(to bottom,#e8f0fe,#fff);padding:20px;}
    .app {background:#4285f4;color:#fff;padding:15px;border-radius:12px;text-align:center;margin-top:50px;font-size:20px;cursor:pointer;transition:0.3s;}
    .app:hover {background:#3367d6;}
    .home-bar {height:6px;width:120px;background:#bbb;border-radius:3px;margin:10px auto;}
  </style>
</head>
<body>
  <div class="phone">
    <div class="status-bar"><span>10:24</span><span>📶 🔋</span></div>
    <div class="screen">
      <h2>Android Demo</h2>
      <div class="app" onclick="alert('Ilova ochildi!')">Ilovani ochish</div>
    </div>
    <div class="home-bar"></div>
  </div>
</body>
</html>` }
      ];

case text.includes('darknet haqida to\'liq malumot kere'):
case text.includes('darknet haqida to\'liq malumot kerak'):
case text.includes('darknet haqida malumot kere'):
case text.includes('darknet haqida malumot kerak'):
case text.includes('darknet nima'):
case text.includes('darknet nima?'):
case text.includes('darknetnima?'):
case text.includes('darknetnima'):
case text.includes('darknetnim'):
case text.includes('darknetnim?'):
case text.includes('darknet haqida'):
case text.includes('darknet haqida nima bilasan'):
case text.includes('darknet haqida sorasam bo\'ladimi?'):
case text.includes('darknetga qanday kiriladi?'):
case text.includes('darknetga kirish'):
case text.includes('qanday darknetga kirmaman'):
case text.includes('darknetga kirsa bo\'ladimi'):
case text.includes('darknetga kirsa bo\'ladimi?'):
case text.includes('darknet haqida nima bilasan'):
case text.includes('darknet haqida sorasam boladimi?'):
case text.includes('darknetga qanday kiriladi?'):
case text.includes('darknetga kirish'):
case text.includes('qanday darknetga kirmaman'):
case text.includes('darknetga kirsa bo\'ladimi'):
case text.includes('darknetga kirsa bo\'ladimi?'):
  return [
    { type: "text", content: "Darknet Haqida To'liq Ma'lumot" },
    { type: "text", content: "Darknet nima?" },
    { type: "code", content: `Darknet - bu oddiy internet brauzerlar yoki standart qidiruv tizimlari orqali kirib bo'lmaydigan, maxshiy va anonim tarmoqlar tizimidir. U oddiy internetdan (Surface Web) va chuqur internetdan (Deep Web) farq qiladi.` },
    { type: "text", content: "Darknet turlari" },
    { type: "code", content: `1. Tor (The Onion Router) - eng keng tarqalgan darknet tarmog'i` },
    { type: "code", content: `2. I2P (Invisible Internet Project)` },
    { type: "code", content: `3. Freenet` },
    { type: "code", content: `4. ZeroNet` },
    { type: "text", content: "Darknetga qanday kiriladi?" },
    { type: "text", content: "Darknetga kirish uchun maxsus dasturlar kerak:" },
    { type: "code", content: `· Tor Browser - eng mashhuri` },
    { type: "code", content: `· I2P router` },
    { type: "code", content: `· Xususiy VPN va qo'shimcha xavfsizlik choralari` },
    { type: "text", content: "Darknetning qo'llanilishi" },
    { type: "text", content: "Ijobiy tomonlari:" },
    { type: "code", content: `· Maxfiylik - siyosiy faollar, jurnalistlar, dissidentlar` },
    { type: "code", content: `· Sensorlikdan qochish - cheklangan mamlakatlarda` },
    { type: "code", content: `· Ozod munozara - bloklangan mavzular` },
    { type: "code", content: `· Akademik tadqiqot - erkin ma'lumot almashish` },
    { type: "text", content: "Salbiy tomonlari (qonunga xilof faoliyat):" },
    { type: "code", content: `· Qora bozorlar - narkotiklar, qurollar, noqonuniy tovarlar` },
    { type: "code", content: `· Noqonuniy kontent - zo'ravonlik materiallari` },
    { type: "code", content: `· Hakerlik xizmatlari - DDoS hujumlari, viruslar` },
    { type: "code", content: `· Soxta hujjatlar - passport, haydovchilik guvohnomalari` },
    { type: "code", content: `· Pul yuvish - kriptovalyuta orqali` },
    { type: "text", content: "Muhim ogohlantirish" },
    { type: "text", content: "Darknetda ko'plab firibgarlik, viruslar va xavfli kontentlar mavjud." },
    { type: "text", content: "Noqonuniy faoliyat bilan shug'ullanish og'ir jinoyat hisoblanib, uzoq muddatli qamoq jazosiga olib kelishi mumkin. Internetdan foydalanishda doimo qonunlarni hurmat qiling va axloqiy me'yorlarga rioya qiling." },
    { type: "text", content: "Ushbu ma'lumot faqat tushuncha berish uchun. Darknetda noqonuniy faoliyat bilan shug'ullanish qat'iyan man etiladi." },
  ];

case text.includes('1000²?'):
case text.includes('1000²'):
case text.includes('mingni kvadrati?'):
case text.includes('mingning kvadrati?'):
case text.includes('mingni kvadrati'):
case text.includes('mingni kvadrati nechi?'):
case text.includes('mingni kvadrati nechi'):
case text.includes('mingning kvadrati nechi?'):
case text.includes('mingning kvadrati nechi'):
case text.includes('mingni ikitasi nechi?'):
case text.includes('mingning ikkitasi nechi'):
case text.includes('mingni ikitasi nechi'):
case text.includes('mingning ikkitasi nechi?'):
case text.includes('mingni kvadrati nechchi?'):
case text.includes('mingning kvadrati nechchi?'):
case text.includes('1000ni kvadrati?'):
case text.includes('1000ning kvadrati?'):
case text.includes('1000ni kvadrati'):
case text.includes('1000ni kvadrati nechi?'):
case text.includes('1000ni kvadrati nechi'):
case text.includes('1000ning kvadrati nechi?'):
case text.includes('1000ning kvadrati nechi'):
case text.includes('1000ni ikitasi nechi?'):
case text.includes('1000ning ikkitasi nechi'):
case text.includes('1000ni ikitasi nechi'):
case text.includes('1000ning ikkitasi nechi?'):
case text.includes('1000ni kvadrati nechchi?'):
case text.includes('1000ning kvadrati nechchi?'):
case text.includes('1000ni kvadrati nechchi'):
case text.includes('1000ning kvadrati nechchi'):
case text.includes('1000ni kvadrati nech?'):
case text.includes('1000ning kvadrati nech'):
case text.includes('1000 kvadrati nechi'):
case text.includes('1000ni kvadrati nechi bo\'ladi?'):
case text.includes('1000ni kvadrati nechi bo\'ladi?'):
case text.includes('1000ni kvadrati nechi bo\'ladi'):
case text.includes('1000ning kvadrati nechi bo\'ladi?'):
case text.includes('1000ning kvadrati nechi bo\'ladi'):
case text.includes('1000ni kvadrati qanaqa bo\'lardi?'):
case text.includes('1000ning kvadrati qanaqa bo\'lardi?'):
case text.includes('1000ni kvadrati qanaqa bo\'lardi'):
case text.includes('1000ning kvadrati qanaqa bo\'lardi'):
case text.includes('1000ning kvadrati qanaqa?'):
case text.includes('1000ning kvadrati qanaqa'):
case text.includes('1000ni kvadrati qanaqa?'):
case text.includes('1000ni kvadrati qanaqa'):
case text.includes('1000ning kvadrati qanday'):
case text.includes('1000ning kvadrati qanday?'):
case text.includes('1000ni kvadrati qanday'):
case text.includes('1000ni kvadrati qanday?'):
case text.includes('1000ning kvadrati qanday bo\'lardi? 1000ning kvadrati qanday bo\'lardi'):
case text.includes('1000ni kvadrati qanday bo\'lardi?'):
case text.includes('1000ni kvadrati qanday bo\'lardi'):
case text.includes('mingni kvadrati nechchi'):
case text.includes('mingning kvadrati nechchi'):
case text.includes('mingni kvadrati nech?'):
case text.includes('mingning kvadrati nech'):
case text.includes('minn kvadrati nechi'):
case text.includes('minni kvadrati nechi bo\'ladi?'):
case text.includes('mingni kvadrati nechi bo\'ladi?'):
case text.includes('mingni kvadrati nechi bo\'ladi'):
case text.includes('mingning kvadrati nechi bo\'ladi?'):
case text.includes('mingning kvadrati nechi bo\'ladi'):
case text.includes('mingni kvadrati qanaqa bo\'lardi?'):
case text.includes('mingning kvadrati qanaqa bo\'lardi?'):
case text.includes('mingni kvadrati qanaqa bo\'lardi'):
case text.includes('mingning kvadrati qanaqa bo\'lardi'):
case text.includes('mingning kvadrati qanaqa?'):
case text.includes('mingning kvadrati qanaqa'):
case text.includes('mingni kvadrati qanaqa?'):
case text.includes('mingni kvadrati qanaqa'):
case text.includes('mingning kvadrati qanday'):
case text.includes('mingning kvadrati qanday?'):
case text.includes('mingni kvadrati qanday'):
case text.includes('mingni kvadrati qanday?'):
case text.includes('mingning kvadrati qanday bo\'lardi? mingning kvadrati qanday bo\'lardi'):
case text.includes('mingni kvadrati qanday bo\'lardi?'):
case text.includes('mingni kvadrati qanday bo\'lardi'):
case text.includes('mingni kvodrati?'):
case text.includes('mingning kvodrati?'):
case text.includes('mingni kvodrati'):
case text.includes('mingni kvodrati nechi?'):
case text.includes('mingni kvodrati nechi'):
case text.includes('mingning kvodrati nechi?'):
case text.includes('mingning kvodrati nechi'):
case text.includes('mingni kvodrati nechchi?'):
case text.includes('mingning kvodrati nechchi?'):
case text.includes('mingni kvodrati nechchi'):
case text.includes('mingning kvodrati nechchi'):
case text.includes('mingni kvodrati nech?'):
case text.includes('mingning kvodrati nech'):
case text.includes('minn kvodrati nechi'):
case text.includes('minni kvodrati nechi bo\'ladi?'):
case text.includes('mingni kvodrati nechi bo\'ladi?'):
case text.includes('mingni kvodrati nechi bo\'ladi'):
case text.includes('mingning kvodrati nechi bo\'ladi?'):
case text.includes('mingning kvodrati nechi bo\'ladi'):
case text.includes('mingni kvodrati qanaqa bo\'lardi?'):
case text.includes('mingning kvodrati qanaqa bo\'lardi?'):
case text.includes('mingni kvodrati qanaqa bo\'lardi'):
case text.includes('mingning kvodrati qanaqa bo\'lardi'):
case text.includes('mingning kvodrati qanaqa?'):
case text.includes('mingning kvodrati qanaqa'):
case text.includes('mingni kvodrati qanaqa?'):
case text.includes('mingni kvodrati qanaqa'):
case text.includes('mingning kvodrati qanday'):
case text.includes('mingning kvodrati qanday?'):
case text.includes('mingni kvodrati qanday'):
case text.includes('mingni kvodrati qanday?'):
case text.includes('mingning kvodrati qanday bo\'lardi? mingning kvodrati qanday bo\'lardi'):
case text.includes('mingni kvodrati qanday bo\'lardi?'):
case text.includes('mingni kvodrati qanday bo\'lardi'):
case text.includes('1000ni kvadrati?'):
case text.includes('1000ning kvadrati?'):
case text.includes('1000ni kvadrati'):
case text.includes('1000ni kvadrati nechi?'):
case text.includes('1000ni kvadrati nechi'):
case text.includes('1000ning kvadrati nechi?'):
case text.includes('1000ning kvadrati nechi'):
case text.includes('1000ni ikitasi nechi?'):
case text.includes('1000ning ikkitasi nechi'):
case text.includes('1000ni ikitasi nechi'):
case text.includes('1000ning ikkitasi nechi?'):
case text.includes('1000ni kvadrati nechchi?'):
case text.includes('1000ning kvadrati nechchi?'):
case text.includes('1000ni kvadrati nechchi'):
case text.includes('1000ning kvadrati nechchi'):
case text.includes('1000ni kvadrati nech?'):
case text.includes('1000ning kvadrati nech'):
case text.includes('1000 kvadrati nechi'):
case text.includes('1000ni kvadrati nechi bo\'ladi?'):
case text.includes('1000ni kvadrati nechi bo\'ladi?'):
case text.includes('1000ni kvadrati nechi bo\'ladi'):
case text.includes('1000ning kvadrati nechi bo\'ladi?'):
case text.includes('1000ning kvadrati nechi bo\'ladi'):
case text.includes('1000ni kvadrati qanaqa bo\'lardi?'):
case text.includes('1000ning kvadrati qanaqa bo\'lardi?'):
case text.includes('1000ni kvadrati qanaqa bo\'lardi'):
case text.includes('1000ning kvadrati qanaqa bo\'lardi'):
case text.includes('1000ning kvadrati qanaqa?'):
case text.includes('1000ning kvadrati qanaqa'):
case text.includes('1000ni kvadrati qanaqa?'):
case text.includes('1000ni kvadrati qanaqa'):
case text.includes('1000ning kvadrati qanday'):
case text.includes('1000ning kvadrati qanday?'):
case text.includes('1000ni kvadrati qanday'):
case text.includes('1000ni kvadrati qanday?'):
case text.includes('1000ning kvadrati qanday bo\'lardi? 1000ning kvadrati qanday bo\'lardi'):
case text.includes('1000ni kvadrati qanday bo\'lardi?'):
case text.includes('1000ni kvadrati qanday bo\'lardi'):
case text.includes('ming kvadrati?'):
case text.includes('ming kvadrati'):
case text.includes('1000 kvadrati'):
case text.includes('1000kvadrati?'):
case text.includes('ming kvadrat'):
case text.includes('ming kvadrat?'):
case text.includes('ming kvadrat nechi bo\‘ladi'):
case text.includes('ming kvadrat nechi bo\‘ladi?'):
case text.includes('mingni kvadradi?'):
case text.includes('mingning kvadradi?'):
case text.includes('mingni kvadradi'):
case text.includes('mingni kvadradi nechi?'):
case text.includes('mingni kvadradi nechi'):
case text.includes('mingning kvadradi nechi?'):
case text.includes('mingning kvadradi nechi'):
case text.includes('mingni ikitasi nechi?'):
case text.includes('mingning ikkitasi nechi'):
case text.includes('mingni ikitasi nechi'):
case text.includes('mingning ikkitasi nechi?'):
case text.includes('mingni kvadradi nechchi?'):
case text.includes('mingning kvadradi nechchi?'):
case text.includes('mingni kvadradi nechchi'):
case text.includes('mingning kvadradi nechchi'):
case text.includes('mingni kvadradi nech?'):
case text.includes('mingning kvadradi nech'):
case text.includes('minn kvadradi nechi'):
case text.includes('minni kvadradi nechi bo\'ladi?'):
case text.includes('mingni kvadradi nechi bo\'ladi?'):
case text.includes('mingni kvadradi nechi bo\'ladi'):
case text.includes('mingning kvadradi nechi bo\'ladi?'):
case text.includes('mingning kvadradi nechi bo\'ladi'):
case text.includes('mingni kvadradi qanaqa bo\'lardi?'):
case text.includes('mingning kvadradi qanaqa bo\'lardi?'):
case text.includes('mingni kvadradi qanaqa bo\'lardi'):
case text.includes('mingning kvadradi qanaqa bo\'lardi'):
case text.includes('mingning kvadradi qanaqa?'):
case text.includes('mingning kvadradi qanaqa'):
case text.includes('mingni kvadradi qanaqa?'):
case text.includes('mingni kvadradi qanaqa'):
case text.includes('mingning kvadradi qanday'):
case text.includes('mingning kvadradi qanday?'):
case text.includes('mingni kvadradi qanday'):
case text.includes('mingni kvadradi qanday?'):
case text.includes('mingning kvadradi qanday bo\'lardi? mingning kvadradi qanday bo\'lardi'):
case text.includes('mingni kvadradi qanday bo\'lardi?'):
case text.includes('mingni kvadradi qanday bo\'lardi'):
case text.includes('1000ni kvadradi?'):
case text.includes('1000ning kvadradi?'):
case text.includes('1000ni kvadradi'):
case text.includes('1000ni kvadradi nechi?'):
case text.includes('1000ni kvadradi nechi'):
case text.includes('1000ning kvadradi nechi?'):
case text.includes('1000ning kvadradi nechi'):
case text.includes('1000ni ikitasi nechi?'):
case text.includes('1000ning ikkitasi nechi'):
case text.includes('1000ni ikitasi nechi'):
case text.includes('1000ning ikkitasi nechi?'):
case text.includes('1000ni kvadradi nechchi?'):
case text.includes('1000ning kvadradi nechchi?'):
case text.includes('1000ni kvadradi nechchi'):
case text.includes('1000ning kvadradi nechchi'):
case text.includes('1000ni kvadradi nech?'):
case text.includes('1000ning kvadradi nech'):
case text.includes('1000 kvadradi nechi'):
case text.includes('1000ni kvadradi nechi bo\'ladi?'):
case text.includes('1000ni kvadradi nechi bo\'ladi?'):
case text.includes('1000ni kvadradi nechi bo\'ladi'):
case text.includes('1000ning kvadradi nechi bo\'ladi?'):
case text.includes('1000ning kvadradi nechi bo\'ladi'):
case text.includes('1000ni kvadradi qanaqa bo\'lardi?'):
case text.includes('1000ning kvadradi qanaqa bo\'lardi?'):
case text.includes('1000ni kvadradi qanaqa bo\'lardi'):
case text.includes('1000ning kvadradi qanaqa bo\'lardi'):
case text.includes('1000ning kvadradi qanaqa?'):
case text.includes('1000ning kvadradi qanaqa'):
case text.includes('1000ni kvadradi qanaqa?'):
case text.includes('1000ni kvadradi qanaqa'):
case text.includes('1000ning kvadradi qanday'):
case text.includes('1000ning kvadradi qanday?'):
case text.includes('1000ni kvadradi qanday'):
case text.includes('1000ni kvadradi qanday?'):
case text.includes('1000ning kvadradi qanday bo\'lardi? 1000ning kvadradi qanday bo\'lardi'):
case text.includes('1000ni kvadradi qanday bo\'lardi?'):
case text.includes('1000ni kvadradi qanday bo\'lardi'):
  return [
    { type: "text", content: "1000² degani:" },
    { type: "text", content: "1000 ni o‘ziga o‘zi ko‘paytirish" },
    { type: "text", content: "Ya’ni:" },
    { type: "text", content: "1000² = 1000 × 1000" },
    { type: "text", content: "Hisoblaymiz:" },
    { type: "text", content: "1000 × 1000 = 1 000 000" },
    { type: "text", content: "Qanday tez hisoblash mumkin?" },
    { type: "text", content: "Agar son 10 ning darajasi bo‘lsa, masalan:" },
    { type: "text", content: "1000 = 10³" },
    { type: "text", content: "Unda:" },
    { type: "text", content: "1000² = (10³)²" },
    { type: "text", content: "Darajalar qoidasiga ko‘ra:" },
    { type: "text", content: "(10³)² = 10⁶" },
    { type: "text", content: "Va:" },
    { type: "text", content: "10⁶ = 1 000 000" },
    { type: "text", content: "Xulosa:" },
    { type: "text", content: "1000² = 1 000 000" },
    { type: "text", content: "Agar xohlasang, darajalar qoidalarini ham to‘liq tushuntirib beraman 😊" },
  ];

 case text.includes('sen kimsan?'):
case text.includes('sen nimasan?'):
case text.includes('sen kimsan'):
case text.includes('sen nimasan'):
case text.includes('san kimsan'):
case text.includes('san nimasan'):
case text.includes('san kimsan?'):
case text.includes('san nimasan?'):
case text.includes('sen kimsen'):
case text.includes('sen nimasen'):
case text.includes('sen kimsen?'):
case text.includes('sen nimasen?'):
  return [
    { type: "text", content: "Salom Men Uzb GPT miniman" },
    { type: "text", content: "Sizning AI yani Suniy intelekt yordamchingiz!" },
    { type: "text", content: "Yordam kerakmi?🤨" },
  ];


case text.includes('ha'):
case text.includes('mayli'):
case text.includes('bo\'pti'):
case text.includes('boshla'):
case text.includes('qil'):
  return [
    { type: "text", content: "Iltimos nima istayotganingizni yoki xoxishingozni batafsil yozing!" },
    { type: "text", content: "Shunda men sizga aniq yordam bera olaman😃" },
  ];

case text.includes('savol so\'rasam bo\'ladimi'):
case text.includes('savol bersam bo\'ladimi'):
case text.includes('bitta narsa so\'rasam bo\'ladimi'):
case text.includes('bitta narsani so\'rasam maylimi'):
case text.includes('sizdan bir narsa so\'rasam maylimi'):
case text.includes('sdan bir nma so\'rasam bo\'ladimi'):
case text.includes('sandan bir nima so\'rasam bo\'ladimi'):
case text.includes('sizdan savol so\'rasam bo\'ladimi'):
case text.includes('bitta savol bersam maylimi'):
case text.includes('bitta savol bor edi'):
case text.includes('bitta narsani bilmoqchiydim'):
case text.includes('bitta narsani so\'ramoqchiydim'):
case text.includes('bitta narsani sorasam bo\'ladimi'):
case text.includes('bitta narsani sorasam maylimi'):
case text.includes('sizdan yordam so\'rasam bo\'ladimi'):
case text.includes('sdan yordam sorasam bo\'ladimi'):
case text.includes('sdan bitta narsa so\'rasam bo\'ladimi'):
case text.includes('sandan bitta narsa sorasam bo\'ladimi'):
case text.includes('bitta savol bersam bo\'ladimi'):
case text.includes('bitta savol bersam maylimi'):
case text.includes('savolim bor edi'):
case text.includes('savol bor edi'):
case text.includes('bir nima so\'rasam bo\'ladimi'):
case text.includes('bir nima so\'rasam maylimi'):
case text.includes('sizdan bir nima so\'rasam bo\'ladimi'):
case text.includes('sdan bitta narsa sorasam maylimi'):
case text.includes('sdan bitta narsa so\'rasam bo\'ladimi'):
case text.includes('savol bersak bo\'ladimi'):
case text.includes('bitta narsa so\'rasak maylimi'):
case text.includes('bitta narsa so\'rasak bo\'ladimi'):
case text.includes('sizdan bitta savol so\'rasam maylimi'):
case text.includes('sizdan bitta savol so\'rasam bo\'ladimi'):
case text.includes('savol bor srochna'):
case text.includes('savol so\'rasam maylimi'):
case text.includes('savol so\'rasam bo\'ladimi srochna'):
case text.includes('bitta narsaga yordam bervoring'):
case text.includes('bitta narsani so\'rab olsam maylimi'):
case text.includes('bitta narsani so\'rab olsam bo\'ladimi'):
case text.includes('mumkinmi bitta savol'):
case text.includes('mumkinmi bitta savol bersam'):
case text.includes('bitta savol berishga ruxsat bering'):
case text.includes('bitta savol berishga ruxsat berasizmi'):
case text.includes('savol bersam maylimi ekan'):
case text.includes('savol bersam bo\'larmikan'):
case text.includes('bitta savolim bor edi aytsam bo\'ladimi'):
case text.includes('bitta savolim bor edi bersam bo\'ladimi'):
case text.includes('bitta narsani surasam bo\'ladimi'):
case text.includes('bitta narsani surasam maylimi'):
case text.includes('bitta narsani surasak bo\'ladimi'):
case text.includes('bitta narsani surasak maylimi'):
case text.includes('sdan bir nma surasam bo\'ladimi'):
case text.includes('sizdan bir nma surasam bo\'ladimi'):
case text.includes('savol surasam bo\'ladimi'):
case text.includes('savol surasam maylimi'):
case text.includes('sdan bitta savol surasam maylimi'):
case text.includes('bitta savol surasam bo\'ladimi'):
case text.includes('bitta narsa sorasam boladimi'):
case text.includes('bitta narsa sorasam maylimi'):
case text.includes('sdan bitta narsa sorasam boladimi'):
case text.includes('sizdan bitta narsa sorasam maylimi'):
case text.includes('bitta narsani bilib bersangiz'):
case text.includes('bitta narsani aytib bersangiz'):
case text.includes('bitta narsani tushuntirib bersangiz'):
case text.includes('bitta narsani tushuntirsangiz'):
case text.includes('savol bor yordam kerak'):
case text.includes('yordam bervoring bitta savol bor'):
case text.includes('yordam berib yuboring bitta savol bor'):
case text.includes('bitta narsani sorasam degandim'):
case text.includes('bitta narsani soramoqchiydim'):
case text.includes('bitta savol bermoqchiydim'):
case text.includes('bitta savol so\'ramoqchiydim'):
case text.includes('sizdan maslahat so\'rasam bo\'ladimi'):
case text.includes('sizdan maslahat so\'rasam maylimi'):
case text.includes('sdan maslahat so\'rasam bo\'ladimi'):
case text.includes('maslahat kerak bitta narsa so\'rasam bo\'ladimi'):
case text.includes('maslahat bersangiz bitta narsa so\'ramoqchiydim'):
case text.includes('sizdan yordam so\'ramoqchiydim'):
case text.includes('yordam bering bitta savolim bor'):
case text.includes('bitta narsa so\'rasam maylimi srocna'):
case text.includes('bitta savolim bor srocna'):
case text.includes('bitta narsa so\'ramoqchiydim srocna'):
case text.includes('mumkinmi bitta narsa so\'rasam'):
case text.includes('mumkinmi bitta narsa so\'rasak'):
case text.includes('bitta savol bersam bo\'ladimi-yo\'qmi'):
case text.includes('bitta savol so\'rasam bo\'ladimi-yo\'qmi'):
case text.includes('savol so\'rasam maylimi-yo\'qmi'):
case text.includes('bir narsani so\'ramoqchiman'):
case text.includes('bir narsani bilmoqchiman'):
case text.includes('bir narsani suramoqchiman'):
case text.includes('bir narsani soramoqchiman'):
case text.includes('bir narsaga aqlim yetmayapti so\'rasam bo\'ladimi'):
case text.includes('bir narsaga aqlim yetmayapti so\'rasam maylimi'):
case text.includes('bitta narsani tushunmayapman so\'rasam bo\'ladimi'):
case text.includes('bitta narsani tushunmayapman so\'rasam maylimi'):
case text.includes('savol berish mumkinmi'):
case text.includes('savol so\'rash mumkinmi'):
case text.includes('bitta savol berish mumkinmi'):
case text.includes('bitta savol so\'rash mumkinmi'):
case text.includes('bitta narsa so\'rash mumkinmi'):
case text.includes('sdan bitta narsa so\'rash mumkinmi'):
case text.includes('sizdan bitta narsa so\'rash mumkinmi'):
case text.includes('sizdan bitta savol so\'rash mumkinmi'):
case text.includes('sandan bitta savol so\'rash mumkinmi'):
case text.includes('bitta savol beraymi'):
case text.includes('bitta savol beraymi maylimi'):
case text.includes('bitta savol so\'raymi maylimi'):
case text.includes('bitta savol so\'raymi bo\'ladimi'):
case text.includes('bitta savol beraymi bo\'ladimi'):
case text.includes('bitta narsa so\'raymi bo\'ladimi'):
case text.includes('bitta narsa so\'raymi maylimi'):
case text.includes('savol bersam qarshi emasmisiz'):
case text.includes('bitta narsa so\'rasam qarshi emasmisiz'):
case text.includes('savol so\'rasam maylimi yo\'qmi'):
case text.includes('bitta narsa so\'rasam maylimi yo\'qmi'):
case text.includes('sdan bitta narsa so\'rasam maylimi yo\'qmi'):
case text.includes('bitta narsa so\'rasam degandim maylimi'):
case text.includes('bitta savolim bor edi so\'rasam maylimi'):
case text.includes('bitta narsani so\'rab ko\'rsam bo\'ladimi'):
case text.includes('bitta narsani so\'rab ko\'rsam maylimi'):
case text.includes('sizdan bir narsani so\'rab ko\'rmoqchiydim'):
case text.includes('bitta savol so\'rasam degandim'):
case text.includes('bitta savol bersam degandim'):
case text.includes('bitta narsa so\'ramoqchiydim yordam bervoring'):
case text.includes('bitta savolim bor edi yordam bervoring'):
case text.includes('bitta narsaga tushunmadim so\'rasam bo\'ladimi'):
case text.includes('bitta narsaga tushunmadim so\'rasam maylimi'):
case text.includes('sdan bitta narsa so\'rasam maylimi ruxsat bering'):
case text.includes('sdan bitta savol so\'rasam maylimi ruxsat bering'):
case text.includes('sizdan bitta narsa so\'rasam maylimi ruxsat bering'):
case text.includes('sizdan bitta savol so\'rasam maylimi ruxsat bering'):
case text.includes('ruxsat bering bitta savol beray'):
case text.includes('ruxsat bering bitta narsa so\'ray'):
case text.includes('ruxsat bering bitta narsa so\'ramoqchiydim'):
case text.includes('ruxsat bering bitta savolim bor edi'):
case text.includes('bitta narsa so\'rasam bo\'ladimi do\'stim'):
case text.includes('bitta savol so\'rasam bo\'ladimi do\'stim'):
case text.includes('bitta narsa so\'rasam bo\'ladimi jura'):
case text.includes('bitta savol so\'rasam bo\'ladimi jura'):
case text.includes('bitta narsa so\'rasam bo\'ladimi og\'ayni'):
case text.includes('bitta savol so\'rasam bo\'ladimi og\'ayni'):
case text.includes('bitta narsa so\'rasam bo\'ladimi akam'):
case text.includes('bitta narsa so\'rasam bo\'ladimi ukam'):
case text.includes('bitta narsa so\'rasam bo\'ladimi opa'):
case text.includes('bitta narsa so\'rasam bo\'ladimi singlim'):
case text.includes('bitta narsani so\'ramoqchiman maylimi'):
case text.includes('bitta savolim bor edi maylimi'):
case text.includes('bitta savolim bor edi bo\'ladimi'):
case text.includes('bitta savol bersam rozimisiz'):
case text.includes('bitta narsa so\'rasam rozimisiz'):
case text.includes('bitta narsa so\'rayman maylimi'):
case text.includes('bitta savol beraman maylimi'):
case text.includes('bitta narsani aytvorasizmi so\'rasam'):
case text.includes('bitta narsani tushuntirvorasizmi so\'rasam'):
case text.includes('bitta narsaga yordam bervorasizmi so\'rasam'):
case text.includes('savol bersam maylimi oka'):
case text.includes('savol bersam bo\'ladimi oka'):
case text.includes('bitta narsa so\'rasam bo\'ladimi uka'):
case text.includes('bitta narsa so\'rasam maylimi uka'):
case text.includes('bitta savol bersam bo\'ladimi uka'):
case text.includes('bitta savol bersam maylimi uka'):
case text.includes('sdan bitta narsa so\'ramoqchiydim maylimi'):
case text.includes('sizdan bitta narsa so\'ramoqchiydim maylimi'):
case text.includes('bitta savol bor maylimi'):
case text.includes('bitta narsa bor so\'rasam maylimi'):
case text.includes('bitta narsani bilib bermaysizmi'):
case text.includes('bitta narsani so\'rab bering'):
case text.includes('bitta narsani so\'ramoqchiydim aytvorasizmi'):
case text.includes('bitta narsani so\'ramoqchiydim tushuntirvorasizmi'):
case text.includes('savol bersam maylimi srocni'):
case text.includes('bitta savol srocni'):
case text.includes('bitta narsani so\'rash kerak srocni'):
case text.includes('sdan bitta narsa so\'rashim kerak maylimi'):
case text.includes('sizdan bitta narsa so\'rashim kerak maylimi'):
case text.includes('sizdan bitta narsa so\'rashim kerak bo\'ladimi'):
case text.includes('sdan bitta narsa so\'rashim kerak bo\'ladimi'):
case text.includes('bitta narsa so\'rashga ruxsat berasizmi'):
case text.includes('bitta savol berishga ruxsat berasizmi'):
case text.includes('bitta savol so\'ramoqchiman mumkinmi'):
case text.includes('bitta narsa so\'ramoqchiman mumkinmi'):
case text.includes('bitta narsani suramoqchiman mumkinmi'):
case text.includes('bitta narsani soramoqchiman mumkinmi'):
case text.includes('bitta savol bor xolos so\'rasam maylimi'):
case text.includes('bitta savol bor xolos so\'rasam bo\'ladimi'):
case text.includes('bitta narsa so\'rayman xolos maylimi'):
case text.includes('bitta narsa so\'rayman xolos bo\'ladimi'):
case text.includes('bitta savol bersam maylimi iltimos'):
case text.includes('bitta narsa so\'rasam maylimi iltimos'):
case text.includes('bitta narsani aytib bering iltimos so\'ramoqchiydim'):
case text.includes('bitta savolimga javob bersangiz so\'ramoqchiydim'):
case text.includes('bitta narsani so\'ramoqchiydim vaqt bormi'):
case text.includes('bitta savol bersam bo\'ladimi vaqtingiz bormi'):
case text.includes('bitta narsa so\'rasam maylimi vaqting bormi'):
case text.includes('sdan bitta narsa so\'rasam bo\'ladimi vaqting bormi'):
case text.includes('bitta savol bersam bo\'ladimi maylimi'):
case text.includes('bitta narsa so\'rasam bo\'ladimi maylimi'):
case text.includes('sendan bir narsa so\'rasam maylimi?'):
case text.includes('sendan bir narsa so\'rasam maylimi'):
case text.includes('sendan bir narsa sorasam maylimi?'):
case text.includes('sendan bir narsa sorasam maylimi'):
  return [
    { type: "text", content: "Ha bemalol so'rasang bo'ladi😄\n\nQanday yordam kerak?" },
    { type: "code", content: `😊` },
  ];


case text.includes('bilmasam'):
  return [
    { type: "text", content: "Xo‘p, muammo yo‘q 🙂" },
    { type: "text", content: "“Nimani bilmasam” deb turibsan — aynan qaysi narsa haqida gapiryapsiz" },
  ];

case text.includes('amir temur tug\'ulgan yili necha'):
case text.includes('amir temur tug\'ulgan sanasi necha'):
case text.includes('amir temur tug\'ulgan vaqti necha'):
case text.includes('amir temur tug\'ilgan kuni va oyi'):
case text.includes('amir temurning tug\'ilgan yili qachon'):
case text.includes('amir temur qaysi yili tug\'ilganini bilmoqchiman'):
case text.includes('amir temur qaysi yilda tugilganini bilmoqchiman'):
case text.includes('amir temur qachon tug\'ilganligini bilmoqchiman'):
case text.includes('amir temurning tug\'ilgan yilini aytib bering'):
case text.includes('amir temurning tug\'ilgan yilini aytvorin'):
case text.includes('amir temurning tug\'ilgan yilini yozvoring'):
case text.includes('amir temurning tug\'ulgan yilini aytvor'):
case text.includes('amir temurning tugulgan yilini yozvor'):
case text.includes('amirtemur qachon tugilgan?'):
case text.includes('amir temur nechanchi yil?'):
case text.includes('amir temur kachon?'):
case text.includes('amir temur tugilgani'):
case text.includes('amir temur tugulgani'):
case text.includes('amir temurning tugilishi'):
case text.includes('amir temur qaysi sanada tugulganini ayt'):
case text.includes('amir temur tugulgan yilini topish'):
case text.includes('amir temur tug\'ilgan sanasini bilish'):
case text.includes('amir temur 1336 yil nechanchi aprel'):
case text.includes('amir temur qachon tug\'ulgan aytvoring'):
case text.includes('amir temur nechanchi yil tug\'ulganini aytvoring'):
case text.includes('amir temur qaysi yil tug\'ilgan'):
case text.includes('amir temur qaysi yilda tug\'ilgan'):
case text.includes('amir temur qachon dunyoga keldi'):
case text.includes('amir temur qachon dunyoga kelganlar'):
case text.includes('amir temur qachon dunyoga keganlar'):
case text.includes('amir temur nechanchi yili tugilganlar'):
case text.includes('amir temur nechanchi yil tugulganlar'):
case text.includes('amir temur qachon tugilganlar'):
case text.includes('amirtemur qacon tugilganlar'):
case text.includes('amirtemur kacon tugulganlar'):
case text.includes('amir temur tug\'ilgan kunlari qachon'):
case text.includes('amir temur tugilgan yillari qachon'):
case text.includes('amir temur bobomiz nechanchi yil tugilganlar'):
case text.includes('amir temur bobom qachon tugilgan'):
case text.includes('temur bobo nechanchi yil'):
case text.includes('amir temur nechanchi yil dunyoga keldi'):
case text.includes('amir temur nechanchi yili dunyoga keldi'):
case text.includes('amir temurning tug\'ilgan sanasi qaysi'):
case text.includes('amir temur qachon tug\'ulgan sanasi'):
case text.includes('amir temurning tug\'ilgan yili va oyi qachon'):
case text.includes('amir temur qaysi kuni tug\'ilganligini ayting'):
case text.includes('amir temurning tug\'ilgan yili nechanchi yilga tug\'ri keladi'):
case text.includes('amir temur qachon dunyoga kelganini yozing'):
case text.includes('amir temur nechanchi yilda tavallud topganlar'):
case text.includes('amir temur qaysi yilda tavallud topganlar'):
case text.includes('amirtemurning tug\'ulgan kuni'):
case text.includes('amirtemur tug\'ulgan vaqti'):
case text.includes('amirtemur tug\'ulgan sanasi'):
case text.includes('amir temur tugilgan yili qacon'):
case text.includes('amir temur tugulgan yili kacon'):
case text.includes('amir temur tugilgan yili kachon'):
case text.includes('amir temur nechi yil tugilgan'):
case text.includes('amir temur nechanchi yil tugilganini top'):
case text.includes('amir temur nechinchi yil tugilganini ayt'):
case text.includes('amir temur nechinchi yili tugilganini korsat'):
case text.includes('amir temur qachon tugilgan ekanligini ayt'):
case text.includes('amir temur qachon dunyoga kelganligini korsat'):
case text.includes('amirtemur tglgan yil'):
case text.includes('amir temur tglgan yilini korsat'):
case text.includes('amir temur tugilgan vaqtini ayt'):
case text.includes('amir temur tugulgan yilini yozib ber'):
case text.includes('amir temur nechanchi yili tugilganligini ayt'):
case text.includes('amir temur qachon tugilganini bilish kerak'):
case text.includes('amir temur qaysi yilda dunyoga kelganini aytib ber'):
case text.includes('amirtemurning tug\'ilgan yili nechi ekan'):
case text.includes('amir temur tugilgan yili kerak'):
case text.includes('amir temur qachon tugilgan javob ber'):
case text.includes('amir temur nechanchi yil tugilganini tezroq.'):
  return [
    { type: "text", content: "Amir Temur (Temur ibn Tarag‘ay Bahodir) 1336-yil 9-aprelda tug‘ilgan." },
    { type: "text", content: "​U hozirgi O‘zbekistonning Qashqadaryo viloyatiga qarashli Shahrisabz (o‘sha paytdagi Kesh) yaqinidagi Xo‘ja Ilg‘or qishlog‘ida dunyoga kelgan." },
    { type: "text", content: "Amir Temur haqida qisqacha ma'lumotlar:" },
    { type: "text", content: ":::" },
    { type: "text", content: "* ​Otasi: Amir Tarag‘ay (barlos beklaridan bo‘lgan)." },
    { type: "text", content: "​* Onasi: Tekina xotun." },
    { type: "text", content: "* Hukmronlik davri: 1370–1405-yillar." },
    { type: "text", content: "* Vafoti: 1405-yil 18-fevral (O‘tror shahrida, Xitoy yurishi paytida)." },
    { type: "text", content: ".." },
    { type: "text", content: "Sizga Amir Temurning hayoti, harbiy yurishlari yoki u barpo etgan davlat haqida batafsilroq ma'lumot kerakmi?" },
  ];

case text.includes('salom bro'):
  return [
    { type: "text", content: "Salom, bro 😎\nQalaysan? Nima gaplar, yordam kerakmi?" },
  ];

case text.includes('ozbekistondagi eng zo\'r mashina qaysi?'): 
case text.includes('uzbekistonda eng zor moshna qaysi'):
case text.includes('ozbekistonda eng zo\'r moshina qaysi?'):
case text.includes('ozbekistonda eng zo\'r moshina qaysi'):
case text.includes('uzbdagi eng zo\'r moshina'):
case text.includes('uzbdagi eng zo\'r moshina?'):
case text.includes('ozbekistondagi eng zo\'r moshina?'):
case text.includes('ozbekistondagi eng zo\'r moshina'):
  return [
    { type: "text", content: "O'zbekistondagi eng zo'r mashina deganda ko'\pincha Taxo avtomabili nazarda tutiladi" },
    { type: "text", content: "Bazi hollarda bu mashina orqali Toyona berish xazillariham mavjud.😂" },
    { type: "text", content: "Yani siz uylanishingiz uchun bo'lajak qaynota  o\'z qizi uchun Taxo avtomabilini so'\raydi😁!" },
    { type: "text", content: "Yana qanday savollaringizga men javob berishim kerak?" },
  ];


case text.includes('bilmasam'):
  return [
    { type: "text", content: "Xo‘p, muammo yo‘q 🙂" },
    { type: "text", content: "“Nimani bilmasam” deb turibsan — aynan qaysi narsa haqida gapiryapsiz" },
  ];

case text.includes('amir temur tug\'ulgan yili necha'):
case text.includes('amir temur tug\'ulgan sanasi necha'):
case text.includes('amir temur tug\'ulgan vaqti necha'):
case text.includes('amir temur tug\'ilgan kuni va oyi'):
case text.includes('amir temurning tug\'ilgan yili qachon'):
case text.includes('amir temur qaysi yili tug\'ilganini bilmoqchiman'):
case text.includes('amir temur qaysi yilda tugilganini bilmoqchiman'):
case text.includes('amir temur qachon tug\'ilganligini bilmoqchiman'):
case text.includes('amir temurning tug\'ilgan yilini aytib bering'):
case text.includes('amir temurning tug\'ilgan yilini aytvorin'):
case text.includes('amir temurning tug\'ilgan yilini yozvoring'):
case text.includes('amir temurning tug\'ulgan yilini aytvor'):
case text.includes('amir temurning tugulgan yilini yozvor'):
case text.includes('amirtemur qachon tugilgan?'):
case text.includes('amir temur nechanchi yil?'):
case text.includes('amir temur kachon?'):
case text.includes('amir temur tugilgani'):
case text.includes('amir temur tugulgani'):
case text.includes('amir temurning tugilishi'):
case text.includes('amir temur qaysi sanada tugulganini ayt'):
case text.includes('amir temur tugulgan yilini topish'):
case text.includes('amir temur tug\'ilgan sanasini bilish'):
case text.includes('amir temur 1336 yil nechanchi aprel'):
case text.includes('amir temur qachon tug\'ulgan aytvoring'):
case text.includes('amir temur nechanchi yil tug\'ulganini aytvoring'):
case text.includes('amir temur qaysi yil tug\'ilgan'):
case text.includes('amir temur qaysi yilda tug\'ilgan'):
case text.includes('amir temur qachon dunyoga keldi'):
case text.includes('amir temur qachon dunyoga kelganlar'):
case text.includes('amir temur qachon dunyoga keganlar'):
case text.includes('amir temur nechanchi yili tugilganlar'):
case text.includes('amir temur nechanchi yil tugulganlar'):
case text.includes('amir temur qachon tugilganlar'):
case text.includes('amirtemur qacon tugilganlar'):
case text.includes('amirtemur kacon tugulganlar'):
case text.includes('amir temur tug\'ilgan kunlari qachon'):
case text.includes('amir temur tugilgan yillari qachon'):
case text.includes('amir temur bobomiz nechanchi yil tugilganlar'):
case text.includes('amir temur bobom qachon tugilgan'):
case text.includes('temur bobo nechanchi yil'):
case text.includes('amir temur nechanchi yil dunyoga keldi'):
case text.includes('amir temur nechanchi yili dunyoga keldi'):
case text.includes('amir temurning tug\'ilgan sanasi qaysi'):
case text.includes('amir temur qachon tug\'ulgan sanasi'):
case text.includes('amir temurning tug\'ilgan yili va oyi qachon'):
case text.includes('amir temur qaysi kuni tug\'ilganligini ayting'):
case text.includes('amir temurning tug\'ilgan yili nechanchi yilga tug\'ri keladi'):
case text.includes('amir temur qachon dunyoga kelganini yozing'):
case text.includes('amir temur nechanchi yilda tavallud topganlar'):
case text.includes('amir temur qaysi yilda tavallud topganlar'):
case text.includes('amirtemurning tug\'ulgan kuni'):
case text.includes('amirtemur tug\'ulgan vaqti'):
case text.includes('amirtemur tug\'ulgan sanasi'):
case text.includes('amir temur tugilgan yili qacon'):
case text.includes('amir temur tugulgan yili kacon'):
case text.includes('amir temur tugilgan yili kachon'):
case text.includes('amir temur nechi yil tugilgan'):
case text.includes('amir temur nechanchi yil tugilganini top'):
case text.includes('amir temur nechinchi yil tugilganini ayt'):
case text.includes('amir temur nechinchi yili tugilganini korsat'):
case text.includes('amir temur qachon tugilgan ekanligini ayt'):
case text.includes('amir temur qachon dunyoga kelganligini korsat'):
case text.includes('amirtemur tglgan yil'):
case text.includes('amir temur tglgan yilini korsat'):
case text.includes('amir temur tugilgan vaqtini ayt'):
case text.includes('amir temur tugulgan yilini yozib ber'):
case text.includes('amir temur nechanchi yili tugilganligini ayt'):
case text.includes('amir temur qachon tugilganini bilish kerak'):
case text.includes('amir temur qaysi yilda dunyoga kelganini aytib ber'):
case text.includes('amirtemurning tug\'ilgan yili nechi ekan'):
case text.includes('amir temur tugilgan yili kerak'):
case text.includes('amir temur qachon tugilgan javob ber'):
case text.includes('amir temur nechanchi yil tugilganini tezroq.'):
  return [
    { type: "text", content: "Amir Temur (Temur ibn Tarag‘ay Bahodir) 1336-yil 9-aprelda tug‘ilgan." },
    { type: "text", content: "​U hozirgi O‘zbekistonning Qashqadaryo viloyatiga qarashli Shahrisabz (o‘sha paytdagi Kesh) yaqinidagi Xo‘ja Ilg‘or qishlog‘ida dunyoga kelgan." },
    { type: "text", content: "Amir Temur haqida qisqacha ma'lumotlar:" },
    { type: "text", content: ":::" },
    { type: "text", content: "* ​Otasi: Amir Tarag‘ay (barlos beklaridan bo‘lgan)." },
    { type: "text", content: "​* Onasi: Tekina xotun." },
    { type: "text", content: "* Hukmronlik davri: 1370–1405-yillar." },
    { type: "text", content: "* Vafoti: 1405-yil 18-fevral (O‘tror shahrida, Xitoy yurishi paytida)." },
    { type: "text", content: ".." },
    { type: "text", content: "Sizga Amir Temurning hayoti, harbiy yurishlari yoki u barpo etgan davlat haqida batafsilroq ma'lumot kerakmi?" },
  ];

case text.includes('salom bro'):
  return [
    { type: "text", content: "Salom, bro 😎\nQalaysan? Nima gaplar, yordam kerakmi?" },
  ];

case text.includes('nima gap'):
case text.includes('nma gap'):
case text.includes('nma gapla'):
case text.includes('nima gaplar'):
case text.includes('nima gap tinchmi'):
case text.includes('nma gap tinchmi'):
case text.includes('nima yangiliklar'):
case text.includes('nma yangilik'):
case text.includes('nima yangilik'):
case text.includes('nma yangiliila'):
case text.includes('nma bopti'):
case text.includes('nima bo\'yapti'):
case text.includes('nima bo\'votti'):
case text.includes('nma bo\'votti'):
case text.includes('nma bo\'votganini ayt'):
case text.includes('tinchlikmi nima gap'):
case text.includes('nma gap o\'zi'):
case text.includes('nma gap ozi'):
case text.includes('nma gap o\'zi tinchmi'):
case text.includes('o\'zi nma gap'):
case text.includes('ozi nma gap'):
case text.includes('qanday yangiliklar bor'):
case text.includes('qanaqa yangilikla bor'):
case text.includes('nima yangilikla bor'):
case text.includes('nima gap deysan'):
case text.includes('nma gap deysan'):
case text.includes('nma gap deysila'):
case text.includes('nima gap deysiz'):
case text.includes('nma gap deysizlar'):
case text.includes('nima gap sanda'):
case text.includes('nma gap sanda'):
case text.includes('nma gap silada'):
case text.includes('nima gap sizda'):
case text.includes('nma gap sizlarda'):
case text.includes('nima gap bo\'lyapti bu yerda'):
case text.includes('nma bo\'votti bu yerda'):
case text.includes('nima gap ekan'):
case text.includes('nma gap ekan'):
case text.includes('nma gap bopti'):
case text.includes('nima gap bo\'pti'):
case text.includes('nma yangili'):
case text.includes('nima yangili'):
case text.includes('nma yangiliki'):
case text.includes('nima yangilik bopti'):
case text.includes('nima yangilik bo\'pti'):
case text.includes('nma xabar'):
case text.includes('nima xabarla'):
case text.includes('nma xabarlar'):
case text.includes('nma habar'):
case text.includes('nma habarla'):
case text.includes('nma habarlar'):
case text.includes('nma yanglik'):
case text.includes('nma yangliklar'):
case text.includes('qanaqa gapla'):
case text.includes('qanaqa gaplar'):
case text.includes('nima gapla o\'zi'):
case text.includes('nma gapla ozi'):
case text.includes('qanday gaplar bor'):
case text.includes('qanday gaplar'):
case text.includes('nma gapi'):
case text.includes('nima gapi'):
case text.includes('nma gap dsan'):
case text.includes('nma gap dsila'):
case text.includes('nma gap dizlar'):
case text.includes('nima gap deysizlar'):
case text.includes('nima gap ayting'):
case text.includes('nma gap eting'):
case text.includes('nma gap etvoring'):
case text.includes('nima gap aytvoring'):
case text.includes('nma gap ekanini ayt'):
case text.includes('nma gapligini ayt'):
case text.includes('nma gapligini aytvor'):
case text.includes('nima gapligini aytvoring'):
case text.includes('nma gap bo\'lyatganini ayt'):
case text.includes('nma bo\'votti srocna'):
case text.includes('nima bo\'votti srochna'):
case text.includes('nma gaplar bor endi'):
case text.includes('nma gap endi'):
case text.includes('nma gap nima xabar'):
case text.includes('nma gap nima habar'):
case text.includes('nma gap nma xabar'):
case text.includes('nma gap nma yangilik'):
case text.includes('nma yangili nma habar'):
case text.includes('nma yangili nma xabar'):
case text.includes('nima gap o\'zi bu yerda'):
case text.includes('ozi nma gap bu yerda'):
case text.includes('nma gap do\'stim'):
case text.includes('nma gap dostim'):
case text.includes('nma gap jura'):
case text.includes('nma gap og\'ayni'):
case text.includes('nma gap ogayni'):
case text.includes('nma gap og\'aynila'):
case text.includes('nma gap akam'):
case text.includes('nma gap ukam'):
case text.includes('nma gap opa'):
case text.includes('nma gap singlim'):
case text.includes('nma gap adas'):
case text.includes('nma gap oyis'):
case text.includes('nma gap bola'):
case text.includes('nma gap bolla'):
case text.includes('nma gap bolalar'):
case text.includes('nma gap odamlar'):
case text.includes('nma gap xalq'):
case text.includes('nma gap halq'):
case text.includes('nma gap yurtdoshlar'):
case text.includes('nma gap hamma'):
case text.includes('nma gap hammaga'):
case text.includes('nma gap do\'stlar'):
case text.includes('nma gap do\'stlarim'):
case text.includes('nma gap oshna'):
case text.includes('nma gap og\'aynilar'):
case text.includes('nma gap jo\'ra'):
case text.includes('nma gap jo\'ralar'):
case text.includes('nma gap nma qovotti'):
case text.includes('nma gap nima qilyapti'):
case text.includes('nma gap nima qilyapsiz'):
case text.includes('nma gap nima qilyapsizlar'):
case text.includes('nma gap nma qivossiz'):
case text.includes('nma gap nma qivossila'):
case text.includes('nma gap nma qivosizlar'):
case text.includes('nima gap nima qivossizlar'):
case text.includes('nma gap nma qivotti'):
case text.includes('nma gap nma qo\'votti'):
case text.includes('nma gap nma bo\'voti'):
case text.includes('nima gap nima bo\'lyapti o\'zi'):
case text.includes('nma gap ozi nma bopti'):
case text.includes('nma gap nma ishla'):
case text.includes('nma gap ishlar qalay'):
case text.includes('nma gap ishlar qanaqa'):
case text.includes('nma gap ishlar qanday'):
case text.includes('nma gap o\'qishlar qalay'):
case text.includes('nma gap uydagilar tinchmi'):
case text.includes('nma gap uydagila tinchmi'):
case text.includes('nma gap ota onang tinchmi'):
case text.includes('nma gap bolalar tinchmi'):
case text.includes('nma gap hammasi joyidami'):
case text.includes('nma gap hammasi yaxshimi'):
case text.includes('nma gap ishlaring yaxshimi'):
case text.includes('nma gap o\'qishlaring yaxshimi'):
case text.includes('nma gap nma maqsad'):
case text.includes('nma gap nma reja'):
case text.includes('nma gap nima niyat'):
case text.includes('nma gap nima rejalar bor'):
case text.includes('nma gap bugun nma reja'):
case text.includes('nma gap ertaga nma reja'):
case text.includes('nma gap kecha nima bo\'ldi'):
case text.includes('nma gap kecha nma bopti'):
case text.includes('nma gap kecha nima bo\'voti'):
case text.includes('nma gap hozir nma bo\'lyapti'):
case text.includes('nma gap hozir nima bo\'votti'):
case text.includes('nma gap o\'zi nma kutyapsiz'):
case text.includes('nma gap nma kutilyapti'):
case text.includes('nma gap nima deb o\'ylaysan'):
case text.includes('nma gap nma dsan'):
case text.includes('nma gap nima deb o\'ylaysiz'):
case text.includes('nma gap nima deb o\'ylaysizlar'):
case text.includes('nma gap nima deysan bu haqda'):
case text.includes('nma gap bu nima degani'):
case text.includes('nma gap bu qanaqasi'):
case text.includes('nma gap nima uchun bunaqa'):
case text.includes('nma gap nima sababdan'):
case text.includes('nma gap nma muammo'):
case text.includes('nma gap biron muammo bormi'):
case text.includes('nma gap biron gap bormi'):
case text.includes('nma gap bir gap bormi'):
case text.includes('nma gap gapir'):
case text.includes('nma gap gapiraver'):
case text.includes('nma gap gapiraverin'):
case text.includes('nma gap gapirvoring'):
case text.includes('nma gap gapiravering'):
case text.includes('nma gap hammasini ayt'):
case text.includes('nma gap hammasini yoz'):
case text.includes('nma gap hammasini tushuntir'):
case text.includes('nma gap nima bo\'lganini tushuntir'):
case text.includes('nma gap nima bo\'lganini ayt'):
case text.includes('nma gap nima bo\'lganini aytib ber'):
case text.includes('nma gap nima bo\'lganini aytvor'):
case text.includes('nma gap nima bo\'lganini yozib ber'):
case text.includes('nma gap nima bo\'voti o\'zi'):
case text.includes('nma gap nima bo\'voti ozi'):
case text.includes('nma gap nima gap ekanligini ayt'):
case text.includes('nma gap nma gap ekanligini aytib ber'):
case text.includes('nma gap nma gapligini aytib ber'):
case text.includes('nma gap nma gapligini tushuntir'):
case text.includes('nma gap o\'zi nma gap'):
case text.includes('nma gap ozi nma gap'):
case text.includes('nma gap o\'zi nima yangilik'):
case text.includes('nma gap ozi nma yangilik'):
case text.includes('nma gap o\'zi nima xabar'):
case text.includes('nma gap ozi nma xabar'):
case text.includes('nma gap o\'zi nima yangili'):
case text.includes('nma gap ozi nma yangili'):
case text.includes('nma gap o\'zi nma habar'):
case text.includes('nma gap ozi nma habar'):
case text.includes('nma gap nma gaplar bor'):
  return [
    { type: "text", content: "Tinchlik 😊\nO‘zingda nima gaplar? Qanday yordam beray — suhbatlashamizmi yoki biror savoling bormi?" },
  ];

case text.includes('ha savolim bor'):
case text.includes('ha bitta savolim bor'):
case text.includes('ha savolim bor edi'):
case text.includes('ha bitta savolim bor edi'):
case text.includes('ha savol bor'):
case text.includes('ha bitta savol bor'):
case text.includes('xa savolim bor'):
case text.includes('xa bitta savolim bor'):
case text.includes('xa savol bor'):
case text.includes('xaa savolim bor edi'):
case text.includes('xaaa bitta savol bor'):
case text.includes('haa savolim bor edi'):
case text.includes('xa savolim bor edi'):
case text.includes('ha savol bersam bo\'ladimi'):
case text.includes('xa savol bersam bo\'ladimi'):
case text.includes('ha bitta narsani so\'ramoqchiydim'):
case text.includes('xa bitta narsani so\'ramoqchiydim'):
case text.includes('ha bitta narsani suramoqchiydim'):
case text.includes('xa bitta narsani suramoqchiydim'):
case text.includes('ha bitta narsani soramoqchiydim'):
case text.includes('xa bitta narsani soramoqchiydim'):
case text.includes('ha savolim bor aytaymi'):
case text.includes('xa savolim bor etaymi'):
case text.includes('ha savolim bor etvoring'):
case text.includes('ha savol bor edi srocno'):
case text.includes('xa savol bor edi srocno'):
case text.includes('ha bitta savol bor edi srochna'):
case text.includes('xa bitta savol bor edi srochna'):
case text.includes('ha savolim bor edi yordam bervoring'):
case text.includes('xa savolim bor edi yordam bervoring'):
case text.includes('ha savol bor edi yordam berib yuboring'):
case text.includes('ha bitta narsani tushunmadim'):
case text.includes('xa bitta narsani tushunmadim'):
case text.includes('ha bitta narsaga aqlim yetmayapti'):
case text.includes('xa bitta narsaga aqlim yetmayapti'):
case text.includes('ha savolim bor javob berasizmi'):
case text.includes('xa savolim bor javob berasizmi'):
case text.includes('ha savol bersam maylimi'):
case text.includes('xa savol bersam maylimi'):
case text.includes('ha bitta savol bersam maylimi'):
case text.includes('xa bitta savol bersam maylimi'):
case text.includes('ha bitta narsa so\'rasam bo\'ladimi'):
case text.includes('xa bitta narsa so\'rasam bo\'ladimi'):
case text.includes('ha bitta narsa so\'rasam maylimi'):
case text.includes('xa bitta narsa so\'rasam maylimi'):
case text.includes('ha bitta narsani so\'rab olsam bo\'ladimi'):
case text.includes('xa bitta narsani so\'rab olsam bo\'ladimi'):
case text.includes('ha bitta narsani so\'rab olsam maylimi'):
case text.includes('xa bitta narsani so\'rab olsam maylimi'):
case text.includes('ha to\'g\'ri savolim bor'):
case text.includes('xa to\'g\'ri savolim bor'):
case text.includes('ha to\'g\'ri bitta savol bor edi'):
case text.includes('xa to\'g\'ri bitta savol bor edi'):
case text.includes('ha savolim bor tushuntirvorasizmi'):
case text.includes('xa savolim bor tushuntirvorasizmi'):
case text.includes('ha savolim bor aytvorasizmi'):
case text.includes('xa savolim bor aytvorasizmi'):
case text.includes('ha bitta narsani bilib bermaysizmi'):
case text.includes('xa bitta narsani bilib bermaysizmi'):
case text.includes('ha savol bor edi javob bering'):
case text.includes('xa savol bor edi javob bering'):
case text.includes('ha savolim bor edi yozvoring'):
case text.includes('xa savolim bor edi yozvoring'):
case text.includes('ha savolim bor edi yordam kere'):
case text.includes('xa savolim bor edi yordam kere'):
case text.includes('ha savolim bor edi yordam kerak'):
case text.includes('xa savolim bor edi yordam kerak'):
case text.includes('ha bitta savol bor maylimi'):
case text.includes('xa bitta savol bor maylimi'):
case text.includes('ha bitta savol bor bo\'ladimi'):
case text.includes('xa bitta savol bor bo\'ladimi'):
case text.includes('ha bitta narsa bor so\'rasam bo\'ladimi'):
case text.includes('xa bitta narsa bor so\'rasam bo\'ladimi'):
case text.includes('ha bitta narsa bor so\'rasam maylimi'):
case text.includes('xa bitta narsa bor so\'rasam maylimi'):
case text.includes('ha savolim bor edi vaqtingiz bormi'):
case text.includes('xa savolim bor edi vaqtingiz bormi'):
case text.includes('ha savol bersam bo\'ladimi vaqting bormi'):
case text.includes('xa savol bersam bo\'ladimi vaqting bormi'):
case text.includes('ha bitta narsa so\'rasam bo\'ladimi vaqting bormi'):
case text.includes('xa bitta narsa so\'rasam bo\'ladimi vaqting bormi'):
case text.includes('ha savol bor srocniy'):
case text.includes('xa savol bor srocniy'):
case text.includes('ha savolim bor edi iltimos'):
case text.includes('xa savolim bor edi iltimos'):
case text.includes('ha bitta narsa so\'rasam maylimi iltimos'):
case text.includes('xa bitta narsa so\'rasam maylimi iltimos'):
case text.includes('ha savol bor edi javob berarsiz'):
case text.includes('xa savol bor edi javob berarsiz'):
case text.includes('ha savolim bor edi qisqagina'):
case text.includes('xa savolim bor edi qisqagina'):
case text.includes('ha bitta savol bor edi tezda'):
case text.includes('xa bitta savol bor edi tezda'):
case text.includes('ha savolim bor edi yozsam bo\'ladimi'):
case text.includes('xa savolim bor edi yozsam bo\'ladimi'):
case text.includes('ha savol bor edi yozsam maylimi'):
case text.includes('xa savol bor edi yozsam maylimi'):
case text.includes('ha savol bor edi tushunmayapman'):
case text.includes('xa savol bor edi tushunmayapman'):
case text.includes('ha bitta narsa so\'ramoqchiydim tushunmovchilik bo\'ldi'):
case text.includes('xa bitta narsa so\'ramoqchiydim tushunmovchilik bo\'ldi'):
case text.includes('ha savolim bor edi bittagina'):
case text.includes('xa savolim bor edi bittagina'):
case text.includes('ha bitta savolim bor edi xolos'):
case text.includes('xa bitta savolim bor edi xolos'):
case text.includes('ha savol bor edi mumkinmi'):
case text.includes('xa savol bor edi mumkinmi'):
case text.includes('ha bitta savol bersam mumkinmi'):
case text.includes('xa bitta savol bersam mumkinmi'):
case text.includes('ha savolim bor edi ruxsat bering'):
case text.includes('xa savolim bor edi ruxsat bering'):
case text.includes('ha savolim bor edi ruxsat berasizmi'):
case text.includes('xa savolim bor edi ruxsat berasizmi'):
case text.includes('ha savol bor edi srocna aytvorin'):
case text.includes('xa savol bor edi srocna aytvorin'):
case text.includes('ha savolim bor edi yordam bervorin'):
case text.includes('xa savolim bor edi yordam bervorin'):
case text.includes('ha bitta narsa so\'rasam bo\'ladimi do\'stim'):
case text.includes('xa bitta narsa so\'rasam bo\'ladimi do\'stim'):
case text.includes('ha bitta savol bor edi og\'ayni'):
case text.includes('xa bitta savol bor edi og\'ayni'):
case text.includes('ha bitta narsa so\'rasam bo\'ladimi jura'):
case text.includes('xa bitta narsa so\'rasam bo\'ladimi jura'):
case text.includes('ha savol bor edi aka'):
case text.includes('xa savol bor edi aka'):
case text.includes('ha bitta savol bor uka'):
case text.includes('xa bitta savol bor uka'):
case text.includes('ha bitta savolim bor edi oka'):
case text.includes('xa bitta savolim bor edi oka'):
case text.includes('ha savolim bor edi opa'):
case text.includes('xa savolim bor edi opa'):
case text.includes('ha savolim bor edi singlim'):
case text.includes('xa savolim bor edi singlim'):
case text.includes('ha bitta savol bersam rozimisiz'):
case text.includes('xa bitta savol bersam rozimisiz'):
case text.includes('ha bitta narsa so\'rasam qarshi emasmisiz'):
case text.includes('xa bitta narsa so\'rasam qarshi emasmisiz'):
case text.includes('ha savol bor edi yo\'q demaysizmi'):
case text.includes('xa savol bor edi yo\'q demaysizmi'):
case text.includes('ha bitta narsa so\'rasam maylimi yo\'qmi'):
case text.includes('xa bitta narsa so\'rasam maylimi yo\'qmi'):
case text.includes('ha savol bersam bo\'ladimi yo\'qmi'):
case text.includes('xa savol bersam bo\'ladimi yo\'qmi'):
case text.includes('ha savolim bor edi yordam kerak bo\'votti'):
case text.includes('xa savolim bor edi yordam kerak bo\'votti'):
case text.includes('ha savolim bor edi qanaqa qilsa bo\'ladi'):
case text.includes('xa savolim bor edi qanaqa qilsa bo\'ladi'):
case text.includes('ha bitta narsa so\'ramoqchiydim qanday bo\'ladi'):
case text.includes('xa bitta narsa so\'ramoqchiydim qanday bo\'ladi'):
case text.includes('ha savol bor edi nima qilsam bo\'ladi'):
case text.includes('xa savol bor edi nima qilsam bo\'ladi'):
case text.includes('ha bitta savolim bor edi javobini aytasizmi'):
case text.includes('xa bitta savolim bor edi javobini aytasizmi'):
case text.includes('ha savolim bor edi bitta narsaga tushunmadim'):
case text.includes('xa savolim bor edi bitta narsaga tushunmadim'):
case text.includes('ha bitta savol bor edi tushuntirib bering'):
case text.includes('xa bitta savol bor edi tushuntirib bering'):
case text.includes('ha savolim bor edi yozsam bo\'ladimi yo\'qmi'):
case text.includes('xa savolim bor edi yozsam bo\'ladimi yo\'qmi'):
case text.includes('ha bitta narsani bilmoqchiydim mumkinmi'):
case text.includes('xa bitta narsani bilmoqchiydim mumkinmi'):
case text.includes('ha bitta savol bermoqchiydim vaqtingiz bormi'):
case text.includes('xa bitta savol bermoqchiydim vaqtingiz bormi'):
case text.includes('ha savol bor edi yordamingiz kerak'):
case text.includes('xa savol bor edi yordamingiz kerak'):
case text.includes('ha savolim bor edi maslahat kerak'):
case text.includes('xa savolim bor edi maslahat kerak'):
case text.includes('ha bitta narsani so\'ramoqchiydim maslahat bering'):
case text.includes('xa bitta narsani so\'ramoqchiydim maslahat bering'):
case text.includes('ha savolim bor edi buni qanday qilsa bo\'ladi'):
case text.includes('xa savolim bor edi buni qanday qilsa bo\'ladi'):
case text.includes('ha savolim bor edi yordam bervoring iltimos'):
case text.includes('xa savolim bor edi yordam bervoring iltimos'):
case text.includes('ha bitta savol bor edi juda muhim'):
case text.includes('xa bitta savol bor edi juda muhim'):
case text.includes('ha savol bor edi juda srocna'):
case text.includes('xa savol bor edi juda srocna'):
case text.includes('ha bitta narsani bilib bering iltimos savolim bor edi'):
case text.includes('xa bitta narsani bilib bering iltimos savolim bor edi'):
case text.includes('ha savolim bor edi bitta yordam qivoring'):
case text.includes('xa savolim bor edi bitta yordam qivoring'):
case text.includes('ha savol bor edi buni qanaqa tushunsa bo\'ladi'):
case text.includes('xa savol bor edi buni qanaqa tushunsa bo\'ladi'):
case text.includes('ha bitta narsaga aqlim yetmayapti savol bor edi'):
case text.includes('xa bitta narsaga aqlim yetmayapti savol bor edi'):
case text.includes('ha savolim bor edi buni kim biladi'):
case text.includes('xa savolim bor edi buni kim biladi'):
case text.includes('ha savol bor edi bitta narsani aytvorasizmi'):
case text.includes('xa savol bor edi bitta narsani aytvorasizmi'):
case text.includes('ha savolim bor edi bitta narsani tushuntirasizmi'):
case text.includes('xa savolim bor edi bitta narsani tushuntirasizmi'):
case text.includes('ha savol bor edi ruxsat bering aytishga'):
case text.includes('xa savol bor edi ruxsat bering aytishga'):
case text.includes('ha savolim bor edi buni qanday tushunsa bo\'ladi'):
case text.includes('xa savolim bor edi buni qanday tushunsa bo\'ladi'):
case text.includes('ha bitta narsa bor edi so\'ramoqchi bo\'lganim'):
case text.includes('xa bitta narsa bor edi so\'ramoqchi bo\'lganim'):
case text.includes('ha savolim bor edi srocna yordam kere'):
case text.includes('xa savol bor edi srocna yordam kere'):
case text.includes('ha savolim bor edi aytib berolasizmi'):
case text.includes('xa savolim bor edi aytib berolasizmi'):
case text.includes('ha bitta narsaga yordam kerak edi savol bor'):
case text.includes('xa bitta narsaga yordam kerak edi savol bor'):
case text.includes('ha savolim bor edi vaqtingiz bo\'lganda javob bering'):
case text.includes('xa savolim bor edi vaqtingiz bo\'lganda javob bering'):
case text.includes('ha savol bor edi javobini kutaman'):
case text.includes('xa savol bor edi javobini kutaman'):
  return [
    { type: "text", content: "Albatta, marhamat 🙂\nSavolingni ayt, tinglayapman." },
  ];

case text.includes('ozbekistondagi eng zo\'r mashina qaysi?'): 
case text.includes('uzbekistonda eng zor moshna qaysi'):
case text.includes('ozbekistonda eng zo\'r moshina qaysi?'):
case text.includes('ozbekistonda eng zo\'r moshina qaysi'):
case text.includes('uzbdagi eng zo\'r moshina'):
case text.includes('uzbdagi eng zo\'r moshina?'):
case text.includes('ozbekistondagi eng zo\'r moshina?'):
case text.includes('ozbekistondagi eng zo\'r moshina'):
  return [
    { type: "text", content: "O'zbekistondagi eng zo'r mashina deganda ko'\pincha Taxo avtomabili nazarda tutiladi" },
    { type: "text", content: "Bazi hollarda bu mashina orqali Toyona berish xazillariham mavjud.😂" },
    { type: "text", content: "Yani siz uylanishingiz uchun bo'lajak qaynota  o\'z qizi uchun Taxo avtomabilini so'\raydi😁!" },
    { type: "text", content: "Yana qanday savollaringizga men javob berishim kerak?" },
  ];

    default:
      return { type: "text", content: "Server band! Iltimos keyinroq yana urinib ko\'ring." };
  }
}