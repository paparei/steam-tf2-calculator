// ==UserScript==
// @name         Steam Ukraine · TF2 key calculator
// @namespace    lts.asia
// @version      1.2.2
// @license      MIT
// @copyright    2026 paparei
// @description  Choose a Steam store region or detect it automatically. Hover prices for TF2 key costs in USD or VND and wallet credit.
// @description:vi Chọn khu vực Steam hoặc tự động nhận diện. Di chuột lên giá để xem chi phí mua key TF2 bằng VND hoặc USD và số dư ví.
// @match        https://store.steampowered.com/app/*
// @match        https://store.steampowered.com/sub/*
// @match        https://store.steampowered.com/bundle/*
// @connect      store.steampowered.com
// @connect      steamcommunity.com
// @connect      mannco.store
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// @noframes
// @run-at       document-idle
// ==/UserScript==
// Independent implementation based on the concept of Steam UAH - TF2 Key Calculator by Lithia:
// https://microsoftedge.microsoft.com/addons/detail/steam-uah-tf2-key-calcu/fangobmmhgakpgpedogjlgmlilaphfge?hl=fr
(() => {
  'use strict';
  const mann = 'https://mannco.store/item/440-mann-co-supply-crate-key';
  const market = 'https://steamcommunity.com/market/priceoverview/?appid=440&market_hash_name=Mann%20Co.%20Supply%20Crate%20Key&currency=';
  // Steam currency IDs, not ISO numeric codes. Some countries have distinct USD pricing.
  const wallets = {
    USD:[1,/^\$|USD$/i,'US TR AR EG PK NG'], GBP:[2,/£/,'GB'], EUR:[3,/€/,'DE FR ES IT AT BE BG CY EE FI GR HR IE LT LU LV MT NL PT SI SK CZ DK HU RO SE'],
    CHF:[4,/CHF/i,'CH'], RUB:[5,/₽|руб\.?/i,'RU'], PLN:[6,/zł/i,'PL'], BRL:[7,/R\$/,'BR'], JPY:[8,/[¥￥]/,'JP'], NOK:[9,/kr/i,'NO'],
    IDR:[10,/Rp/i,'ID'], MYR:[11,/RM/i,'MY'], PHP:[12,/₱|P/i,'PH'], SGD:[13,/S\$/,'SG'], THB:[14,/฿/,'TH'], VND:[15,/₫|đ/i,'VN'],
    KRW:[16,/₩/,'KR'], UAH:[18,/₴|грн\.?/i,'UA'], MXN:[19,/Mex\$|MX\$/i,'MX'], CAD:[20,/CDN\$|CA\$/i,'CA'], AUD:[21,/A\$/,'AU'],
    NZD:[22,/NZ\$/,'NZ'], CNY:[23,/[¥￥]/,'CN'], INR:[24,/₹/,'IN'], CLP:[25,/CLP\$|^\$/,'CL'], PEN:[26,/S\/\.?/,'PE'], COP:[27,/COL\$|COP\$/,'CO'],
    ZAR:[28,/^R/,'ZA'], HKD:[29,/HK\$/,'HK'], TWD:[30,/NT\$/,'TW'], SAR:[31,/SR/i,'SA'], AED:[32,/AED/i,'AE'], ILS:[35,/₪/,'IL'],
    KZT:[37,/₸/,'KZ'], KWD:[38,/KD/i,'KW'], QAR:[39,/QR/i,'QA'], CRC:[40,/₡/,'CR'], UYU:[41,/\$U/,'UY']
  };
  const countries = {};
  for (const [iso, entry] of Object.entries(wallets)) for (const cc of entry[2].split(' ')) countries[cc] = iso;
  const path = location.pathname.match(/^\/(app|sub|bundle)\/\d+/)?.[0];
  if (!path) return;
  const selector = '.game_purchase_price, .game_purchase_discount .discount_final_price, .discount_block .discount_final_price, .bundle_final_price_with_discount';
  const usd = cents => '$' + (cents / 100).toFixed(2);
  function price(text, iso) {
    const symbol = wallets[iso]?.[1];
    if (!symbol) return 0;
    const s = text.replace(/\s/g, '');
    const n = s.replace(new RegExp(iso + '(?!\\$)'), '').replace(symbol, '').replace(/[.,](?=\d{3}(?:\D|$))/g, '');
    if ((!symbol.test(s) && !s.includes(iso)) || !/^\d+(?:[.,]\d{1,2})?$/.test(n)) return 0;
    return Math.round(Number(n.replace(',', '.')) * 100);
  }
  function country(doc) {
    return doc.querySelector('#application_config')?.dataset.config?.match(/"COUNTRY"\s*:\s*"([A-Z]{2})"/)?.[1];
  }
  function currency(doc) {
    return doc.querySelector('meta[itemprop=priceCurrency]')?.content || countries[country(doc)];
  }
  // Steam adds two separately rounded fees to the seller's amount, not 15% of gross.
  function proceeds(gross) {
    let net = Math.floor(gross * 100 / 115);
    const total = n => n + Math.max(1, Math.floor(n / 20)) + Math.max(1, Math.floor(n / 10));
    while (total(net) > gross) net--;
    while (total(net + 1) <= gross) net++;
    return net;
  }
  function request(url) {
    return new Promise((resolve, reject) => GM_xmlhttpRequest({
      method: 'GET', url, anonymous: true, timeout: 12000,
      onload: r => r.status === 200 ? resolve(r.responseText) : reject(Error(`HTTP ${r.status}`)),
      ontimeout: () => reject(Error('timeout')), onerror: () => reject(Error('network error'))
    }));
  }
  function offer(el) {
    const box = el.closest('.game_area_purchase_game, .game_area_purchase_game_wrapper, .bundle_purchase_action');
    const input = box?.querySelector('input[name=subid],input[name=bundleid]');
    const bundle = el.closest('[data-ds-bundleid]');
    if (input) return input.name + input.value;
    if (bundle) return 'bundleid' + bundle.dataset.dsBundleid;
    if (path.startsWith('/bundle/') && el.matches('.bundle_final_price_with_discount, .game_purchase_discount .discount_final_price')) return 'bundleid' + path.split('/')[2];
    return null;
  }
  function items(el) {
    const raw = el.closest('[data-ds-bundle-data]')?.dataset.dsBundleData;
    return raw ? JSON.parse(raw).m_rgItems : null;
  }
  function storePrices(html, cc) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    if (country(doc) !== cc || currency(doc) !== countries[cc]) return null;
    const result = {};
    for (const el of doc.querySelectorAll(selector)) {
      const id = offer(el), cents = price(el.textContent, countries[cc]);
      if (id && cents) result[id] = { cents, parts: items(el)?.map(i => [i.m_nPackageID, i.m_nFinalPriceWithBundleDiscount]) ?? null };
    }
    return Object.keys(result).length ? result : null;
  }
  const sources = {
    usd: [mann, html => Number(html.match(/"price"\s*:\s*"?(\d+(?:\.\d+)?)"?\s*,\s*"priceCurrency"\s*:\s*"USD"/)?.[1])],
  };
  const manual = GM_getValue('manual', {});
  const pageCC = country(document), pageISO = currency(document);
  const selected = () => manual.region || pageCC;
  const remote = () => manual.region && manual.region !== pageCC;
  const wallet = (cc = manual.region) => cc && cc !== pageCC ? countries[cc] : pageISO;
  const saleKey = iso => iso === 'UAH' ? 'uah' : 'sell_' + iso;
  const storeKey = cc => 'store_' + cc;
  const amount = (cents, iso = wallet()) => (cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: iso === 'UAH' ? 2 : 0 }) + ' ' + (iso === 'UAH' ? '₴' : iso);
  for (const [iso, [id]] of Object.entries(wallets)) {
    sources[saleKey(iso)] = [market + id, text => price(JSON.parse(text)?.lowest_price || '', iso) / 100];
  }
  function loadStore(cc) {
    const key = storeKey(cc);
    sources[key] ??= [`https://store.steampowered.com${path}/?cc=${cc.toLowerCase()}&l=english`, html => storePrices(html, cc)];
    load(key);
  }
  const vnd = n => Math.round(n).toLocaleString('vi-VN') + ' ₫';
  const local = () => manual.currency === 'vnd';
  const t = (en, vi) => manual.language === 'vi' ? vi : en;
  const values = {}, errors = {}, expiry = {};
  async function load(key) {
    if (manual[key] || expiry[key] > Date.now()) return;
    const store = key.startsWith('store_');
    const name = store ? key + path : key;
    const cache = GM_getValue(name, null);
    if (cache?.until > Date.now()) {
      values[key] = cache.value;
      expiry[key] = cache.until;
      return;
    }
    expiry[key] = Infinity;
    delete values[key];
    delete errors[key];
    try {
      const [url, parse] = sources[key];
      const value = parse(await request(url));
      if (!value || (!store && !(value >= (key === 'usd' ? 0.01 : 0.03) && value <= 1000000))) throw Error('no quote');
      expiry[key] = Date.now() + 1800000;
      GM_setValue(name, { value, until: expiry[key] });
      values[key] = value;
    } catch (e) {
      errors[key] = e.message;
      expiry[key] = Date.now() + 60000;
    }
    render();
  }
  const host = document.createElement('div');
  document.body.append(host);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    :host{font:14px/1.55 Arial,sans-serif;color:#e4f3ff;text-align:left}
    button,form,output{background:#152638;color:inherit;border:1px solid #4983a5;border-radius:7px;padding:10px;font:inherit}
    #toggle,form,output{position:fixed;right:16px;bottom:16px;z-index:2147483646;box-shadow:0 4px 22px #0007}
    button{cursor:pointer;padding:5px 12px}button:hover,button:focus{background:#255573}
    form{bottom:62px;width:min(270px,85vw);max-height:calc(100vh - 96px);overflow:auto}
    input,select{display:block;box-sizing:border-box;width:100%;margin:4px 0 10px;padding:5px;font:inherit}
    [hidden]{display:none!important}
    output{white-space:pre-line;pointer-events:none;right:auto;bottom:auto;max-width:calc(100vw - 40px)}
    strong{display:block;margin-bottom:6px}strong,a{color:#79d3ff}small{display:block;color:#b5c9d9;margin:5px 0}
  </style>
  <button id="toggle" aria-expanded="false"></button>
  <form hidden><strong></strong>
  <label>Language · Ngôn ngữ<select name="language"><option value="en">English</option><option value="vi">Tiếng Việt</option></select></label>
  <label><b></b><select name="region"></select></label>
  <label><span></span><select name="currency"><option value="usd">USD</option><option value="vnd">VND</option></select></label>
  <label><span></span><input name="usd" type="number" step="0.01" min="0.01" max="1000000"></label>
  <label><span></span><input name="vnd" type="number" required step="1" min="1" max="1000000000"></label>
  <label><span></span><input name="sell" type="number" step="0.01" min="0.03" max="1000000"></label>
  <small></small><button type="submit"></button> <a target="_blank" rel="noopener noreferrer" href="${mann}">Mannco</a> · <a target="_blank" rel="noopener noreferrer" href="https://steamcommunity.com/market/listings/440/Mann%20Co.%20Supply%20Crate%20Key"></a></form>
  <output hidden role="tooltip"></output>`;
  const form = root.querySelector('form'), toggle = root.querySelector('#toggle'), tip = root.querySelector('output');
  let active;
  const fields = form.elements;
  function badge() { toggle.textContent = 'TF2 · ' + (wallet() === 'UAH' ? '₴' : wallet() || '?'); }
  badge();
  function regions(lang, current) {
    const names = new Intl.DisplayNames(lang, {type:'region'});
    const auto = lang === 'vi' ? 'Tự động' : 'Auto';
    fields.region.replaceChildren(new Option(`${auto} · ${pageISO || '?'}`, ''));
    const options = Object.keys(countries).map(cc => new Option(`${names.of(cc)} · ${countries[cc]}`, cc));
    fields.region.append(...options.sort((a,b) => a.text.localeCompare(b.text, lang)));
    fields.region.value = current;
  }
  function selectWallet() {
    const iso = wallet(fields.region.value);
    fields.sell.disabled = !wallets[iso];
    fields.sell.value = manual[saleKey(iso)] || '';
    if (wallets[iso]) load(saleKey(iso));
  }
  function settings() {
    const vi = fields.language.value === 'vi';
    const isVnd = fields.currency.value === 'vnd';
    form.lang = vi ? 'vi' : 'en';
    form.querySelector('strong').textContent = vi ? 'Giá key TF2' : 'TF2 key prices';
    const iso = wallet(fields.region.value);
    form.querySelector('b').textContent = vi ? 'Khu vực Steam' : 'Steam region';
    const labels = vi ? ['Tiền tệ khi mua', 'Mua · USD/key', 'Mua · VND/key', `Bán · ${iso || '?'} người mua trả`] : ['Buy currency', 'Buy · USD per key', 'Buy · VND per key', `Sell · ${iso || '?'} paid by buyer`];
    form.querySelectorAll('span').forEach((el, i) => el.textContent = labels[i]);
    fields.usd.disabled = fields.usd.parentElement.hidden = isVnd;
    fields.vnd.disabled = fields.vnd.parentElement.hidden = !isVnd;
    form.querySelector('button').textContent = vi ? 'Lưu' : 'Save';
    form.querySelector('a:last-child').textContent = vi ? 'Chợ Steam' : 'Market';
    for (const key of ['usd', saleKey(iso)]) {
      const field = key === 'usd' ? fields.usd : fields.sell;
      const cents = Math.round(values[key] * 100);
      field.placeholder = cents ? (key === 'usd' ? usd(cents) : amount(cents, iso)) : errors[key] ? error(key, vi) : (vi ? 'Tự động' : 'Auto');
    }
    form.querySelector('small').textContent = vi ? 'Để trống giá bán để lấy giá tự động. Chọn khu vực chỉ để xem giá, không đổi quốc gia tài khoản.' : 'Leave sell price blank for automatic quotes. Region previews do not change your Steam account.';
  }
  function error(key, vi) {
    const msg = errors[key] || 'loading…';
    return vi ? ({'loading…':'đang tải…', 'timeout':'hết thời gian chờ', 'network error':'lỗi mạng', 'no quote':'không có giá'}[msg] || msg) : msg;
  }
  form.onchange = e => {
    if (e.target === fields.language) regions(fields.language.value, fields.region.value);
    if (e.target === fields.region) selectWallet();
    settings();
  };
  const quote = key => manual[key] || values[key];
  function status(key, format) {
    return quote(key) ? format(Math.round(quote(key) * 100)) + (manual[key] ? t(' manual', ' nhập tay') : t(' auto', ' tự động')) : error(key, manual.language === 'vi');
  }
  function comparison(el, cost, outlay) {
    function compare(cents, label = t('US', 'Giá Mỹ')) {
      const text = `${label}: ${usd(cents)}`;
      if (!outlay || local()) return text;
      const diff = cents - outlay;
      return `${text} · ${t(`${usd(Math.abs(diff))} ${diff >= 0 ? 'saved' : 'more'} upfront`, `${diff >= 0 ? 'Tiết kiệm' : 'Trả thêm'} ${usd(Math.abs(diff))}`)}`;
    }
    const id = offer(el), key = storeKey('US'), match = values[key]?.[id];
    if (!match) return t('US: ', 'Giá Mỹ: ') + (values[key] || !id ? t('no matching offer', 'không có bản tương ứng') : error(key, manual.language === 'vi'));
    if (!id.startsWith('bundle') || remote()) return compare(match.cents);
    const parts = items(el);
    const full = t('US full bundle: ', 'Giá Mỹ cả bộ: ') + usd(match.cents);
    if (!parts?.length || !match.parts) return full;
    const remaining = parts.filter(i => !unsafeWindow.GDynamicStore?.BIsPackageOwned?.(i.m_nPackageID));
    const sum = list => list.reduce((n, i) => n + i.m_nFinalPriceWithBundleDiscount, 0);
    if (sum(parts) === cost) return compare(match.cents);
    const prices = new Map(match.parts);
    const equivalent = remaining.reduce((n, i) => n + prices.get(i.m_nPackageID), 0);
    return sum(remaining) === cost && equivalent > 0 ? compare(equivalent, t('US remaining', 'Giá Mỹ phần còn lại')) : full;
  }
  function render() {
    if (!form.hidden) settings();
    if (!active) return;
    const key = storeKey(selected()), sell = saleKey(wallet());
    const cost = remote() ? values[key]?.[offer(active)]?.cents : price(active.textContent, wallet());
    const money = local() ? vnd : usd;
    const buy = local() ? manual.vnd : Math.round(quote('usd') * 100), gross = Math.round(quote(sell) * 100);
    const lines = [];
    if (!cost) {
      lines.push(`${selected() || '?'} · ` + (!wallets[wallet()] ? t('Choose a Steam region', 'Chọn khu vực Steam') : !offer(active) || values[key] ? t('No matching offer', 'Không có bản tương ứng') : error(key, manual.language === 'vi')));
    } else {
      const label = remote() ? selected() + t(' public price · ', ' giá công khai · ') : '';
      lines.push(label + amount(cost), t('Buy: ', 'Mua: ') + (local() ? vnd(buy) : status('usd', usd)), t('Sell: ', 'Bán: ') + status(sell, amount));
    }
    if (cost && buy && gross >= 3) {
      const net = proceeds(gross), count = Math.ceil(cost / net), outlay = count * buy;
      lines.push(t('After fees: ', 'Sau phí: ') + amount(net) + ' / key',
        t(`${count} key${count === 1 ? '' : 's'} · ${money(outlay)} upfront`, `${count} key · Trả trước ${money(outlay)}`),
        t('Wallet left: ', 'Ví còn lại: ') + amount(count * net - cost),
        t('Effective cost: ', 'Chi phí thực: ') + money(cost * buy / net));
      lines.push(comparison(active, cost, outlay));
    } else if (cost) lines.push(comparison(active, cost), t('Set missing quotes via ', 'Nhập giá còn thiếu tại ') + toggle.textContent);
    tip.textContent = lines.join('\n');
    tip.hidden = false;
    const rect = active.getBoundingClientRect();
    tip.style.left = Math.max(6, Math.min(rect.left, innerWidth - tip.offsetWidth - 8)) + 'px';
    tip.style.top = Math.max(6, rect.top > tip.offsetHeight + 8 ? rect.top - tip.offsetHeight - 6 : rect.bottom + 6) + 'px';
  }
  function show() {
    if (!local()) load('usd');
    if (wallets[wallet()]) load(saleKey(wallet()));
    if (active && offer(active)) {
      loadStore('US');
      if (remote()) loadStore(selected());
    }
    render();
  }
  function hide() { active = null; tip.hidden = true; }
  toggle.onclick = () => {
    form.hidden = !form.hidden;
    toggle.setAttribute('aria-expanded', String(!form.hidden));
    if (!form.hidden) {
      fields.language.value = manual.language || 'en';
      fields.currency.value = manual.currency || 'usd';
      fields.vnd.value = manual.vnd || 44500;
      fields.usd.value = manual.usd || '';
      regions(fields.language.value, manual.region || '');
      selectWallet();
      show();
    }
  };
  form.onsubmit = e => {
    e.preventDefault();
    manual.currency = fields.currency.value;
    manual.language = fields.language.value;
    manual.region = fields.region.value;
    manual[manual.currency] = Number(fields[manual.currency].value);
    if (!fields.sell.disabled) manual[saleKey(wallet())] = Number(fields.sell.value);
    badge();
    GM_setValue('manual', manual);
    toggle.click();
    show();
  };
  document.addEventListener('pointerover', e => {
    const el = e.target.closest(selector) || e.target.closest('.discount_block')?.querySelector('.discount_final_price');
    if (el && (price(el.textContent, pageISO) || (!wallets[pageISO] && /\d/.test(el.textContent)))) { active = el; show(); }
    else hide();
  });
  document.addEventListener('pointerout', e => { if (active && !active.contains(e.relatedTarget)) hide(); });
  window.addEventListener('scroll', hide, { passive: true });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { hide(); if (!form.hidden) toggle.click(); }
  });
})();
