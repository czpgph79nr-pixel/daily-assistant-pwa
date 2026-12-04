/* 하루비서 — 생활 정보 PWA
 * 순수 정적 파일. 빌드 도구 없음. ES2017 이하 문법만 사용.
 * 모든 API 키는 localStorage에만 저장한다. */
(function () {
  'use strict';

  /* =========================================================
   * 상수
   * ======================================================= */
  var VERSION = '1.0.0';
  var PREFIX = 'haru.';
  var K = {
    settings: PREFIX + 'settings.v1',
    weather: PREFIX + 'weather.v1',
    air: PREFIX + 'air.v1',
    news: PREFIX + 'news.v1.',
    support: PREFIX + 'support.v1',
    notify: PREFIX + 'notify.v1'
  };

  var DEFAULT_LOCATION = { name: '인덕원', lat: 37.3997, lon: 126.9766 };

  var DEFAULTS = {
    location: { name: '인덕원', lat: 37.3997, lon: 126.9766 },
    station: '부림동',
    dataKey: '',
    aiKey: '',
    aiModel: 'gpt-4o-mini',
    thresholds: { pm25: 35, pm10: 80, diurnal: 10, precip: 60 },
    notifyEnabled: true,
    pushEnabled: true,
    keywords: ['육아', '주거', '청년'],
    theme: 'auto'
  };

  var VIEW_TITLES = { home: '홈', news: '뉴스', support: '지원사업', assistant: '비서', settings: '설정' };
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  var NEWS_CATS = [
    { id: '주요', url: 'https://news.google.com/rss?hl=ko&gl=KR&ceid=KR:ko' },
    { id: '경제', url: 'https://news.google.com/rss/search?q=' + encodeURIComponent('경제 when:2d') + '&hl=ko&gl=KR&ceid=KR:ko' },
    { id: '기술', url: 'https://news.google.com/rss/search?q=' + encodeURIComponent('기술 OR IT OR 인공지능 when:2d') + '&hl=ko&gl=KR&ceid=KR:ko' },
    { id: '세계', url: 'https://news.google.com/rss/search?q=' + encodeURIComponent('세계 OR 국제 when:2d') + '&hl=ko&gl=KR&ceid=KR:ko' },
    { id: '스포츠', url: 'https://news.google.com/rss/search?q=' + encodeURIComponent('스포츠 when:2d') + '&hl=ko&gl=KR&ceid=KR:ko' }
  ];

  var QUICK_QUESTIONS = [
    '오늘 우산 챙겨야 해?',
    '미세먼지 괜찮아?',
    '오늘 뉴스 3줄로 요약해 줘',
    '나한테 맞는 지원사업 있어?',
    '이번 주 옷차림 추천해 줘'
  ];

  var SAMPLE_SUPPORT = [
    {
      id: 'SAMPLE-1', sample: true, field: '주거', type: '현금',
      name: '청년 주거급여 분리지급 (예시)',
      purpose: '부모와 따로 사는 청년에게 주거급여를 청년 명의로 지급하는 제도입니다.',
      target: '만 19~30세 미혼 청년으로 소득·재산 기준을 충족하는 경우',
      deadline: '상시 신청', org: '국토교통부', tel: '1600-1004',
      url: 'https://www.gov.kr/portal/rcvfvrSvc/main'
    },
    {
      id: 'SAMPLE-2', sample: true, field: '출산/입양', type: '현금',
      name: '육아휴직 급여 (예시)',
      purpose: '육아휴직 중인 근로자에게 급여 일부를 지원합니다.',
      target: '만 8세 이하 또는 초등학교 2학년 이하 자녀를 둔 근로자',
      deadline: '휴직 시작 후 30일 이내 신청', org: '고용노동부', tel: '1350',
      url: 'https://www.gov.kr/portal/rcvfvrSvc/main'
    },
    {
      id: 'SAMPLE-3', sample: true, field: '일자리', type: '자산형성',
      name: '청년내일저축계좌 (예시)',
      purpose: '저소득 청년이 매월 저축하면 정부가 같은 금액을 더해 주는 자산형성 사업입니다.',
      target: '만 15~39세 청년으로 기준 중위소득 100% 이하 등 요건 충족 시',
      deadline: '연중 모집 기간 확인', org: '보건복지부', tel: '129',
      url: 'https://www.gov.kr/portal/rcvfvrSvc/main'
    }
  ];

  var SYSTEM_PROMPT = [
    '너는 사용자의 생활 비서다. 한국어로 짧고 분명하게 답한다.',
    '아래 [현재 상황]에 있는 실시간 요약을 우선 근거로 삼고, 그 범위를 벗어난 사실은 추측하지 않는다.',
    '확실하지 않으면 "지금 불러온 정보로는 알 수 없어요"라고 말하고, 필요한 확인 방법을 한 줄로 알려 준다.',
    '답은 보통 3~6줄, 필요하면 짧은 목록으로 정리한다. 과장된 인사말이나 이모지는 쓰지 않는다.',
    '날씨·미세먼지·뉴스·지원사업 수치는 [현재 상황]에 적힌 값을 그대로 인용한다.'
  ].join('\n');

  /* =========================================================
   * 상태
   * ======================================================= */
  var settings = null;

  var state = {
    view: 'home',
    weather: null,
    air: null,
    alerts: [],
    news: { cat: '주요', items: {}, loading: {}, error: {} },
    support: {
      items: [], page: 1, total: 0, perPage: 100, loading: false,
      field: '전체', search: '', keywordMode: true, sample: false, error: ''
    },
    chat: { messages: [], busy: false },
    notified: { date: '', done: false },
    installEvent: null
  };

  /* =========================================================
   * 유틸
   * ======================================================= */
  function byId(id) { return document.getElementById(id); }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function num(value, fallback, min, max) {
    var n = parseFloat(value);
    if (!isFinite(n)) { return fallback; }
    if (typeof min === 'number' && n < min) { return min; }
    if (typeof max === 'number' && n > max) { return max; }
    return n;
  }

  function round1(v) {
    if (v === null || v === undefined || !isFinite(v)) { return '–'; }
    return String(Math.round(v * 10) / 10);
  }

  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function clearNode(node) {
    if (!node) { return; }
    while (node.firstChild) { node.removeChild(node.firstChild); }
  }

  function make(tag, className, text) {
    var el = document.createElement(tag);
    if (className) { el.className = className; }
    if (text !== undefined && text !== null) { el.textContent = String(text); }
    return el;
  }

  function show(node, visible) {
    if (!node) { return; }
    if (visible) { node.removeAttribute('hidden'); } else { node.setAttribute('hidden', ''); }
  }

  function setText(id, text) {
    var el = byId(id);
    if (el) { el.textContent = text; }
  }

  /* 외부 데이터의 링크는 http(s)만 허용 (javascript: 등 차단) */
  function safeUrl(u) {
    var s = String(u === undefined || u === null ? '' : u).trim();
    if (/^https?:\/\//i.test(s)) { return s; }
    return '';
  }

  /* KST 기준 시각 (브라우저 시간대와 무관) */
  function nowKst() {
    var d = new Date();
    return new Date(d.getTime() + (d.getTimezoneOffset() * 60000) + 9 * 3600000);
  }

  function kstParts() {
    var d = nowKst();
    return {
      y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(),
      hh: d.getUTCHours(), mm: d.getUTCMinutes(), dow: d.getUTCDay()
    };
  }

  function dateKey(parts) {
    var p = parts || kstParts();
    return String(p.y) + pad2(p.m) + pad2(p.d);
  }

  function isoDate(parts) {
    var p = parts || kstParts();
    return String(p.y) + '-' + pad2(p.m) + '-' + pad2(p.d);
  }

  function koreanDate(parts) {
    var p = parts || kstParts();
    return (p.m) + '월 ' + p.d + '일 ' + WEEKDAYS[p.dow] + '요일';
  }

  function hhmm(parts) {
    var p = parts || kstParts();
    return pad2(p.hh) + ':' + pad2(p.mm);
  }

  function timeAgo(date) {
    if (!date || isNaN(date.getTime())) { return ''; }
    var diff = Date.now() - date.getTime();
    if (diff < 0) { diff = 0; }
    var min = Math.floor(diff / 60000);
    if (min < 1) { return '방금'; }
    if (min < 60) { return min + '분 전'; }
    var hour = Math.floor(min / 60);
    if (hour < 24) { return hour + '시간 전'; }
    var day = Math.floor(hour / 24);
    if (day < 7) { return day + '일 전'; }
    var p = { y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate() };
    return p.m + '월 ' + p.d + '일';
  }

  var toastTimer = null;
  function toast(message, ms) {
    var el = byId('toast');
    if (!el) { return; }
    el.textContent = message;
    el.removeAttribute('hidden');
    if (toastTimer) { clearTimeout(toastTimer); }
    toastTimer = setTimeout(function () { el.setAttribute('hidden', ''); }, ms || 2600);
  }

  /* =========================================================
   * 저장소
   * ======================================================= */
  function readSettings() {
    var out = clone(DEFAULTS);
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(K.settings) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') { return out; }

    if (raw.location && typeof raw.location === 'object') {
      out.location = {
        name: String(raw.location.name || DEFAULT_LOCATION.name).slice(0, 24),
        lat: num(raw.location.lat, DEFAULT_LOCATION.lat, -90, 90),
        lon: num(raw.location.lon, DEFAULT_LOCATION.lon, -180, 180)
      };
    }
    if (typeof raw.station === 'string' && raw.station.trim()) { out.station = raw.station.trim().slice(0, 30); }
    if (typeof raw.dataKey === 'string') { out.dataKey = raw.dataKey.trim(); }
    if (typeof raw.aiKey === 'string') { out.aiKey = raw.aiKey.trim(); }
    if (typeof raw.aiModel === 'string' && raw.aiModel) { out.aiModel = raw.aiModel; }
    if (raw.thresholds && typeof raw.thresholds === 'object') {
      out.thresholds = {
        pm25: num(raw.thresholds.pm25, DEFAULTS.thresholds.pm25, 1, 300),
        pm10: num(raw.thresholds.pm10, DEFAULTS.thresholds.pm10, 1, 600),
        diurnal: num(raw.thresholds.diurnal, DEFAULTS.thresholds.diurnal, 1, 40),
        precip: num(raw.thresholds.precip, DEFAULTS.thresholds.precip, 0, 100)
      };
    }
    out.notifyEnabled = raw.notifyEnabled !== false;
    out.pushEnabled = raw.pushEnabled !== false;
    if (Object.prototype.toString.call(raw.keywords) === '[object Array]') {
      var list = [];
      var i;
      for (i = 0; i < raw.keywords.length; i++) {
        var kw = String(raw.keywords[i] || '').trim().slice(0, 20);
        if (kw && list.indexOf(kw) === -1) { list.push(kw); }
      }
      out.keywords = list.slice(0, 20);
    }
    if (raw.theme === 'light' || raw.theme === 'dark' || raw.theme === 'auto') { out.theme = raw.theme; }
    return out;
  }

  function saveSettings() {
    try {
      localStorage.setItem(K.settings, JSON.stringify(settings));
      return true;
    } catch (e) {
      toast('설정을 저장하지 못했어요. 저장 공간을 확인해 주세요.');
      return false;
    }
  }

  function cacheSet(key, value) {
    try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), v: value })); } catch (e) { /* 저장 공간 부족 무시 */ }
  }

  function cacheGet(key, ttl) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) { return null; }
      var obj = JSON.parse(raw);
      if (!obj || typeof obj.t !== 'number') { return null; }
      if (ttl && Date.now() - obj.t > ttl) { return null; }
      return obj.v;
    } catch (e) { return null; }
  }

  function cacheGetStale(key) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) { return null; }
      var obj = JSON.parse(raw);
      return obj ? obj.v : null;
    } catch (e) { return null; }
  }

  /* =========================================================
   * 네트워크
   * ======================================================= */
  function request(url, opts, timeoutMs) {
    var o = opts || {};
    return new Promise(function (resolve, reject) {
      var finished = false;
      var timer = null;
      var controller = null;

      function finish(fn, value) {
        if (finished) { return; }
        finished = true;
        if (timer) { clearTimeout(timer); }
        fn(value);
      }

      var init = { method: o.method || 'GET', headers: o.headers || {}, cache: 'no-store' };
      if (o.body !== undefined) { init.body = o.body; }
      if (typeof AbortController === 'function') {
        controller = new AbortController();
        init.signal = controller.signal;
      }

      timer = setTimeout(function () {
        if (controller) { try { controller.abort(); } catch (e) { /* 무시 */ } }
        finish(reject, new Error('응답이 너무 늦어요'));
      }, timeoutMs || 15000);

      fetch(url, init).then(function (res) {
        return res.text().then(function (text) {
          return { res: res, text: text };
        });
      }).then(function (r) {
        if (!r.res.ok) {
          var err = new Error('HTTP ' + r.res.status);
          err.status = r.res.status;
          err.body = r.text.slice(0, 500);
          try { err.json = JSON.parse(r.text); } catch (e4) { err.json = null; }
          finish(reject, err);
          return;
        }
        if (o.text === true) { finish(resolve, r.text); return; }
        try {
          finish(resolve, JSON.parse(r.text));
        } catch (e2) {
          var err2 = new Error('응답 형식이 예상과 달라요');
          err2.body = r.text.slice(0, 200);
          finish(reject, err2);
        }
      }).catch(function (e3) {
        finish(reject, e3);
      });
    });
  }

  function getJSON(url, ms) {
    return request(url, { headers: { 'Accept': 'application/json' } }, ms);
  }

  function getText(url, ms) {
    return request(url, { headers: { 'Accept': '*/*' }, text: true }, ms || 20000);
  }

  /* data.go.kr 인증키: %가 있으면 이미 인코딩된 키로 보고 그대로 사용 */
  function encodeServiceKey(raw) {
    var key = String(raw === undefined || raw === null ? '' : raw).trim();
    if (!key) { return ''; }
    if (key.indexOf('%') !== -1) { return key; }
    return encodeURIComponent(key);
  }

  /* =========================================================
   * 날씨 코드
   * ======================================================= */
  function wmoInfo(code) {
    var c = Number(code);
    if (c === 0) { return { icon: '☀️', text: '맑음' }; }
    if (c === 1) { return { icon: '🌤️', text: '대체로 맑음' }; }
    if (c === 2) { return { icon: '⛅', text: '구름 조금' }; }
    if (c === 3) { return { icon: '☁️', text: '흐림' }; }
    if (c === 45 || c === 48) { return { icon: '🌫️', text: '안개' }; }
    if (c === 51 || c === 53 || c === 55) { return { icon: '🌦️', text: '이슬비' }; }
    if (c === 56 || c === 57) { return { icon: '🌧️', text: '어는 이슬비' }; }
    if (c === 61 || c === 63 || c === 65) { return { icon: '🌧️', text: '비' }; }
    if (c === 66 || c === 67) { return { icon: '🌧️', text: '어는 비' }; }
    if (c === 71 || c === 73 || c === 75) { return { icon: '❄️', text: '눈' }; }
    if (c === 77) { return { icon: '❄️', text: '눈 알갱이' }; }
    if (c === 80 || c === 81 || c === 82) { return { icon: '🌦️', text: '소나기' }; }
    if (c === 85 || c === 86) { return { icon: '🌨️', text: '소나기 눈' }; }
    if (c === 95) { return { icon: '⛈️', text: '천둥번개' }; }
    if (c === 96 || c === 99) { return { icon: '⛈️', text: '천둥번개·우박' }; }
    return { icon: '🌡️', text: '날씨 정보' };
  }

  function kmaSkyInfo(sky, pty) {
    var p = Number(pty || 0);
    if (p === 1) { return { icon: '🌧️', text: '비' }; }
    if (p === 2) { return { icon: '🌨️', text: '비 또는 눈' }; }
    if (p === 3) { return { icon: '❄️', text: '눈' }; }
    if (p === 4) { return { icon: '🌦️', text: '소나기' }; }
    var s = Number(sky || 0);
    if (s === 1) { return { icon: '☀️', text: '맑음' }; }
    if (s === 3) { return { icon: '⛅', text: '구름 많음' }; }
    if (s === 4) { return { icon: '☁️', text: '흐림' }; }
    return { icon: '🌤️', text: '맑음' };
  }

  function pmGrade(pollutant, value) {
    if (value === null || value === undefined || value === '' || !isFinite(Number(value))) {
      return { code: 0, text: '정보 없음' };
    }
    var v = Number(value);
    var t = pollutant === 'pm25' ? [15, 35, 75] : [30, 80, 150];
    if (v <= t[0]) { return { code: 1, text: '좋음' }; }
    if (v <= t[1]) { return { code: 2, text: '보통' }; }
    if (v <= t[2]) { return { code: 3, text: '나쁨' }; }
    return { code: 4, text: '매우나쁨' };
  }

  function airkoreaGrade(gradeValue, pollutant, value) {
    var g = parseInt(gradeValue, 10);
    if (g >= 1 && g <= 4) {
      var names = { 1: '좋음', 2: '보통', 3: '나쁨', 4: '매우나쁨' };
      return { code: g, text: names[g] };
    }
    return pmGrade(pollutant, value);
  }

  /* 기상청 격자 변환 (Lambert Conformal Conic) */
  function toGrid(lat, lon) {
    var RE = 6371.00877, GRID = 5.0, SLAT1 = 30.0, SLAT2 = 60.0;
    var OLON = 126.0, OLAT = 38.0, XO = 43, YO = 136;
    var DEGRAD = Math.PI / 180.0;
    var re = RE / GRID;
    var slat1 = SLAT1 * DEGRAD, slat2 = SLAT2 * DEGRAD;
    var olon = OLON * DEGRAD, olat = OLAT * DEGRAD;
    var sn = Math.tan(Math.PI * 0.25 + slat2 * 0.5) / Math.tan(Math.PI * 0.25 + slat1 * 0.5);
    sn = Math.log(Math.cos(slat1) / Math.cos(slat2)) / Math.log(sn);
    var sf = Math.tan(Math.PI * 0.25 + slat1 * 0.5);
    sf = Math.pow(sf, sn) * Math.cos(slat1) / sn;
    var ro = Math.tan(Math.PI * 0.25 + olat * 0.5);
    ro = re * sf / Math.pow(ro, sn);
    var ra = Math.tan(Math.PI * 0.25 + lat * DEGRAD * 0.5);
    ra = re * sf / Math.pow(ra, sn);
    var theta = lon * DEGRAD - olon;
    if (theta > Math.PI) { theta -= 2 * Math.PI; }
    if (theta < -Math.PI) { theta += 2 * Math.PI; }
    theta *= sn;
    var x = Math.floor(ra * Math.sin(theta) + XO + 0.5);
    var y = Math.floor(ro - ra * Math.cos(theta) + YO + 0.5);
    return { nx: x, ny: y };
  }

  function kmaBaseTime() {
    var p = kstParts();
    var steps = [2, 5, 8, 11, 14, 17, 20, 23];
    var use = null;
    var i;
    for (i = steps.length - 1; i >= 0; i--) {
      if (p.hh > steps[i] || (p.hh === steps[i] && p.mm >= 15)) { use = steps[i]; break; }
    }
    var y = p.y, m = p.m, d = p.d;
    if (use === null) {
      var prev = new Date(Date.UTC(y, m - 1, d));
      prev.setUTCDate(prev.getUTCDate() - 1);
      y = prev.getUTCFullYear();
      m = prev.getUTCMonth() + 1;
      d = prev.getUTCDate();
      use = 23;
    }
    return { date: String(y) + pad2(m) + pad2(d), time: pad2(use) + '00' };
  }

  /* =========================================================
   * 날씨 불러오기
   * ======================================================= */
  function loadWeather(force) {
    if (!force) {
      var cached = cacheGet(K.weather, 10 * 60 * 1000);
      if (cached) {
        state.weather = cached;
        renderWeather();
        return Promise.resolve();
      }
    }
    if (settings.dataKey) {
      return fetchKmaWeather().then(function (weather) {
        state.weather = weather;
        cacheSet(K.weather, weather);
        renderWeather();
      }).catch(function (err) {
        console.warn('[날씨] 기상청 실패, Open-Meteo로 전환:', err && err.message);
        return fetchOpenMeteoWeather().then(function (weather) {
          state.weather = weather;
          cacheSet(K.weather, weather);
          renderWeather();
          if (err && (err.status === 401 || err.status === 403)) {
            toast('공공데이터포털 키가 유효하지 않아 Open-Meteo로 표시합니다');
          } else {
            toast('기상청 응답을 받지 못해 Open-Meteo로 표시합니다');
          }
        });
      });
    }
    return fetchOpenMeteoWeather().then(function (weather) {
      state.weather = weather;
      cacheSet(K.weather, weather);
      renderWeather();
    }).catch(function (err) {
      console.warn('[날씨] 실패:', err && err.message);
      var stale = cacheGetStale(K.weather);
      if (stale) {
        state.weather = stale;
        renderWeather();
        toast('날씨를 새로 불러오지 못했어요. 저장된 값을 보여 줍니다');
      } else {
        renderWeatherError();
      }
    });
  }

  function fetchOpenMeteoWeather() {
    var lat = settings.location.lat, lon = settings.location.lon;
    var url = 'https://api.open-meteo.com/v1/forecast'
      + '?latitude=' + lat + '&longitude=' + lon
      + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m'
      + '&hourly=temperature_2m,precipitation_probability,weather_code'
      + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
      + '&timezone=Asia%2FSeoul&forecast_days=7&wind_speed_unit=ms';
    return getJSON(url, 15000).then(function (data) {
      if (!data || !data.current || !data.hourly || !data.daily) {
        throw new Error('Open-Meteo 응답 구조가 예상과 달라요');
      }
      var now = data.current;
      var info = wmoInfo(now.weather_code);
      var hourly = data.hourly;
      var daily = data.daily;
      var nowIso = String(now.time || '').slice(0, 13);
      var startIndex = 0;
      var i;
      for (i = 0; i < hourly.time.length; i++) {
        if (String(hourly.time[i]).slice(0, 13) >= nowIso) { startIndex = i; break; }
      }
      var hours = [];
      for (i = startIndex; i < hourly.time.length && hours.length < 12; i++) {
        hours.push({
          time: hourly.time[i],
          temp: hourly.temperature_2m[i],
          pop: hourly.precipitation_probability ? hourly.precipitation_probability[i] : null,
          code: hourly.weather_code ? hourly.weather_code[i] : null
        });
      }
      var days = [];
      for (i = 0; i < daily.time.length; i++) {
        days.push({
          date: daily.time[i],
          code: daily.weather_code[i],
          max: daily.temperature_2m_max[i],
          min: daily.temperature_2m_min[i],
          pop: daily.precipitation_probability_max ? daily.precipitation_probability_max[i] : null
        });
      }
      var todayMax = days.length ? days[0].max : null;
      var todayMin = days.length ? days[0].min : null;
      return {
        source: 'Open-Meteo',
        fetchedAt: Date.now(),
        now: {
          temp: now.temperature_2m,
          feels: now.apparent_temperature,
          humidity: now.relative_humidity_2m,
          wind: now.wind_speed_10m,
          code: now.weather_code,
          icon: info.icon,
          desc: info.text,
          time: now.time
        },
        hours: hours,
        days: days,
        today: { max: todayMax, min: todayMin, pop: days.length ? days[0].pop : null },
        diurnal: (todayMax !== null && todayMin !== null) ? (todayMax - todayMin) : null,
        note: ''
      };
    });
  }

  function fetchKmaWeather() {
    var base = kmaBaseTime();
    var grid = toGrid(settings.location.lat, settings.location.lon);
    var url = 'https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst'
      + '?serviceKey=' + encodeServiceKey(settings.dataKey)
      + '&pageNo=1&numOfRows=1000&dataType=JSON'
      + '&base_date=' + base.date + '&base_time=' + base.time
      + '&nx=' + grid.nx + '&ny=' + grid.ny;
    return getJSON(url, 18000).then(function (res) {
      if (res && res.OpenAPI_ServiceResponse) {
        var msg = res.OpenAPI_ServiceResponse.cmmMsgHeader || {};
        throw new Error('기상청 인증 오류: ' + (msg.returnReasonCode || msg.errMsg || 'unknown'));
      }
      var header = res && res.response && res.response.header;
      if (!header || header.resultCode !== '00') {
        throw new Error('기상청 응답 코드: ' + (header ? header.resultCode : '없음'));
      }
      var body = res.response.body;
      var items = body && body.items ? body.items.item : null;
      if (!items) { throw new Error('기상청 예보 항목이 비어 있어요'); }
      if (Object.prototype.toString.call(items) !== '[object Array]') { items = [items]; }
      return normalizeKma(items, base, grid);
    });
  }

  function normalizeKma(items, base, grid) {
    var slots = {};
    var datePop = {};
    var dateTemps = {};
    var i, it, key, dk;

    for (i = 0; i < items.length; i++) {
      it = items[i];
      key = String(it.fcstDate) + String(it.fcstTime);
      if (!slots[key]) { slots[key] = {}; }
      slots[key][it.category] = it.fcstValue;

      dk = String(it.fcstDate);
      if (!dateTemps[dk]) { dateTemps[dk] = { min: null, max: null, tmx: null, tmn: null, pop: null, sky: null, pty: null, count: 0 }; }
      if (it.category === 'TMP') {
        var t = parseFloat(it.fcstValue);
        if (isFinite(t)) {
          if (dateTemps[dk].min === null || t < dateTemps[dk].min) { dateTemps[dk].min = t; }
          if (dateTemps[dk].max === null || t > dateTemps[dk].max) { dateTemps[dk].max = t; }
        }
      }
      if (it.category === 'TMX') { dateTemps[dk].tmx = parseFloat(it.fcstValue); }
      if (it.category === 'TMN') { dateTemps[dk].tmn = parseFloat(it.fcstValue); }
      if (it.category === 'POP') {
        var pop = parseFloat(it.fcstValue);
        if (isFinite(pop)) {
          datePop[dk] = datePop[dk] === undefined ? pop : Math.max(datePop[dk], pop);
        }
      }
      if (it.category === 'SKY') { dateTemps[dk].sky = it.fcstValue; }
      if (it.category === 'PTY') { dateTemps[dk].pty = it.fcstValue; }
    }

    var keys = Object.keys(slots).sort();
    var p = kstParts();
    var currentSlot = String(p.y) + pad2(p.m) + pad2(p.d) + pad2(p.hh) + '00';
    var hours = [];
    var j;
    for (j = 0; j < keys.length; j++) {
      if (keys[j] < currentSlot) { continue; }
      var slot = slots[keys[j]];
      if (slot.TMP === undefined && slot.POP === undefined) { continue; }
      var hh = keys[j].slice(8, 10);
      var skyInfo = kmaSkyInfo(slot.SKY, slot.PTY);
      hours.push({
        time: keys[j].slice(0, 4) + '-' + keys[j].slice(4, 6) + '-' + keys[j].slice(6, 8) + 'T' + hh + ':00',
        temp: slot.TMP !== undefined ? parseFloat(slot.TMP) : null,
        pop: slot.POP !== undefined ? parseFloat(slot.POP) : null,
        icon: skyInfo.icon,
        desc: skyInfo.text
      });
      if (hours.length >= 12) { break; }
    }

    var dates = Object.keys(dateTemps).sort();
    var days = [];
    for (j = 0; j < dates.length && days.length < 7; j++) {
      dk = dates[j];
      var dt = dateTemps[dk];
      var max = dt.tmx !== null && isFinite(dt.tmx) ? dt.tmx : dt.max;
      var min = dt.tmn !== null && isFinite(dt.tmn) ? dt.tmn : dt.min;
      if (max === null && min === null) { continue; }
      var info = kmaSkyInfo(dt.sky, dt.pty);
      days.push({
        date: dk.slice(0, 4) + '-' + dk.slice(4, 6) + '-' + dk.slice(6, 8),
        code: null,
        icon: info.icon,
        desc: info.text,
        max: max,
        min: min,
        pop: datePop[dk] === undefined ? null : datePop[dk]
      });
    }

    if (!hours.length && !days.length) {
      throw new Error('기상청 예보를 해석하지 못했어요');
    }

    var first = hours.length ? hours[0] : null;
    var today = days.length ? days[0] : null;
    return {
      source: '기상청 단기예보',
      fetchedAt: Date.now(),
      now: {
        temp: first ? first.temp : (today ? today.max : null),
        feels: null,
        humidity: null,
        wind: null,
        code: null,
        icon: first ? first.icon : (today ? today.icon : '🌡️'),
        desc: first ? first.desc : (today ? today.desc : '날씨 정보'),
        time: first ? first.time : ''
      },
      hours: hours,
      days: days,
      today: { max: today ? today.max : null, min: today ? today.min : null, pop: today ? today.pop : null },
      diurnal: (today && today.max !== null && today.min !== null) ? (today.max - today.min) : null,
      note: '기상청 단기예보는 3일까지 제공 · 격자 ' + grid.nx + '/' + grid.ny
    };
  }

  /* =========================================================
   * 대기질 불러오기
   * ======================================================= */
  function loadAir(force) {
    if (!force) {
      var cached = cacheGet(K.air, 10 * 60 * 1000);
      if (cached) {
        state.air = cached;
        renderAir();
        return Promise.resolve();
      }
    }
    if (settings.dataKey) {
      return fetchAirKorea().then(function (air) {
        state.air = air;
        cacheSet(K.air, air);
        renderAir();
      }).catch(function (err) {
        console.warn('[대기질] 에어코리아 실패, Open-Meteo로 전환:', err && err.message);
        return fetchOpenMeteoAir().then(function (air) {
          state.air = air;
          cacheSet(K.air, air);
          renderAir();
          if (err && (err.status === 401 || err.status === 403)) {
            toast('공공데이터포털 키가 유효하지 않아 Open-Meteo로 표시합니다');
          } else {
            toast('에어코리아 응답을 받지 못해 Open-Meteo로 표시합니다');
          }
        });
      });
    }
    return fetchOpenMeteoAir().then(function (air) {
      state.air = air;
      cacheSet(K.air, air);
      renderAir();
    }).catch(function (err) {
      console.warn('[대기질] 실패:', err && err.message);
      var stale = cacheGetStale(K.air);
      if (stale) {
        state.air = stale;
        renderAir();
      } else {
        renderAirError();
      }
    });
  }

  function fetchOpenMeteoAir() {
    var lat = settings.location.lat, lon = settings.location.lon;
    var url = 'https://air-quality-api.open-meteo.com/v1/air-quality'
      + '?latitude=' + lat + '&longitude=' + lon
      + '&current=pm10,pm2_5'
      + '&hourly=pm10,pm2_5'
      + '&timezone=Asia%2FSeoul&past_days=1&forecast_days=2';
    return getJSON(url, 15000).then(function (data) {
      if (!data || !data.current) { throw new Error('대기질 응답 구조가 예상과 달라요'); }
      var hourly = data.hourly;
      var nowIso = String(data.current.time || '').slice(0, 13);
      var idx = 0;
      var i;
      if (hourly && hourly.time) {
        for (i = 0; i < hourly.time.length; i++) {
          if (String(hourly.time[i]).slice(0, 13) >= nowIso) { idx = i; break; }
        }
      }
      var trend = [];
      if (hourly && hourly.time) {
        var start = Math.max(0, idx - 6);
        for (i = start; i <= idx && i < hourly.time.length; i++) {
          trend.push({
            time: hourly.time[i],
            pm10: hourly.pm10 ? hourly.pm10[i] : null,
            pm25: hourly.pm2_5 ? hourly.pm2_5[i] : null
          });
        }
      }
      var pm25 = data.current.pm2_5;
      var pm10 = data.current.pm10;
      return {
        source: 'Open-Meteo 대기질',
        station: settings.location.name,
        fetchedAt: Date.now(),
        time: data.current.time,
        pm25: pm25,
        pm10: pm10,
        pm25Grade: pmGrade('pm25', pm25),
        pm10Grade: pmGrade('pm10', pm10),
        trend: trend,
        note: ''
      };
    });
  }

  function fetchAirKorea() {
    var url = 'https://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getMsrstnAcctoRltmMesureDnsty'
      + '?serviceKey=' + encodeServiceKey(settings.dataKey)
      + '&returnType=json&numOfRows=24&pageNo=1'
      + '&stationName=' + encodeURIComponent(settings.station)
      + '&dataTerm=DAILY&ver=1.3';
    return getJSON(url, 18000).then(function (res) {
      if (res && res.OpenAPI_ServiceResponse) {
        var msg = res.OpenAPI_ServiceResponse.cmmMsgHeader || {};
        throw new Error('에어코리아 인증 오류: ' + (msg.returnReasonCode || msg.errMsg || 'unknown'));
      }
      var header = res && res.response && res.response.header;
      if (!header || header.resultCode !== '00') {
        throw new Error('에어코리아 응답 코드: ' + (header ? header.resultCode : '없음'));
      }
      var items = res.response.body ? res.response.body.items : null;
      if (!items) { throw new Error('측정소 응답이 비어 있어요'); }
      if (Object.prototype.toString.call(items) !== '[object Array]') { items = [items]; }
      if (!items.length) { throw new Error('측정소 "' + settings.station + '" 자료가 없어요'); }

      function toNum(v) {
        var n = parseFloat(v);
        return isFinite(n) ? n : null;
      }

      var rows = [];
      var i;
      for (i = 0; i < items.length; i++) {
        var it = items[i];
        rows.push({
          time: it.dataTime,
          pm10: toNum(it.pm10Value),
          pm25: toNum(it.pm25Value),
          pm10Grade: it.pm10Grade,
          pm25Grade: it.pm25Grade
        });
      }
      rows.sort(function (a, b) { return String(a.time) < String(b.time) ? -1 : 1; });
      var latest = rows[rows.length - 1];
      var trend = rows.slice(Math.max(0, rows.length - 7));

      return {
        source: '에어코리아',
        station: settings.station,
        fetchedAt: Date.now(),
        time: latest.time,
        pm25: latest.pm25,
        pm10: latest.pm10,
        pm25Grade: airkoreaGrade(latest.pm25Grade, 'pm25', latest.pm25),
        pm10Grade: airkoreaGrade(latest.pm10Grade, 'pm10', latest.pm10),
        trend: trend,
        note: '측정소 ' + settings.station
      };
    });
  }

  /* =========================================================
   * 날씨 / 대기질 렌더
   * ======================================================= */
  function renderWeather() {
    var w = state.weather;
    var hoursBox = byId('weatherHours');
    var daysBox = byId('weatherDays');
    var facts = byId('weatherFacts');
    if (!w) { return; }

    setText('weatherSource', w.source);
    setText('weatherIcon', w.now.icon || '🌡️');
    setText('weatherTemp', w.now.temp === null || w.now.temp === undefined ? '–' : Math.round(w.now.temp) + '°');
    setText('weatherDesc', w.now.desc || '날씨 정보');

    clearNode(facts);
    var hi = w.today ? w.today.max : null;
    var lo = w.today ? w.today.min : null;
    var factList = [
      ['체감', w.now.feels === null || w.now.feels === undefined ? '–' : Math.round(w.now.feels) + '°'],
      ['습도', w.now.humidity === null || w.now.humidity === undefined ? '–' : Math.round(w.now.humidity) + '%'],
      ['바람', w.now.wind === null || w.now.wind === undefined ? '–' : round1(w.now.wind) + 'm/s'],
      ['최고/최저', (hi === null || hi === undefined ? '–' : Math.round(hi) + '°') + ' / ' + (lo === null || lo === undefined ? '–' : Math.round(lo) + '°')]
    ];
    var i;
    for (i = 0; i < factList.length; i++) {
      var cell = make('div', 'fact');
      cell.appendChild(make('span', 'fact-label', factList[i][0]));
      cell.appendChild(make('span', 'fact-value', factList[i][1]));
      facts.appendChild(cell);
    }

    clearNode(hoursBox);
    var hourStep = 1;
    if (w.hours && w.hours.length > 1) {
      var t0 = new Date(String(w.hours[0].time).replace(' ', 'T'));
      var t1 = new Date(String(w.hours[1].time).replace(' ', 'T'));
      var gapH = Math.round((t1.getTime() - t0.getTime()) / 3600000);
      if (gapH >= 2) { hourStep = gapH; }
    }
    var nowPrefix = String(kstParts().y) + '-' + pad2(kstParts().m) + '-' + pad2(kstParts().d) + 'T' + pad2(kstParts().hh);
    setText('weatherHoursTitle', hourStep >= 2 ? hourStep + '시간 간격 예보' : '시간별 12시간');
    if (w.hours && w.hours.length) {
      for (i = 0; i < w.hours.length; i++) {
        var h = w.hours[i];
        var isNow = String(h.time).slice(0, 13) === nowPrefix;
        var col = make('div', 'hour' + (isNow ? ' now' : ''));
        col.setAttribute('role', 'listitem');
        var hh = String(h.time).slice(11, 13);
        col.appendChild(make('span', 'hour-time', isNow ? '지금' : hh + '시'));
        col.appendChild(make('span', 'hour-icon', h.icon || wmoInfo(h.code).icon));
        col.appendChild(make('span', 'hour-temp', h.temp === null || h.temp === undefined ? '–' : Math.round(h.temp) + '°'));
        if (h.pop !== null && h.pop !== undefined) {
          col.appendChild(make('span', 'hour-pop', Math.round(h.pop) + '%'));
        }
        hoursBox.appendChild(col);
      }
      var lastH = w.hours[w.hours.length - 1];
      setText('weatherHoursHint', hourStep >= 2 ? String(lastH.time).slice(11, 13) + '시까지' : '지금부터 12시간');
    } else {
      hoursBox.appendChild(make('p', 'status', '시간별 예보가 없습니다.'));
      setText('weatherHoursHint', '');
    }

    clearNode(daysBox);
    if (w.days && w.days.length) {
      var minAll = null, maxAll = null;
      for (i = 0; i < w.days.length; i++) {
        if (w.days[i].min !== null && (minAll === null || w.days[i].min < minAll)) { minAll = w.days[i].min; }
        if (w.days[i].max !== null && (maxAll === null || w.days[i].max > maxAll)) { maxAll = w.days[i].max; }
      }
      var span = (maxAll !== null && minAll !== null && maxAll > minAll) ? (maxAll - minAll) : 1;
      for (i = 0; i < w.days.length; i++) {
        var d = w.days[i];
        var li = make('li', 'day');
        var dateObj = new Date(d.date + 'T00:00:00+09:00');
        var dayName = i === 0 ? '오늘' : WEEKDAYS[dateObj.getDay()] + '요일';
        li.appendChild(make('span', 'day-name' + (i === 0 ? ' today' : ''), dayName));
        li.appendChild(make('span', 'day-icon', d.icon || wmoInfo(d.code).icon));
        var barWrap = make('div', 'day-bar');
        var bar = make('span', '');
        if (d.min !== null && d.max !== null && minAll !== null) {
          var left = ((d.min - minAll) / span) * 100;
          var width = ((d.max - d.min) / span) * 100;
          bar.style.left = Math.max(0, Math.min(100, left)) + '%';
          bar.style.width = Math.max(6, Math.min(100, width)) + '%';
        }
        barWrap.appendChild(bar);
        li.appendChild(barWrap);
        var temps = make('span', 'day-temps');
        temps.appendChild(make('span', 'min', d.min === null ? '–' : Math.round(d.min) + '°'));
        temps.appendChild(make('span', 'max', d.max === null ? '–' : Math.round(d.max) + '°'));
        if (d.pop !== null && d.pop !== undefined && d.pop >= 30) {
          li.appendChild(temps);
          li.appendChild(make('span', 'day-pop', Math.round(d.pop) + '%'));
        } else {
          li.appendChild(temps);
          li.appendChild(make('span', ''));
        }
        daysBox.appendChild(li);
      }
      setText('weatherDaysHint', w.days.length + '일' + (w.note ? ' · ' + w.note : ''));
    } else {
      daysBox.appendChild(make('li', 'status', '주간 예보가 없습니다.'));
    }

    var stamp = w.fetchedAt ? new Date(w.fetchedAt) : null;
    setText('weatherUpdated', stamp ? '업데이트 ' + pad2(stamp.getHours()) + ':' + pad2(stamp.getMinutes()) + ' · ' + w.source : '');
    updateAlerts();
    updateHomeMeta();
    updateContextBox();
  }

  function renderWeatherError() {
    setText('weatherTemp', '–');
    setText('weatherDesc', '날씨를 불러오지 못했어요');
    setText('weatherIcon', '🌐');
    setText('weatherSource', '연결 실패');
    setText('weatherUpdated', '잠시 후 새로고침을 눌러 주세요.');
    var hoursBox = byId('weatherHours');
    if (hoursBox) { clearNode(hoursBox); }
    var daysBox = byId('weatherDays');
    if (daysBox) { clearNode(daysBox); }
    var facts = byId('weatherFacts');
    if (facts) { clearNode(facts); }
  }

  function renderAir() {
    var a = state.air;
    var box = byId('airNow');
    if (!a || !box) { return; }
    setText('airSource', a.source);
    clearNode(box);

    var metrics = [
      { key: 'pm25', label: '초미세먼지 PM2.5', value: a.pm25, grade: a.pm25Grade },
      { key: 'pm10', label: '미세먼지 PM10', value: a.pm10, grade: a.pm10Grade }
    ];
    var i;
    for (i = 0; i < metrics.length; i++) {
      var m = metrics[i];
      var cell = make('div', 'air-metric');
      cell.appendChild(make('span', 'label', m.label));
      var val = make('span', 'value');
      val.appendChild(document.createTextNode(m.value === null || m.value === undefined ? '–' : Math.round(m.value)));
      val.appendChild(make('small', '', '㎍/㎥'));
      cell.appendChild(val);
      var g = m.grade || { code: 0, text: '정보 없음' };
      cell.appendChild(make('span', 'grade g' + g.code, g.text));
      box.appendChild(cell);
    }

    var trendBox = byId('airTrend');
    clearNode(trendBox);
    var trend = a.trend || [];
    if (!trend.length) {
      trendBox.appendChild(make('p', 'status', '추세 자료가 없습니다.'));
    } else {
      var maxVal = 1;
      for (i = 0; i < trend.length; i++) {
        if (trend[i].pm25 !== null && trend[i].pm25 > maxVal) { maxVal = trend[i].pm25; }
      }
      for (i = 0; i < trend.length; i++) {
        var t = trend[i];
        var col = make('div', 'trend-col');
        var bar = make('div', 'trend-bar' + (i === trend.length - 1 ? ' now' : ''));
        var value = t.pm25;
        bar.style.height = Math.max(6, Math.round((value === null ? 0 : value / maxVal) * 62)) + 'px';
        var timeLabel = String(t.time).slice(11, 13);
        var valLabel = make('span', 'trend-val', value === null ? '–' : Math.round(value));
        col.appendChild(valLabel);
        col.appendChild(bar);
        col.appendChild(make('span', 'trend-time', timeLabel ? timeLabel + '시' : ''));
        trendBox.appendChild(col);
      }
    }
    setText('airMeta', (a.time ? '측정 ' + String(a.time).replace('T', ' ').slice(0, 16) : '') + (a.note ? ' · ' + a.note : ''));
    updateAlerts();
    updateHomeMeta();
    updateContextBox();
  }

  function renderAirError() {
    var box = byId('airNow');
    if (box) { clearNode(box); box.appendChild(make('p', 'status', '대기질을 불러오지 못했어요.')); }
    setText('airSource', '연결 실패');
  }

  /* =========================================================
   * 알림 계산
   * ======================================================= */
  function collectAlerts() {
    var alerts = [];
    var th = settings.thresholds;
    var a = state.air;
    var w = state.weather;

    if (a) {
      if (a.pm25 !== null && a.pm25 !== undefined && a.pm25 >= th.pm25) {
        alerts.push({
          code: 'pm25', level: 2,
          title: '초미세먼지 ' + Math.round(a.pm25) + '㎍/㎥ (기준 ' + th.pm25 + ')',
          desc: '마스크를 쓰고 실외 활동은 줄이는 게 좋아요.'
        });
      }
      if (a.pm10 !== null && a.pm10 !== undefined && a.pm10 >= th.pm10) {
        alerts.push({
          code: 'pm10', level: 1,
          title: '미세먼지 ' + Math.round(a.pm10) + '㎍/㎥ (기준 ' + th.pm10 + ')',
          desc: '환기는 짧게, 외출 후에는 손과 얼굴을 씻으세요.'
        });
      }
    }

    if (w) {
      if (w.diurnal !== null && w.diurnal !== undefined && w.diurnal >= th.diurnal) {
        alerts.push({
          code: 'diurnal', level: 1,
          title: '일교차 ' + round1(w.diurnal) + '℃ (기준 ' + th.diurnal + ')',
          desc: '겉옷을 챙기고 아침저녁 체온을 살피세요.'
        });
      }
      var pop = w.today ? w.today.pop : null;
      if (pop !== null && pop !== undefined && pop >= th.precip) {
        alerts.push({
          code: 'rain', level: 1,
          title: '강수확률 ' + Math.round(pop) + '% (기준 ' + th.precip + ')',
          desc: '우산이나 우비를 챙기세요.'
        });
      }
    }

    var keywords = settings.keywords || [];
    var hits = [];
    var cat = state.news.items['주요'] || [];
    var i;
    for (i = 0; i < cat.length && hits.length < 2; i++) {
      var title = cat[i].title || '';
      var j;
      for (j = 0; j < keywords.length; j++) {
        if (title.indexOf(keywords[j]) !== -1) {
          hits.push({ code: 'news-' + i, level: 0, title: '관심 키워드 뉴스: ' + keywords[j], desc: title });
          break;
        }
      }
    }
    if (!hits.length && !state.support.sample && state.support.items.length) {
      for (i = 0; i < state.support.items.length && hits.length < 1; i++) {
        var s = state.support.items[i];
        for (j = 0; j < keywords.length; j++) {
          if ((s.name + ' ' + s.purpose).indexOf(keywords[j]) !== -1) {
            hits.push({ code: 'support', level: 0, title: '관심 키워드 지원사업: ' + keywords[j], desc: s.name });
            break;
          }
        }
      }
    }
    for (i = 0; i < hits.length; i++) { alerts.push(hits[i]); }

    return alerts;
  }

  function renderAlerts(alerts) {
    var badge = byId('alertBadge');
    var list = byId('alertList');
    if (!badge || !list) { return; }
    clearNode(list);
    if (!alerts || !alerts.length) {
      show(badge, false);
      return;
    }
    var shown = alerts.slice(0, 4);
    var i;
    for (i = 0; i < shown.length; i++) {
      var li = make('li', 'alert-item');
      li.appendChild(make('span', 'dot'));
      var text = make('span', '');
      text.appendChild(document.createTextNode(shown[i].title));
      if (shown[i].desc) { text.appendChild(make('span', 'alert-desc', shown[i].desc)); }
      li.appendChild(text);
      list.appendChild(li);
    }
    setText('alertTitleText', '오늘 챙길 것 ' + alerts.length + '가지');
    show(badge, true);
  }

  function updateAlerts() {
    var alerts = collectAlerts();
    state.alerts = alerts;
    renderAlerts(alerts);
    if (alerts.length) { maybeNotify(alerts); }
  }

  function readNotifyLog() {
    try {
      var raw = JSON.parse(localStorage.getItem(K.notify) || 'null');
      if (raw && typeof raw === 'object' && raw.date) { return raw; }
    } catch (e) { /* 무시 */ }
    return { date: '', codes: [] };
  }

  function maybeNotify(alerts) {
    if (!settings.notifyEnabled || !settings.pushEnabled) { return; }
    if (!('Notification' in window) || Notification.permission !== 'granted') { return; }
    if (!('serviceWorker' in navigator)) { return; }

    var today = isoDate();
    var log = readNotifyLog();
    if (log.date === today) { return; }
    if (state.notified.done && state.notified.date === today) { return; }
    var fresh = alerts;
    var bodyLines = [];
    var i;
    for (i = 0; i < fresh.length && i < 3; i++) { bodyLines.push(fresh[i].title); }
    state.notified = { date: today, done: true };

    navigator.serviceWorker.ready.then(function (reg) {
      return reg.showNotification('오늘의 생활 알림', {
        body: bodyLines.join('\n'),
        icon: 'icon-192.png',
        badge: 'icon-192.png',
        tag: 'haru-daily-' + today,
        renotify: false,
        data: { url: './index.html' }
      });
    }).then(function () {
      var codes = [];
      for (i = 0; i < fresh.length; i++) { codes.push(fresh[i].code); }
      try { localStorage.setItem(K.notify, JSON.stringify({ date: today, codes: codes })); } catch (e) { /* 무시 */ }
    }).catch(function (err) {
      state.notified = { date: '', done: false };
      console.warn('[알림] 표시 실패:', err && err.message);
    });
  }

  /* =========================================================
   * 뉴스
   * ======================================================= */
  function newsUrl(catId) {
    var i;
    for (i = 0; i < NEWS_CATS.length; i++) {
      if (NEWS_CATS[i].id === catId) { return NEWS_CATS[i].url; }
    }
    return NEWS_CATS[0].url;
  }

  function splitTitle(title, source) {
    var t = String(title || '').trim();
    var src = source || '';
    if (!src) {
      var idx = t.lastIndexOf(' - ');
      if (idx > 0 && t.length - idx < 30) {
        src = t.slice(idx + 3).trim();
        t = t.slice(0, idx).trim();
      }
    } else {
      var suffix = ' - ' + src;
      if (t.length > suffix.length && t.slice(t.length - suffix.length) === suffix) {
        t = t.slice(0, t.length - suffix.length).trim();
      }
    }
    return { title: t, source: src || 'Google 뉴스' };
  }

  function parsePubDate(value) {
    if (!value) { return null; }
    var s = String(value).trim();
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/);
    if (m) {
      /* rss2json은 UTC 시각을 "YYYY-MM-DD HH:mm:ss"로 준다 */
      return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])));
    }
    var d = new Date(s);
    if (!isNaN(d.getTime())) { return d; }
    return null;
  }

  function fetchNews(catId, force) {
    var i;
    for (i = 0; i < NEWS_CATS.length; i++) {
      if (NEWS_CATS[i].id === catId) { catId = NEWS_CATS[i].id; break; }
    }
    var cacheKey = K.news + catId;

    if (!force) {
      var cached = cacheGet(cacheKey, 10 * 60 * 1000);
      if (cached && cached.length) {
        state.news.items[catId] = cached;
        renderNewsView();
        renderHomeNews();
        updateAlerts();
        return Promise.resolve();
      }
    }
    if (state.news.loading[catId]) { return Promise.resolve(); }
    state.news.loading[catId] = true;
    state.news.error[catId] = '';
    renderNewsStatus();

    var feed = newsUrl(catId);
    return fetchNewsViaRss2json(feed).catch(function (err) {
      console.warn('[뉴스] rss2json 실패:', err && err.message);
      return new Promise(function (resolve) {
        setTimeout(resolve, 1200);
      }).then(function () {
        return fetchNewsViaRss2json(feed);
      });
    }).catch(function (err2) {
      console.warn('[뉴스] rss2json 재시도 실패:', err2 && err2.message);
      return fetchNewsViaProxy(feed, 0);
    }).then(function (items) {
      if (!items || !items.length) { throw new Error('뉴스 항목이 비어 있어요'); }
      state.news.items[catId] = items;
      cacheSet(cacheKey, items);
      state.news.loading[catId] = false;
      renderNewsView();
      renderHomeNews();
      updateAlerts();
    }).catch(function (err) {
      console.warn('[뉴스] 최종 실패:', err && err.message);
      state.news.loading[catId] = false;
      var stale = cacheGetStale(cacheKey);
      if (stale && stale.length) {
        state.news.items[catId] = stale;
        state.news.error[catId] = '새 소식을 못 받아 저장된 목록을 보여 줍니다.';
        renderNewsView();
        renderHomeNews();
      } else {
        state.news.error[catId] = '뉴스를 불러오지 못했어요. 잠시 후 새로고침해 주세요.';
        renderNewsView();
        renderHomeNews();
      }
    });
  }

  function fetchNewsViaRss2json(feedUrl) {
    var url = 'https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(feedUrl) + '&count=30';
    return getJSON(url, 18000).then(function (data) {
      if (!data || data.status !== 'ok' || !data.items || !data.items.length) {
        throw new Error('rss2json 응답 없음');
      }
      var items = [];
      var i;
      for (i = 0; i < data.items.length; i++) {
        var raw = data.items[i];
        var parts = splitTitle(raw.title, raw.author || '');
        items.push({
          title: parts.title,
          source: parts.source,
          link: raw.link,
          published: parsePubDate(raw.pubDate),
          ts: parsePubDate(raw.pubDate) ? parsePubDate(raw.pubDate).getTime() : 0
        });
      }
      return dedupeNews(items);
    });
  }

  function fetchNewsViaProxy(feedUrl, index) {
    var routes = [
      function (u) { return 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u); },
      function (u) { return 'https://api.allorigins.win/get?url=' + encodeURIComponent(u); },
      function (u) { return 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u); }
    ];
    if (index >= routes.length) { return Promise.reject(new Error('프록시를 모두 시도했어요')); }
    var url = routes[index](feedUrl);
    var isWrapped = index === 1;
    return getText(url, 22000).then(function (text) {
      if (!text || text.indexOf('<') === -1) { throw new Error('빈 응답'); }
      var xml = text;
      if (isWrapped) {
        var parsed = JSON.parse(text);
        xml = parsed && parsed.contents ? parsed.contents : '';
      }
      if (!xml || xml.indexOf('<rss') === -1) { throw new Error('RSS 형식이 아니에요'); }
      return parseRss(xml);
    }).catch(function (err) {
      console.warn('[뉴스] 프록시 ' + index + ' 실패:', err && err.message);
      return fetchNewsViaProxy(feedUrl, index + 1);
    });
  }

  function parseRss(xml) {
    var doc = new DOMParser().parseFromString(xml, 'text/xml');
    var errorNodes = doc.getElementsByTagName('parsererror');
    if (errorNodes && errorNodes.length) { throw new Error('RSS 파싱 오류'); }
    var nodes = doc.getElementsByTagName('item');
    var items = [];
    var i;
    for (i = 0; i < nodes.length && i < 30; i++) {
      var node = nodes[i];
      var titleNode = node.getElementsByTagName('title')[0];
      var linkNode = node.getElementsByTagName('link')[0];
      var dateNode = node.getElementsByTagName('pubDate')[0];
      var sourceNode = node.getElementsByTagName('source')[0];
      var rawTitle = titleNode ? titleNode.textContent : '';
      var sourceText = sourceNode ? sourceNode.textContent : '';
      var parts = splitTitle(rawTitle, sourceText);
      var published = dateNode ? parsePubDate(dateNode.textContent) : null;
      items.push({
        title: parts.title,
        source: parts.source,
        link: linkNode ? linkNode.textContent : '',
        published: published,
        ts: published ? published.getTime() : 0
      });
    }
    return dedupeNews(items);
  }

  function dedupeNews(items) {
    var seen = {};
    var out = [];
    var i;
    for (i = 0; i < items.length; i++) {
      var key = items[i].title;
      if (!items[i].title || !items[i].link || seen[key]) { continue; }
      seen[key] = true;
      out.push(items[i]);
    }
    out.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    return out;
  }

  function renderNewsChips() {
    var box = byId('newsTabChips');
    if (!box) { return; }
    clearNode(box);
    var i;
    for (i = 0; i < NEWS_CATS.length; i++) {
      var cat = NEWS_CATS[i];
      var btn = make('button', 'chip' + (state.news.cat === cat.id ? ' is-active' : ''), cat.id);
      btn.type = 'button';
      btn.setAttribute('data-news-cat', cat.id);
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', state.news.cat === cat.id ? 'true' : 'false');
      box.appendChild(btn);
    }
  }

  function renderNewsStatus() {
    var cat = state.news.cat;
    var box = byId('newsStatus');
    if (!box) { return; }
    if (state.news.loading[cat]) { box.textContent = '뉴스를 불러오는 중…'; show(box, true); return; }
    if (state.news.error[cat]) { box.textContent = state.news.error[cat]; show(box, true); return; }
    var items = state.news.items[cat] || [];
    if (!items.length) { box.textContent = '표시할 뉴스가 없습니다.'; show(box, true); return; }
    box.textContent = '';
    show(box, false);
  }

  function renderNewsView() {
    renderNewsChips();
    renderNewsStatus();
    var list = byId('newsList');
    if (!list) { return; }
    clearNode(list);
    var items = state.news.items[state.news.cat] || [];
    var i;
    for (i = 0; i < items.length; i++) {
      var item = items[i];
      var href = safeUrl(item.link);
      var a = make('a', 'news-item');
      if (href) {
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      a.appendChild(make('span', 'news-title', item.title));
      var meta = make('span', 'news-meta');
      meta.appendChild(make('span', 'news-source', item.source));
      if (item.published) { meta.appendChild(make('span', '', timeAgo(item.published))); }
      a.appendChild(meta);
      var li = make('li', '');
      li.appendChild(a);
      list.appendChild(li);
    }
  }

  function renderHomeNews() {
    var box = byId('homeNews');
    if (!box) { return; }
    clearNode(box);
    var items = (state.news.items['주요'] || []).slice(0, 3);
    if (!items.length) {
      var loading = state.news.loading['주요'];
      box.appendChild(make('li', 'status', loading ? '뉴스를 불러오는 중…' : '표시할 뉴스가 없습니다.'));
      return;
    }
    var i;
    for (i = 0; i < items.length; i++) {
      var li = make('li', '');
      li.appendChild(make('span', 'rank', String(i + 1)));
      var href = safeUrl(items[i].link);
      var a = make('a', '');
      if (href) {
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      a.appendChild(document.createTextNode(items[i].title));
      a.appendChild(make('span', 'mini-meta', items[i].source + (items[i].published ? ' · ' + timeAgo(items[i].published) : '')));
      li.appendChild(a);
      box.appendChild(li);
    }
  }

  /* =========================================================
   * 지원사업
   * ======================================================= */
  function mapSupportRow(row) {
    function pick(keys) {
      var i;
      for (i = 0; i < keys.length; i++) {
        if (row[keys[i]] !== undefined && row[keys[i]] !== null && String(row[keys[i]]).trim() !== '') {
          return String(row[keys[i]]).trim();
        }
      }
      return '';
    }
    return {
      id: pick(['서비스ID', 'SVC_ID', 'svcId', 'serviceId']),
      name: pick(['서비스명', 'SVC_NM']),
      purpose: pick(['서비스목적요약', '서비스목적']),
      target: pick(['지원대상']),
      content: pick(['지원내용']),
      field: pick(['서비스분야']),
      type: pick(['지원유형']),
      org: pick(['소관기관명']),
      dept: pick(['부서명']),
      tel: pick(['전화문의', '문의처']),
      deadline: pick(['신청기한']),
      url: pick(['상세조회URL', '온라인신청사이트URL']),
      updated: pick(['수정일시']),
      sample: false
    };
  }

  function loadSupport(force, more) {
    if (!settings.dataKey) {
      state.support.sample = true;
      state.support.items = SAMPLE_SUPPORT.slice();
      state.support.total = SAMPLE_SUPPORT.length;
      renderSupport();
      return Promise.resolve();
    }
    if (state.support.loading) { return Promise.resolve(); }
    if (!force && !more && state.support.items.length) {
      renderSupport();
      return Promise.resolve();
    }

    var page = more ? state.support.page + 1 : 1;
    state.support.loading = true;
    state.support.error = '';
    state.support.sample = false;
    renderSupportStatus();

    var url = 'https://api.odcloud.kr/api/gov24/v3/serviceList'
      + '?page=' + page
      + '&perPage=' + state.support.perPage
      + '&returnType=JSON'
      + '&serviceKey=' + encodeServiceKey(settings.dataKey);

    return getJSON(url, 22000).then(function (data) {
      if (!data) { throw new Error('빈 응답'); }
      if (data.code && Number(data.code) < 0) {
        var msg = String(data.msg || '');
        if (Number(data.code) === -4) { throw new Error('등록되지 않은 인증키입니다. 키를 다시 확인해 주세요.'); }
        if (Number(data.code) === -401) { throw new Error('인증키가 필요합니다. 설정에서 키를 입력해 주세요.'); }
        throw new Error(msg || 'API 오류');
      }
      var rows = data.data;
      if (!rows || Object.prototype.toString.call(rows) !== '[object Array]') {
        throw new Error('응답에 data 배열이 없습니다');
      }
      var mapped = [];
      var i;
      for (i = 0; i < rows.length; i++) {
        var item = mapSupportRow(rows[i]);
        if (item.name) { mapped.push(item); }
      }
      if (more) {
        state.support.items = state.support.items.concat(mapped);
        state.support.page = page;
      } else {
        state.support.items = mapped;
        state.support.page = 1;
      }
      state.support.total = Number(data.totalCount || mapped.length);
      state.support.loading = false;
      cacheSet(K.support, { items: state.support.items.slice(0, 200), total: state.support.total, page: state.support.page });
      renderSupport();
      updateAlerts();
      updateContextBox();
    }).catch(function (err) {
      console.warn('[지원사업] 실패:', err && err.message);
      state.support.loading = false;
      var msg = err && err.message ? err.message : '지원사업을 불러오지 못했어요.';
      if (err && err.status === 401) {
        if (err.json && Number(err.json.code) === -4) {
          msg = '등록되지 않은 인증키입니다. 설정에서 키를 다시 확인해 주세요.';
        } else {
          msg = '인증키가 유효하지 않습니다(401). 설정 → API 키에서 확인해 주세요.';
        }
      }
      state.support.error = msg;
      var stale = cacheGetStale(K.support);
      if (!more && stale && stale.items && stale.items.length) {
        state.support.items = stale.items;
        state.support.total = stale.total || stale.items.length;
        state.support.error = '새 자료를 못 받아 저장된 목록을 보여 줍니다.';
        renderSupport();
      } else {
        renderSupport();
      }
    });
  }

  function supportFields() {
    var counts = {};
    var order = [];
    var i;
    for (i = 0; i < state.support.items.length; i++) {
      var f = state.support.items[i].field;
      if (!f) { continue; }
      if (!counts[f]) { counts[f] = 0; order.push(f); }
      counts[f] += 1;
    }
    order.sort(function (a, b) { return counts[b] - counts[a]; });
    var out = [{ name: '전체', count: state.support.items.length }];
    for (i = 0; i < order.length && out.length < 9; i++) {
      out.push({ name: order[i], count: counts[order[i]] });
    }
    return out;
  }

  function keywordMatches(item) {
    var hay = (item.name + ' ' + item.purpose + ' ' + item.target + ' ' + item.content).toLowerCase();
    var kws = settings.keywords || [];
    var i;
    for (i = 0; i < kws.length; i++) {
      if (hay.indexOf(String(kws[i]).toLowerCase()) !== -1) { return true; }
    }
    return false;
  }

  function filteredSupport() {
    var items = state.support.items;
    var field = state.support.field;
    var query = String(state.support.search || '').trim().toLowerCase();
    var tokens = query ? query.split(/\s+/) : [];
    var out = [];
    var i, j;
    for (i = 0; i < items.length; i++) {
      var item = items[i];
      if (field && field !== '전체' && item.field !== field) { continue; }
      if (state.support.keywordMode && !state.support.sample && !keywordMatches(item)) { continue; }
      var hay = (item.name + ' ' + item.purpose + ' ' + item.target + ' ' + item.org).toLowerCase();
      var ok = true;
      for (j = 0; j < tokens.length; j++) {
        if (hay.indexOf(tokens[j]) === -1) { ok = false; break; }
      }
      if (!ok) { continue; }
      out.push(item);
    }
    if (state.support.keywordMode && !state.support.sample) {
      out.sort(function (a, b) {
        var am = keywordMatches(a) ? 1 : 0;
        var bm = keywordMatches(b) ? 1 : 0;
        return bm - am;
      });
    }
    return out;
  }

  function renderSupportChips() {
    var fieldBox = byId('supportFieldChips');
    if (fieldBox) {
      clearNode(fieldBox);
      var fields = supportFields();
      var i;
      for (i = 0; i < fields.length; i++) {
        var btn = make('button', 'chip subtle' + (state.support.field === fields[i].name ? ' is-active' : ''), fields[i].name + ' ' + fields[i].count);
        btn.type = 'button';
        btn.setAttribute('data-support-field', fields[i].name);
        fieldBox.appendChild(btn);
      }
    }

    var kwBox = byId('supportKeywordChips');
    if (kwBox) {
      clearNode(kwBox);
      if (!settings.keywords.length) {
        kwBox.appendChild(make('span', 'help', '설정에서 관심 키워드를 추가해 보세요.'));
      } else {
        var allBtn = make('button', 'chip subtle' + (state.support.keywordMode ? '' : ' is-active'), '전체 보기');
        allBtn.type = 'button';
        allBtn.setAttribute('data-kw-mode', 'all');
        kwBox.appendChild(allBtn);
        var j;
        for (j = 0; j < settings.keywords.length; j++) {
          var chip = make('button', 'chip subtle' + (state.support.keywordMode ? ' is-active' : ''), '#' + settings.keywords[j]);
          chip.type = 'button';
          chip.setAttribute('data-kw-mode', 'keyword');
          kwBox.appendChild(chip);
        }
      }
      setText('supportKeywordHint', state.support.keywordMode ? '켜짐' : '꺼짐');
    }
  }

  function renderSupportStatus() {
    var box = byId('supportStatus');
    if (!box) { return; }
    if (state.support.loading) { box.textContent = '불러오는 중…'; show(box, true); return; }
    if (state.support.error) { box.textContent = state.support.error; show(box, true); return; }
    var list = filteredSupport();
    box.textContent = state.support.sample ? '예시 카드입니다 (인증키 등록 전)' : '';
    show(box, !!state.support.sample);
    setText('supportCount', state.support.sample ? '예시 3건' : ('불러온 ' + state.support.items.length + '건 · 전체 ' + state.support.total + '건 중 ' + list.length + '건 표시'));
    var more = byId('supportMore');
    if (more) { show(more, !state.support.sample && state.support.items.length < state.support.total); }
  }

  function renderSupport() {
    renderSupportChips();
    renderSupportStatus();

    var guide = byId('supportGuide');
    show(guide, !settings.dataKey);

    var list = byId('supportList');
    if (!list) { return; }
    clearNode(list);
    var items = filteredSupport();
    if (!items.length) {
      list.appendChild(make('li', 'status', settings.dataKey ? '조건에 맞는 지원사업이 없습니다. 관심 키워드를 끄거나 검색어를 바꿔 보세요.' : ''));
      renderHomeSupport();
      return;
    }
    var i;
    for (i = 0; i < items.length && i < 100; i++) {
      list.appendChild(supportCard(items[i]));
    }
    renderHomeSupport();
    updateContextBox();
  }

  function supportCard(item) {
    var li = make('li', 'support-item');
    var top = make('div', 'support-top');
    if (item.field) { top.appendChild(make('span', 'tag', item.field)); }
    if (item.type) { top.appendChild(make('span', 'tag', item.type)); }
    if (item.sample) { top.appendChild(make('span', 'tag sample', '예시')); }
    li.appendChild(top);
    li.appendChild(make('h3', 'support-name', item.name));
    if (item.purpose) { li.appendChild(make('p', 'support-summary', item.purpose)); }
    else if (item.content) { li.appendChild(make('p', 'support-summary', item.content)); }

    var meta = make('div', 'support-meta');
    if (item.org) {
      var org = make('span', '');
      org.appendChild(make('strong', '', item.org));
      if (item.dept) { org.appendChild(document.createTextNode(' ' + item.dept)); }
      meta.appendChild(org);
    }
    if (item.deadline) {
      var dl = make('span', '');
      dl.appendChild(document.createTextNode('신청 '));
      dl.appendChild(make('strong', '', item.deadline));
      meta.appendChild(dl);
    }
    if (item.tel && item.tel !== '-') {
      var tel = make('span', '');
      tel.appendChild(document.createTextNode('문의 '));
      tel.appendChild(make('strong', '', item.tel));
      meta.appendChild(tel);
    }
    if (meta.childNodes.length) { li.appendChild(meta); }

    if (item.url && item.url !== '-') {
      var detail = safeUrl(item.url);
      if (detail) {
        var link = make('a', 'support-link', '자세히 보기 →');
        link.href = detail;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        li.appendChild(link);
      }
    } else if (!item.sample) {
      var gov = make('a', 'support-link', '정부24에서 확인 →');
      gov.href = 'https://www.gov.kr/portal/rcvfvrSvc/main';
      gov.target = '_blank';
      gov.rel = 'noopener noreferrer';
      li.appendChild(gov);
    }
    return li;
  }

  function renderHomeSupport() {
    var box = byId('homeSupport');
    if (!box) { return; }
    clearNode(box);
    var items = filteredSupport().slice(0, 3);
    if (!items.length) {
      if (!settings.dataKey) {
        var guideLi = make('li', '');
        guideLi.appendChild(make('span', 'muted', '인증키를 등록하면 나에게 맞는 지원사업을 찾아 드려요.'));
        box.appendChild(guideLi);
        return;
      }
      box.appendChild(make('li', 'status', state.support.loading ? '지원사업을 찾는 중…' : '지금 조건에 맞는 사업이 없습니다.'));
      return;
    }
    var i;
    for (i = 0; i < items.length; i++) {
      var li = make('li', '');
      var a = make('a', '');
      var href = safeUrl(items[i].url) || 'https://www.gov.kr/portal/rcvfvrSvc/main';
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.appendChild(make('span', 'name', items[i].name));
      a.appendChild(make('span', 'meta', (items[i].field ? items[i].field + ' · ' : '') + (items[i].org || '정부24') + (items[i].deadline ? ' · ' + items[i].deadline : '')));
      li.appendChild(a);
      box.appendChild(li);
    }
  }

  /* =========================================================
   * 비서(OpenAI)
   * ======================================================= */
  function buildContext() {
    var lines = [];
    var p = kstParts();
    lines.push('날짜: ' + p.y + '-' + pad2(p.m) + '-' + pad2(p.d) + ' (' + WEEKDAYS[p.dow] + '요일) ' + hhmm() + ' KST');

    var w = state.weather;
    if (w) {
      var nowLine = '날씨(' + settings.location.name + '): ' + (w.now.desc || '') + ' ' + round1(w.now.temp) + '℃';
      if (w.now.feels !== null && w.now.feels !== undefined) { nowLine += ', 체감 ' + round1(w.now.feels) + '℃'; }
      if (w.today && w.today.max !== null && w.today.min !== null) { nowLine += ', 최고 ' + round1(w.today.max) + '℃/최저 ' + round1(w.today.min) + '℃'; }
      if (w.diurnal !== null && w.diurnal !== undefined) { nowLine += ', 일교차 ' + round1(w.diurnal) + '℃'; }
      if (w.today && w.today.pop !== null && w.today.pop !== undefined) { nowLine += ', 강수확률 ' + Math.round(w.today.pop) + '%'; }
      lines.push(nowLine + ' (출처 ' + w.source + ')');

      if (w.hours && w.hours.length) {
        var hs = [];
        var i;
        for (i = 0; i < w.hours.length && i < 6; i++) {
          hs.push(String(w.hours[i].time).slice(11, 13) + '시 ' + round1(w.hours[i].temp) + '℃' + (w.hours[i].pop !== null && w.hours[i].pop !== undefined ? '/' + Math.round(w.hours[i].pop) + '%' : ''));
        }
        lines.push('시간별(앞 6시간): ' + hs.join(', '));
      }
      if (w.days && w.days.length) {
        var ds = [];
        var j;
        for (j = 0; j < w.days.length && j < 5; j++) {
          ds.push(w.days[j].date + ' ' + (w.days[j].desc || '') + ' ' + round1(w.days[j].min) + '~' + round1(w.days[j].max) + '℃');
        }
        lines.push('주간: ' + ds.join(' / '));
      }
    }

    var a = state.air;
    if (a) {
      lines.push('대기질(' + (a.station || settings.location.name) + '): PM2.5 ' + (a.pm25 === null || a.pm25 === undefined ? '정보없음' : Math.round(a.pm25) + '㎍/㎥(' + a.pm25Grade.text + ')')
        + ', PM10 ' + (a.pm10 === null || a.pm10 === undefined ? '정보없음' : Math.round(a.pm10) + '㎍/㎥(' + a.pm10Grade.text + ')')
        + ' (출처 ' + a.source + ')');
    }

    var news = (state.news.items['주요'] || []).slice(0, 6);
    if (news.length) {
      var ns = [];
      var m;
      for (m = 0; m < news.length; m++) { ns.push('- ' + news[m].title + ' (' + news[m].source + ')'); }
      lines.push('주요 뉴스:\n' + ns.join('\n'));
    }

    var sup = filteredSupport().slice(0, 5);
    if (sup.length && !state.support.sample) {
      var ss = [];
      var n;
      for (n = 0; n < sup.length; n++) {
        ss.push('- ' + sup[n].name + ' | ' + (sup[n].field || '') + ' | ' + (sup[n].deadline || '기한 미상') + ' | ' + (sup[n].org || ''));
      }
      lines.push('지원사업 매칭(' + settings.keywords.join(', ') + '):\n' + ss.join('\n'));
    }

    if (state.alerts.length) {
      var al = [];
      var q;
      for (q = 0; q < state.alerts.length; q++) { al.push(state.alerts[q].title); }
      lines.push('오늘 알림: ' + al.join(' / '));
    }

    if (lines.length <= 1) {
      lines.push('(아직 실시간 정보를 불러오지 못했습니다. 일반적인 조언만 하고, 수치는 확인되지 않았다고 말하세요.)');
    }
    return lines.join('\n');
  }

  function updateContextBox() {
    var box = byId('aiContextBox');
    if (!box) { return; }
    if (state.weather || state.air || (state.news.items['주요'] || []).length) {
      box.textContent = buildContext();
    } else {
      box.textContent = '아직 불러온 정보가 없습니다.';
    }
  }

  function renderQuickChips() {
    var box = byId('quickChips');
    if (!box) { return; }
    clearNode(box);
    var i;
    for (i = 0; i < QUICK_QUESTIONS.length; i++) {
      var btn = make('button', 'chip', QUICK_QUESTIONS[i]);
      btn.type = 'button';
      btn.setAttribute('data-quick', QUICK_QUESTIONS[i]);
      box.appendChild(btn);
    }
  }

  function renderChat() {
    var log = byId('chatLog');
    if (!log) { return; }
    clearNode(log);
    var msgs = state.chat.messages;
    if (!msgs.length) {
      log.appendChild(make('p', 'status', '왼쪽 빠른 질문을 누르거나 아래에 입력해 보세요.'));
    }
    var i;
    for (i = 0; i < msgs.length; i++) {
      var m = msgs[i];
      if (m.role === 'error') {
        log.appendChild(make('div', 'bubble error', m.content));
      } else {
        log.appendChild(make('div', 'bubble ' + (m.role === 'user' ? 'user' : 'bot'), m.content));
      }
    }
    if (state.chat.busy) {
      log.appendChild(make('div', 'bubble bot pending', '답변을 작성하는 중…'));
    }
    log.scrollTop = log.scrollHeight;
    updateContextBox();
    updateSendState();
    var guide = byId('aiGuide');
    show(guide, !settings.aiKey);
  }

  function sendChat(text) {
    var msg = String(text || '').trim();
    if (!msg) { return; }
    if (state.chat.busy) { return; }
    if (!settings.aiKey) {
      switchView('settings');
      toast('OpenAI API 키를 먼저 등록해 주세요');
      return;
    }
    if (msg.length > 2000) { msg = msg.slice(0, 2000); }

    state.chat.messages.push({ role: 'user', content: msg });
    state.chat.busy = true;
    var input = byId('chatInput');
    if (input) {
      input.value = '';
      input.style.height = 'auto';
    }
    renderChat();

    var history = state.chat.messages.slice(-12);
    var payload = {
      model: settings.aiModel || 'gpt-4o-mini',
      messages: [{ role: 'system', content: SYSTEM_PROMPT + '\n\n[현재 상황]\n' + buildContext() }].concat(history),
      temperature: 0.4,
      max_tokens: 700
    };

    postJSON('https://api.openai.com/v1/chat/completions', payload, {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + settings.aiKey
    }, 45000).then(function (data) {
      var content = '';
      if (data && data.choices && data.choices[0] && data.choices[0].message) {
        content = String(data.choices[0].message.content || '').trim();
      }
      if (!content) { throw new Error('빈 답변'); }
      state.chat.messages.push({ role: 'assistant', content: content });
      state.chat.busy = false;
      renderChat();
    }).catch(function (err) {
      state.chat.busy = false;
      var reason = '답변을 받지 못했어요.';
      if (err && err.status === 401) { reason = 'API 키가 올바르지 않거나 만료됐어요. 설정에서 키를 확인해 주세요.'; }
      else if (err && err.status === 429) { reason = '요청 한도(또는 결제 한도)를 넘었어요. OpenAI 계정의 사용량과 결제 정보를 확인해 주세요.'; }
      else if (err && err.status === 404) { reason = '선택한 모델을 사용할 수 없어요. 설정에서 모델을 바꿔 보세요.'; }
      else if (err && err.message) { reason = err.message; }
      state.chat.messages.push({ role: 'error', content: reason });
      renderChat();
    });
  }

  function updateSendState() {
    var btn = byId('btnSend');
    if (btn) { btn.disabled = state.chat.busy; }
  }

  /* =========================================================
   * 설정 화면
   * ======================================================= */
  function maskKey(key) {
    if (!key) { return '저장된 키 없음'; }
    var tail = key.length > 4 ? key.slice(-4) : '****';
    return '저장됨 · 끝 4자리 ' + tail;
  }

  function updateKeyStates() {
    var dk = byId('dataKeyState');
    if (dk) { dk.textContent = maskKey(settings.dataKey); }
    var ak = byId('aiKeyState');
    if (ak) { ak.textContent = maskKey(settings.aiKey); }
    var perm = byId('notifyPermState');
    if (perm) {
      if (!('Notification' in window)) {
        perm.textContent = '이 브라우저는 알림을 지원하지 않습니다.';
        perm.className = 'key-state err';
      } else if (Notification.permission === 'granted') {
        perm.textContent = '알림 권한 허용됨';
        perm.className = 'key-state ok';
      } else if (Notification.permission === 'denied') {
        perm.textContent = '알림이 차단되어 있습니다. 브라우저 설정에서 허용해 주세요.';
        perm.className = 'key-state err';
      } else {
        perm.textContent = '아직 알림 권한을 요청하지 않았습니다.';
        perm.className = 'key-state';
      }
    }
  }

  function syncSettingsUI() {
    var el;
    el = byId('setLocName'); if (el) { el.value = settings.location.name; }
    el = byId('setLat'); if (el) { el.value = settings.location.lat; }
    el = byId('setLon'); if (el) { el.value = settings.location.lon; }
    el = byId('setStation'); if (el) { el.value = settings.station; }
    el = byId('setModel'); if (el) { el.value = settings.aiModel; }
    el = byId('thPm25'); if (el) { el.value = settings.thresholds.pm25; }
    el = byId('thPm10'); if (el) { el.value = settings.thresholds.pm10; }
    el = byId('thDiurnal'); if (el) { el.value = settings.thresholds.diurnal; }
    el = byId('thPrecip'); if (el) { el.value = settings.thresholds.precip; }
    el = byId('notifyEnabled'); if (el) { el.checked = !!settings.notifyEnabled; }
    el = byId('appVersion'); if (el) { el.textContent = VERSION; }
    var dataKey = byId('setDataKey'); if (dataKey) { dataKey.value = ''; }
    var aiKey = byId('setAiKey'); if (aiKey) { aiKey.value = ''; }
    var test = byId('aiTestResult'); if (test) { test.textContent = ''; test.className = 'key-state'; }
    renderKeywordChips();
    updateKeyStates();
    updateGridPreview();
    applyTheme();
  }

  function updateGridPreview() {
    var el = byId('gridPreview');
    if (!el) { return; }
    var lat = byId('setLat') ? num(byId('setLat').value, settings.location.lat, -90, 90) : settings.location.lat;
    var lon = byId('setLon') ? num(byId('setLon').value, settings.location.lon, -180, 180) : settings.location.lon;
    var g = toGrid(lat, lon);
    el.textContent = '기상청 격자: nx ' + g.nx + ' · ny ' + g.ny + ' (설정을 저장하면 적용됩니다)';
  }

  function renderKeywordChips() {
    var box = byId('keywordChips');
    if (!box) { return; }
    clearNode(box);
    if (!settings.keywords.length) {
      box.appendChild(make('span', 'help', '등록된 키워드가 없습니다.'));
      return;
    }
    var i;
    for (i = 0; i < settings.keywords.length; i++) {
      var btn = make('button', 'chip subtle is-active', '#' + settings.keywords[i] + ' ×');
      btn.type = 'button';
      btn.setAttribute('data-remove-keyword', settings.keywords[i]);
      btn.setAttribute('aria-label', settings.keywords[i] + ' 삭제');
      box.appendChild(btn);
    }
  }

  /* =========================================================
   * 테마 / 화면 전환
   * ======================================================= */
  function resolvedDark() {
    if (settings && settings.theme === 'dark') { return true; }
    if (settings && settings.theme === 'light') { return false; }
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  function syncThemeColor() {
    var meta = byId('metaThemeColor');
    if (meta) { meta.setAttribute('content', resolvedDark() ? '#0d1117' : '#f1f4f8'); }
  }

  function applyTheme() {
    var mode = settings && settings.theme ? settings.theme : 'auto';
    document.documentElement.setAttribute('data-theme', mode);
    syncThemeColor();
    var box = byId('themeSegmented');
    if (!box) { return; }
    var btns = box.getElementsByTagName('button');
    var i;
    for (i = 0; i < btns.length; i++) {
      var val = btns[i].getAttribute('data-theme-value');
      if (val === mode) { btns[i].classList.add('is-active'); btns[i].setAttribute('aria-checked', 'true'); }
      else { btns[i].classList.remove('is-active'); btns[i].setAttribute('aria-checked', 'false'); }
    }
  }

  function updateHeaderEyebrow() {
    setText('headerEyebrow', settings.location.name + ' · ' + koreanDate());
  }

  function switchView(name) {
    if (!VIEW_TITLES[name]) { name = 'home'; }
    state.view = name;
    var sections = document.querySelectorAll('.view');
    var i;
    for (i = 0; i < sections.length; i++) {
      if (sections[i].getAttribute('data-view') === name) { sections[i].removeAttribute('hidden'); }
      else { sections[i].setAttribute('hidden', ''); }
    }
    var tabs = document.querySelectorAll('.tab');
    for (i = 0; i < tabs.length; i++) {
      if (tabs[i].getAttribute('data-tab') === name) { tabs[i].setAttribute('aria-current', 'page'); }
      else { tabs[i].removeAttribute('aria-current'); }
    }
    setText('headerTitle', VIEW_TITLES[name]);
    show(byId('btnHeaderRefresh'), name !== 'settings' && name !== 'assistant');
    try {
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', '#' + name);
      }
    } catch (e) { /* 파일 URL 등에서는 무시 */ }
    window.scrollTo(0, 0);
    if (name === 'news' && !(state.news.items[state.news.cat] || []).length) { fetchNews(state.news.cat, false); }
    if (name === 'support' && !settings.dataKey) { loadSupport(false, false); }
    if (name === 'assistant') { renderChat(); updateContextBox(); }
  }

  function updateHomeMeta() {
    var stamp = state.weather && state.weather.fetchedAt ? new Date(state.weather.fetchedAt) : null;
    setText('updatedAt', stamp ? '마지막 업데이트 ' + pad2(stamp.getHours()) + ':' + pad2(stamp.getMinutes()) : '');
  }

  /* =========================================================
   * 새로고침
   * ======================================================= */
  function refreshAll(force) {
    var btn = byId('btnHeaderRefresh');
    if (btn) { btn.classList.add('is-spinning'); }
    return Promise.all([
      loadWeather(force),
      loadAir(force),
      fetchNews(state.news.cat, force),
      loadSupport(force, false)
    ]).then(function () {
      if (btn) { btn.classList.remove('is-spinning'); }
      updateHeaderEyebrow();
    }).catch(function () {
      if (btn) { btn.classList.remove('is-spinning'); }
    });
  }

  /* =========================================================
   * 이벤트
   * ======================================================= */
  function bindEvents() {
    var i;

    var tabs = document.querySelectorAll('.tab');
    for (i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () {
        switchView(this.getAttribute('data-tab'));
      });
    }

    var refresh = byId('btnHeaderRefresh');
    if (refresh) {
      refresh.addEventListener('click', function () {
        refreshAll(true);
        toast('새로고침 중…', 1200);
      });
    }

    var goNews = byId('btnGoNews');
    if (goNews) { goNews.addEventListener('click', function () { switchView('news'); }); }
    var goSupport = byId('btnGoSupport');
    if (goSupport) { goSupport.addEventListener('click', function () { switchView('support'); }); }

    /* 뉴스 카테고리 */
    var newsChips = byId('newsTabChips');
    if (newsChips) {
      newsChips.addEventListener('click', function (event) {
        var target = event.target;
        while (target && target !== newsChips && !target.getAttribute('data-news-cat')) { target = target.parentNode; }
        if (!target || target === newsChips) { return; }
        var cat = target.getAttribute('data-news-cat');
        if (!cat) { return; }
        state.news.cat = cat;
        renderNewsView();
        if (!(state.news.items[cat] || []).length) { fetchNews(cat, true); }
      });
    }

    /* 지원사업 필터 */
    var fieldChips = byId('supportFieldChips');
    if (fieldChips) {
      fieldChips.addEventListener('click', function (event) {
        var target = event.target;
        while (target && target !== fieldChips && !target.getAttribute('data-support-field')) { target = target.parentNode; }
        if (!target || target === fieldChips) { return; }
        state.support.field = target.getAttribute('data-support-field') || '전체';
        renderSupport();
      });
    }

    var kwChips = byId('supportKeywordChips');
    if (kwChips) {
      kwChips.addEventListener('click', function (event) {
        var target = event.target;
        while (target && target !== kwChips && !target.getAttribute('data-kw-mode')) { target = target.parentNode; }
        if (!target || target === kwChips) { return; }
        state.support.keywordMode = target.getAttribute('data-kw-mode') === 'keyword';
        renderSupport();
      });
    }

    var search = byId('supportSearch');
    if (search) {
      var searchTimer = null;
      search.addEventListener('input', function () {
        var value = this.value;
        if (searchTimer) { clearTimeout(searchTimer); }
        searchTimer = setTimeout(function () {
          state.support.search = value;
          renderSupport();
        }, 200);
      });
    }

    var more = byId('supportMore');
    if (more) {
      more.addEventListener('click', function () {
        if (settings.dataKey) { loadSupport(false, true); }
      });
    }

    /* AI */
    var send = byId('btnSend');
    if (send) { send.addEventListener('click', function () { sendChat(byId('chatInput').value); }); }

    var input = byId('chatInput');
    if (input) {
      input.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          sendChat(input.value);
        }
      });
      input.addEventListener('input', function () {
        input.style.height = 'auto';
        input.style.height = Math.min(132, input.scrollHeight) + 'px';
      });
    }

    var quick = byId('quickChips');
    if (quick) {
      quick.addEventListener('click', function (event) {
        var target = event.target;
        while (target && target !== quick && !target.getAttribute('data-quick')) { target = target.parentNode; }
        if (!target || target === quick) { return; }
        sendChat(target.getAttribute('data-quick'));
      });
    }

    var reset = byId('chatReset');
    if (reset) {
      reset.addEventListener('click', function () {
        state.chat.messages = [];
        renderChat();
        toast('대화를 지웠습니다');
      });
    }

    /* 위치 저장 */
    var saveLoc = byId('btnSaveLocation');
    if (saveLoc) {
      saveLoc.addEventListener('click', function () {
        var name = String(byId('setLocName').value || '').trim() || DEFAULT_LOCATION.name;
        var lat = num(byId('setLat').value, settings.location.lat, -90, 90);
        var lon = num(byId('setLon').value, settings.location.lon, -180, 180);
        var station = String(byId('setStation').value || '').trim() || DEFAULTS.station;
        settings.location = { name: name.slice(0, 24), lat: lat, lon: lon };
        settings.station = station.slice(0, 30);
        if (!saveSettings()) { return; }
        updateHeaderEyebrow();
        updateGridPreview();
        toast('위치를 저장하고 새로 불러옵니다');
        loadWeather(true);
        loadAir(true);
      });
    }

    var latInput = byId('setLat');
    var lonInput = byId('setLon');
    if (latInput) { latInput.addEventListener('input', updateGridPreview); }
    if (lonInput) { lonInput.addEventListener('input', updateGridPreview); }

    /* API 키 */
    var saveData = byId('btnSaveDataKey');
    if (saveData) {
      saveData.addEventListener('click', function () {
        var value = String(byId('setDataKey').value || '').trim();
        if (!value) { toast('인증키를 입력해 주세요'); return; }
        if (value.length < 20) { toast('인증키가 너무 짧습니다. 다시 확인해 주세요'); return; }
        settings.dataKey = value;
        if (!saveSettings()) { return; }
        byId('setDataKey').value = '';
        updateKeyStates();
        toast('인증키를 저장했습니다. 국내 데이터로 전환합니다');
        loadWeather(true);
        loadAir(true);
        loadSupport(true, false);
      });
    }

    var clearData = byId('btnClearDataKey');
    if (clearData) {
      clearData.addEventListener('click', function () {
        settings.dataKey = '';
        saveSettings();
        updateKeyStates();
        state.support.items = [];
        state.support.total = 0;
        state.support.sample = true;
        renderSupport();
        toast('인증키를 삭제했습니다');
        loadWeather(true);
        loadAir(true);
      });
    }

    var saveAi = byId('btnSaveAiKey');
    if (saveAi) {
      saveAi.addEventListener('click', function () {
        var value = String(byId('setAiKey').value || '').trim();
        if (!value) { toast('OpenAI 키를 입력해 주세요'); return; }
        if (value.indexOf('sk-') !== 0) { toast('OpenAI 키는 보통 sk-로 시작합니다'); return; }
        settings.aiKey = value;
        if (!saveSettings()) { return; }
        byId('setAiKey').value = '';
        updateKeyStates();
        renderChat();
        toast('OpenAI 키를 저장했습니다');
      });
    }

    var clearAi = byId('btnClearAiKey');
    if (clearAi) {
      clearAi.addEventListener('click', function () {
        settings.aiKey = '';
        saveSettings();
        updateKeyStates();
        renderChat();
        toast('OpenAI 키를 삭제했습니다');
      });
    }

    var model = byId('setModel');
    if (model) {
      model.addEventListener('change', function () {
        settings.aiModel = this.value;
        saveSettings();
        toast('모델을 ' + this.value + '(으)로 바꿨습니다');
      });
    }

    var testAi = byId('btnTestAI');
    if (testAi) {
      testAi.addEventListener('click', function () {
        var result = byId('aiTestResult');
        if (!settings.aiKey) {
          if (result) { result.textContent = '먼저 OpenAI 키를 저장해 주세요.'; result.className = 'key-state err'; }
          return;
        }
        if (result) { result.textContent = '연결 확인 중…'; result.className = 'key-state'; }
        getJSONWithAuth('https://api.openai.com/v1/models', settings.aiKey, 20000).then(function (data) {
          var count = data && data.data ? data.data.length : 0;
          if (result) { result.textContent = '연결 성공 · 사용 가능한 모델 ' + count + '개'; result.className = 'key-state ok'; }
        }).catch(function (err) {
          var msg = '연결 실패';
          if (err && err.status === 401) { msg = '연결 실패 · 키가 올바르지 않습니다 (401)'; }
          else if (err && err.status === 429) { msg = '연결 실패 · 사용 한도 초과 (429)'; }
          else if (err && err.message) { msg = '연결 실패 · ' + err.message; }
          if (result) { result.textContent = msg; result.className = 'key-state err'; }
        });
      });
    }

    /* 알림 기준 */
    var saveTh = byId('btnSaveThresholds');
    if (saveTh) {
      saveTh.addEventListener('click', function () {
        settings.thresholds = {
          pm25: num(byId('thPm25').value, DEFAULTS.thresholds.pm25, 1, 300),
          pm10: num(byId('thPm10').value, DEFAULTS.thresholds.pm10, 1, 600),
          diurnal: num(byId('thDiurnal').value, DEFAULTS.thresholds.diurnal, 1, 40),
          precip: num(byId('thPrecip').value, DEFAULTS.thresholds.precip, 0, 100)
        };
        settings.notifyEnabled = !!byId('notifyEnabled').checked;
        saveSettings();
        syncSettingsUI();
        updateAlerts();
        toast('알림 기준을 저장했습니다');
      });
    }

    var perm = byId('btnNotifyPerm');
    if (perm) {
      perm.addEventListener('click', function () {
        if (!('Notification' in window)) { toast('이 브라우저는 알림을 지원하지 않습니다'); return; }
        Notification.requestPermission().then(function () {
          updateKeyStates();
          if (Notification.permission === 'granted') { toast('알림 권한을 허용했습니다'); }
          else if (Notification.permission === 'denied') { toast('알림이 차단되었습니다. 브라우저 설정에서 허용해 주세요'); }
        });
      });
    }

    var testNotify = byId('btnTestNotify');
    if (testNotify) {
      testNotify.addEventListener('click', function () {
        if (!('Notification' in window)) { toast('이 브라우저는 알림을 지원하지 않습니다'); return; }
        Notification.requestPermission().then(function () {
          updateKeyStates();
          if (Notification.permission !== 'granted') { toast('알림 권한이 필요합니다'); return; }
          if (!('serviceWorker' in navigator)) { toast('Service Worker를 사용할 수 없습니다'); return; }
          navigator.serviceWorker.ready.then(function (reg) {
            return reg.showNotification('테스트 알림', {
              body: '알림이 정상적으로 동작합니다.',
              icon: 'icon-192.png',
              badge: 'icon-192.png',
              tag: 'haru-test'
            });
          }).then(function () { toast('테스트 알림을 보냈습니다'); })
            .catch(function () { toast('알림을 표시하지 못했습니다'); });
        });
      });
    }

    /* 키워드 */
    var addKw = byId('btnAddKeyword');
    if (addKw) {
      addKw.addEventListener('click', function () {
        var inputKw = byId('keywordInput');
        var value = String(inputKw.value || '').trim();
        if (!value) { return; }
        var parts = value.split(/[,\s]+/);
        var i2;
        for (i2 = 0; i2 < parts.length; i2++) {
          var kw = parts[i2].trim();
          if (kw && settings.keywords.indexOf(kw) === -1 && settings.keywords.length < 20) {
            settings.keywords.push(kw);
          }
        }
        saveSettings();
        inputKw.value = '';
        renderKeywordChips();
        renderSupport();
        updateAlerts();
      });
    }

    var kwInput = byId('keywordInput');
    if (kwInput) {
      kwInput.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') { event.preventDefault(); byId('btnAddKeyword').click(); }
      });
    }

    var kwBox = byId('keywordChips');
    if (kwBox) {
      kwBox.addEventListener('click', function (event) {
        var target = event.target;
        while (target && target !== kwBox && !target.getAttribute('data-remove-keyword')) { target = target.parentNode; }
        if (!target || target === kwBox) { return; }
        var word = target.getAttribute('data-remove-keyword');
        var idx = settings.keywords.indexOf(word);
        if (idx !== -1) { settings.keywords.splice(idx, 1); }
        saveSettings();
        renderKeywordChips();
        renderSupport();
        updateAlerts();
      });
    }

    /* 테마 */
    var themeBox = byId('themeSegmented');
    if (themeBox) {
      themeBox.addEventListener('click', function (event) {
        var target = event.target;
        while (target && target !== themeBox && !target.getAttribute('data-theme-value')) { target = target.parentNode; }
        if (!target || target === themeBox) { return; }
        settings.theme = target.getAttribute('data-theme-value');
        saveSettings();
        applyTheme();
      });
    }

    if (window.matchMedia) {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      var onChange = function () { if (settings.theme === 'auto') { syncThemeColor(); } };
      if (mq.addEventListener) { mq.addEventListener('change', onChange); }
      else if (mq.addListener) { mq.addListener(onChange); }
    }

    /* 데이터 */
    var refreshAllBtn = byId('btnRefreshAll');
    if (refreshAllBtn) {
      refreshAllBtn.addEventListener('click', function () {
        toast('전체 새로고침 중…', 1500);
        refreshAll(true);
      });
    }

    var clearCache = byId('btnClearCache');
    if (clearCache) {
      clearCache.addEventListener('click', function () {
        var keys = [K.weather, K.air, K.support, K.notify];
        var i3;
        for (i3 = 0; i3 < keys.length; i3++) { localStorage.removeItem(keys[i3]); }
        var j;
        for (j = 0; j < NEWS_CATS.length; j++) { localStorage.removeItem(K.news + NEWS_CATS[j].id); }
        toast('캐시를 비웠습니다. 새로고침합니다');
        refreshAll(true);
      });
    }

    var resetAll = byId('btnResetAll');
    if (resetAll) {
      resetAll.addEventListener('click', function () {
        if (!window.confirm('저장된 API 키, 위치, 알림 기준, 키워드를 모두 지웁니다. 계속할까요?')) { return; }
        try {
          var remove = [];
          var i4;
          for (i4 = 0; i4 < localStorage.length; i4++) {
            var key = localStorage.key(i4);
            if (key && key.indexOf(PREFIX) === 0) { remove.push(key); }
          }
          for (i4 = 0; i4 < remove.length; i4++) { localStorage.removeItem(remove[i4]); }
        } catch (e) { /* 무시 */ }
        window.location.reload();
      });
    }

    /* 설치 배너 */
    var install = byId('btnInstall');
    if (install) {
      install.addEventListener('click', function () {
        if (!state.installEvent) { return; }
        state.installEvent.prompt();
        state.installEvent = null;
        show(byId('installBanner'), false);
      });
    }
    var installClose = byId('btnInstallClose');
    if (installClose) {
      installClose.addEventListener('click', function () { show(byId('installBanner'), false); });
    }

    window.addEventListener('beforeinstallprompt', function (event) {
      event.preventDefault();
      state.installEvent = event;
      show(byId('installBanner'), true);
    });

    /* 네트워크 */
    window.addEventListener('online', function () {
      show(byId('netBanner'), false);
      toast('다시 연결되었습니다');
      refreshAll(true);
    });
    window.addEventListener('offline', function () {
      show(byId('netBanner'), true);
    });

    /* 스크롤 그림자 */
    window.addEventListener('scroll', function () {
      var header = byId('appHeader');
      if (!header) { return; }
      if (window.scrollY > 4) { header.classList.add('is-scrolled'); }
      else { header.classList.remove('is-scrolled'); }
    }, { passive: true });
  }

  function getJSONWithAuth(url, key, ms) {
    return request(url, { headers: { 'Accept': 'application/json', 'Authorization': 'Bearer ' + key } }, ms);
  }

  function postJSON(url, body, headers, ms) {
    return request(url, { method: 'POST', headers: headers, body: JSON.stringify(body) }, ms);
  }

  /* =========================================================
   * Service Worker
   * ======================================================= */
  function registerSW() {
    if (!('serviceWorker' in navigator)) { return; }
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function (err) {
        console.warn('[SW] 등록 실패:', err && err.message);
      });
    });
  }

  /* =========================================================
   * 시작
   * ======================================================= */
  function init() {
    settings = readSettings();
    applyTheme();
    syncSettingsUI();
    renderQuickChips();
    renderNewsView();
    renderAlerts([]);
    updateHeaderEyebrow();
    bindEvents();
    registerSW();
    var initial = '';
    try { initial = String(window.location.hash || '').replace('#', ''); } catch (e) { initial = ''; }
    switchView(VIEW_TITLES[initial] ? initial : 'home');
    window.addEventListener('hashchange', function () {
      var name = '';
      try { name = String(window.location.hash || '').replace('#', ''); } catch (e) { name = ''; }
      if (VIEW_TITLES[name] && name !== state.view) { switchView(name); }
    });
    show(byId('netBanner'), !navigator.onLine);
    updateContextBox();
    refreshAll(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
