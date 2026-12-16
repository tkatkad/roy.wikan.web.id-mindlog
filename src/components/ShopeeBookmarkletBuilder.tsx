import {
  BookmarkPlus,
  CheckCircle2,
  ClipboardCopy,
  Code2,
  GripVertical,
  Info,
  ShieldAlert,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_SHOPEE_CTA_EN, DEFAULT_SHOPEE_CTA_ID } from '../lib/shopeeAffiliate';

interface ShopeeBookmarkletBuilderProps {
  en?: boolean;
  stripTrackingQueryParams?: boolean;
  defaultCtaLabel?: string;
}

export function buildShopeeCollectorScript(options: {
  tags: string;
  cta: string;
  badge: string;
  autoKw?: boolean;
  strip: boolean;
  en: boolean;
}): string {
  const cfgJson = JSON.stringify({
    tags: String(options.tags || '').replace(/\|/g, ',').trim(),
    cta: String(options.cta || '').replace(/\|/g, ' ').trim(),
    badge: String(options.badge || '').replace(/\|/g, ' ').trim(),
    autoKw: options.autoKw !== false,
    strip: options.strip !== false,
    en: Boolean(options.en),
  });

  // Ditulis tanpa komentar satu-baris (//) dan tanpa innerHTML agar aman di semua browser & Trusted Types.
  return [
    '(function(){',
    'var CFG=' + cfgJson + ';',
    'var QK="mindlog_shopee_pipe_queue_v1";',
    'var TK={sp_atk:1,xptdk:1,uls_trackid:1,smtt:1,utm_source:1,utm_medium:1,utm_campaign:1,utm_content:1,utm_term:1,fbclid:1,gclid:1,af_siteid:1,pid:1,c:1,af_click_lookback:1,af_reengagement_window:1,is_seller:1,mmp_pid:1,__classic__:1};',
    'var SW={di:1,ke:1,dari:1,yang:1,dan:1,atau:1,untuk:1,dengan:1,pada:1,ini:1,itu:1,adalah:1,dalam:1,akan:1,juga:1,bisa:1,dapat:1,lebih:1,cek:1,lihat:1,promo:1,produk:1,shopee:1,harga:1,beli:1,jual:1,terbaik:1,murah:1,termurah:1,diskon:1,resmi:1,original:1,ori:1,asli:1,baru:1,berkualitas:1,super:1,premium:1,viral:1,bagus:1,awet:1,tahan:1,lama:1,cocok:1,wajib:1,punya:1,rekomendasi:1,anti:1,toko:1,official:1,store:1,shop:1,gratis:1,ongkir:1,cod:1,flash:1,sale:1,big:1,ready:1,stock:1,stok:1,terlaris:1,garansi:1,free:1,shipping:1,best:1,seller:1,sangat:1,paling:1,semua:1,setiap:1,cara:1,buat:1,agar:1,supaya:1,saat:1,ketika:1,jika:1,bila:1,karena:1,sebagai:1,oleh:1,serta:1,maupun:1,tanpa:1,sampai:1,hingga:1,antara:1,warna:1,hitam:1,putih:1,merah:1,biru:1,hijau:1,kuning:1,abu:1,silver:1,gold:1,pink:1,ungu:1,coklat:1,ukuran:1,size:1,mini:1,kecil:1,besar:1,panjang:1,pendek:1,tipe:1,seri:1,versi:1,paket:1,lengkap:1,komplit:1,tahun:1,bulan:1,hari:1,jam:1,pcs:1,unit:1,set:1,box:1,the:1,and:1,for:1,from:1,with:1,that:1,this:1,are:1,was:1,were:1,have:1,has:1,can:1,will:1,you:1,your:1,our:1,new:1,top:1,hot:1,check:1,price:1,view:1,deal:1,on:1,in:1,to:1,of:1,by:1,all:1};',
    'function cl(s){return String(s||"").replace(/\\|/g," ").replace(/\\s+/g," ").trim();}',
    'function kwFromTitle(title){',
    'var out=[];var seen={};',
    'if(CFG.tags){CFG.tags.split(",").forEach(function(p){var k=cl(p).toLowerCase();if(k&&!seen[k]){seen[k]=1;out.push(k);}});}',
    'if(!CFG.autoKw)return out.join(", ");',
    'var words=String(title||"").toLowerCase().replace(/[^a-z0-9\\s-]/g," ").replace(/[-_]+/g," ").split(/\\s+/);',
    'var kwCount=0;',
    'for(var i=0;i<words.length;i++){',
    'var w=words[i];if(!w||SW[w]||/^\\d+$/.test(w)||!/[a-z]/.test(w))continue;',
    'if(w.length<3&&!/^(ai|pc|tv|hp|ac|id)$/.test(w))continue;',
    'if(!seen[w]){seen[w]=1;out.push(w);kwCount++;if(kwCount>=8)break;}',
    '}',
    'return out.join(", ");',
    '}',
    'function cu(raw){',
    'try{',
    'var u=new URL(raw,location.href);',
    'if(u.protocol!=="http:"&&u.protocol!=="https:")return "";',
    'if(CFG.strip&&/shopee\\./i.test(u.hostname)&&!/^s\\.shopee\\./i.test(u.hostname)){',
    'var ks=[];',
    'u.searchParams.forEach(function(_,k){var l=k.toLowerCase();if(TK[l]||l.indexOf("utm_")===0||l.indexOf("af_")===0)ks.push(k);});',
    'ks.forEach(function(k){u.searchParams.delete(k);});',
    '}',
    'u.hash="";',
    'return u.toString();',
    '}catch(e){return "";}',
    '}',
    'function isShopeeHost(h){return /(^|\\.)shopee\\.[a-z.]{2,}$/i.test(h)||/^(www\\.)?shope\\.ee$/i.test(h);}',
    'function isProdHref(u){',
    'try{',
    'var p=new URL(u);',
    'if(!isShopeeHost(p.hostname))return false;',
    'return /-i\\.\\d+\\.\\d+/i.test(p.pathname)||/\\/product\\/\\d+\\/\\d+/i.test(p.pathname)||/^s\\.shopee\\./i.test(p.hostname)||/shope\\.ee$/i.test(p.hostname);',
    '}catch(e){return false;}',
    '}',
    'function cleanTitle(t){',
    'var x=cl(t);',
    'x=x.replace(/\\s*\\|\\s*Shopee\\s*(Indonesia|Singapore|Malaysia|Thailand|Vietnam|Philippines)?$/i,"");',
    'x=x.replace(/^Jual\\s+/i,"");',
    'return x.slice(0,140);',
    '}',
    'function imgSrc(el){',
    'if(!el)return "";',
    'var s=el.getAttribute("src")||el.getAttribute("data-src")||"";',
    'if(!s&&el.getAttribute("srcset")){s=el.getAttribute("srcset").split(",")[0].trim().split(" ")[0];}',
    'if(!s||s.indexOf("data:")===0)return "";',
    'try{return new URL(s,location.href).toString();}catch(e){return "";}',
    '}',
    'function pickBestImg(scope){',
    'var imgs=scope.querySelectorAll("img");',
    'var best="";var bestArea=0;',
    'for(var i=0;i<imgs.length;i++){',
    'var im=imgs[i];var src=imgSrc(im);if(!src)continue;',
    'var r=im.getBoundingClientRect();',
    'var w=im.naturalWidth||r.width||0;var h=im.naturalHeight||r.height||0;',
    'if(w>0&&w<45&&h>0&&h<45)continue;',
    'var bonus=/susercontent\\.com|cf\\.shopee/i.test(src)?10000:0;',
    'var score=bonus+(w*h);',
    'if(score>bestArea){bestArea=score;best=src;}',
    '}',
    'return best;',
    '}',
    'function makeRow(url,title,desc,img){',
    'return [cl(url),cl(title),cl(desc),cl(img),kwFromTitle(title),CFG.cta,CFG.badge].join(" | ");',
    '}',
    'function cleanLines(el){',
    'var raw=(el&&(el.innerText||el.textContent))||"";',
    'var ls=raw.split(/\\r?\\n+/).map(cl).filter(Boolean);',
    'var out=[];',
    'for(var i=0;i<ls.length;i++){',
    'var cur=ls[i];',
    'if(/^[-•*]/.test(cur))cur=cur.replace(/^[-•*]\\s*/,"");',
    'if(!cur)continue;',
    'if(out.length>0){',
    'var prev=out[out.length-1];',
    'if(!/[.!?,:;\\-—]$/.test(prev)&&prev.split(" ").length>=3){out[out.length-1]=prev+".";}',
    '}',
    'out.push(cur);',
    '}',
    'return out.join(" ");',
    '}',
    'function tidyDescText(s){',
    'return cl(s).replace(/(?:\\s+#[a-z0-9_]+){2,}\\s*$/i,"").replace(/[=*~_]{3,}/g," ").replace(/\\s+([,.;!?])/g,"$1").replace(/\\s+/g," ").trim();',
    '}',
    'function cutNatural(s,max){',
    'var t=cl(s);',
    'if(t.length<=max)return t;',
    'var sub=t.slice(0,max);',
    'var minS=Math.floor(max*0.45);',
    'var dot=Math.max(sub.lastIndexOf(". "),sub.lastIndexOf("! "),sub.lastIndexOf("? "));',
    'if(dot>=minS)return sub.slice(0,dot+1).trim();',
    'var sp=sub.lastIndexOf(" ");',
    'if(sp>Math.floor(max*0.6))sub=sub.slice(0,sp);',
    'return sub.replace(/[,;:\\-–—]+$/,"").trim()+"…";',
    '}',
    'function extractSingleDesc(ogD){',
    'var root=document.querySelector(".product-detail,[data-sqe=\\"detail\\"],[class*=\\"product-detail\\"]")||document.body;',
    'var target=null;',
    'var hs=root.querySelectorAll("h1,h2,h3,h4,div,span,p");',
    'for(var i=0;i<hs.length;i++){',
    'var el=hs[i];',
    'if(el.children&&el.children.length>2)continue;',
    'var ht=cl(el.textContent);',
    'if(/^(?:Deskripsi\\s*Produk|Product\\s*Description)$/i.test(ht)){',
    'var sib=el.nextElementSibling;',
    'if(sib&&cl(sib.textContent).length>=15){target=sib;break;}',
    'if(el.parentElement&&el.parentElement.nextElementSibling&&cl(el.parentElement.nextElementSibling.textContent).length>=15){target=el.parentElement.nextElementSibling;break;}',
    'if(el.parentElement&&cl(el.parentElement.textContent).length>ht.length+15){target=el.parentElement;break;}',
    '}',
    '}',
    'if(!target&&root!==document.body)target=root;',
    'var txt=target?cleanLines(target):"";',
    'var dIdx=txt.search(/(?:Deskripsi\\s*Produk|Product\\s*Description)\\s*[:\\-–—]?\\s*/i);',
    'if(dIdx>=0){txt=txt.slice(dIdx).replace(/^(?:Deskripsi\\s*Produk|Product\\s*Description)\\s*[:\\-–—]?\\s*/i,"");}',
    'else if(/^(?:Spesifikasi\\s*Produk|Product\\s*Specifications)/i.test(txt)){txt="";}',
    'txt=tidyDescText(txt);',
    'if(txt.length>=20)return {text:txt,missingDesc:false};',
    'var meta=cl(ogD||"").replace(/^Beli\\s+.+?di\\s+Shopee\\.?\\s*/i,"").replace(/^Ada\\s+Gratis\\s+Ongkir.*?\\.?\\s*/i,"");',
    'return {text:tidyDescText(meta),missingDesc:true};',
    '}',
    'function extract(){',
    'if(!isShopeeHost(location.hostname)){return {rows:[],err:CFG.en?"Open a Shopee page first (shopee.co.id / affiliate.shopee.co.id).":"Buka halaman Shopee terlebih dahulu (shopee.co.id / affiliate.shopee.co.id)."};}',
    'var isSingle=/-i\\.\\d+\\.\\d+/i.test(location.pathname)||/\\/product\\/\\d+\\/\\d+/i.test(location.pathname);',
    'if(isSingle){',
    'var u=cu(location.href);',
    'var h1=document.querySelector("h1,[data-sqe=\\"name\\"],.product-briefing [role=\\"heading\\"]");',
    'var ogT=(document.querySelector("meta[property=\\"og:title\\"]")||{}).content;',
    'var title=cleanTitle((h1&&h1.textContent)||ogT||document.title);',
    'var ogD=(document.querySelector("meta[property=\\"og:description\\"]")||document.querySelector("meta[name=\\"description\\"]")||{}).content;',
    'var brief=document.querySelector(".product-briefing,[data-sqe=\\"product-briefing\\"],[class*=\\"product-briefing\\"]")||document.body;',
    'var briefTxt=cl(brief&&brief.textContent);',
    'var spMatch=briefTxt.match(/Rp\\s?[0-9][0-9.,]{2,}/i);',
    'var ssMatch=briefTxt.match(/[0-9][0-9.,]*\\s*(?:rb|k)?\\+?\\s*(?:terjual|sold)/i);',
    'var dRes=extractSingleDesc(ogD);',
    'var proofHead=[spMatch?spMatch[0].replace(/\\s+/g,""):"" , ssMatch?ssMatch[0]:""].filter(Boolean).join(" • ");',
    'var combinedDesc=proofHead?(dRes.text?proofHead+" — "+dRes.text:proofHead):dRes.text;',
    'var desc=cutNatural(combinedDesc,380);',
    'var ogI=(document.querySelector("meta[property=\\"og:image\\"]")||{}).content;',
    'var img=ogI?cu(ogI):pickBestImg(document);',
    'if(!u||!title)return {rows:[],err:CFG.en?"Could not detect product URL or title on this page.":"URL atau judul produk tidak terdeteksi di halaman ini."};',
    'return {rows:[makeRow(u,title,desc,img)],err:"",warn:dRes.missingDesc?(CFG.en?"Scroll to Product Description and re-click for fuller copy.":"Scroll sampai bagian Deskripsi Produk lalu klik ulang agar deskripsi lengkap ikut terbawa."):""};',
    '}',
    'var links=document.querySelectorAll("a[href]");',
    'var seen={};var out=[];',
    'for(var i=0;i<links.length;i++){',
    'if(out.length>=60)break;',
    'var a=links[i];var href=cu(a.getAttribute("href")||a.href);',
    'if(!href||seen[href]||!isProdHref(href))continue;',
    'var card=a.closest("[data-sqe=\\"item\\"],li,article")||a;',
    'var imEl=card.querySelector("img");',
    'var nmEl=card.querySelector("[data-sqe=\\"name\\"],[class*=\\"line-clamp\\"],h2,h3,h4");',
    'var t=cleanTitle((nmEl&&nmEl.textContent)||(imEl&&imEl.getAttribute("alt"))||a.textContent);',
    'if(!t||t.length<4)continue;',
    'var im=pickBestImg(card);',
    'var snip="";',
    'var txt=cl(card.textContent);',
    'var pm=txt.match(/Rp\\s?[0-9.,]+/i);',
    'var sm=txt.match(/[0-9.,]+\\+?\\s*terjual/i);',
    'if(pm||sm){snip=[pm?("Kisaran "+pm[0]):"",sm?sm[0]:""].filter(Boolean).join(" • ");}',
    'seen[href]=1;',
    'out.push(makeRow(href,t,snip,im));',
    '}',
    'if(out.length===0)return {rows:[],err:CFG.en?"No product cards found yet. Scroll down so products load, then click again.":"Belum ada kartu produk terbaca. Scroll halaman ke bawah agar produk termuat, lalu klik lagi."};',
    'return {rows:out,err:""};',
    '}',
    'function loadQ(){try{var r=localStorage.getItem(QK);return r?JSON.parse(r):[];}catch(e){return [];}}',
    'function saveQ(arr){try{localStorage.setItem(QK,JSON.stringify(arr.slice(0,300)));}catch(e){}}',
    'function copyTxt(txt,ta,cb){',
    'if(navigator.clipboard&&navigator.clipboard.writeText){',
    'navigator.clipboard.writeText(txt).then(function(){cb(true);}).catch(function(){',
    'try{ta.focus();ta.select();var ok=document.execCommand("copy");cb(!!ok);}catch(e){cb(false);}',
    '});',
    '}else{',
    'try{ta.focus();ta.select();var ok=document.execCommand("copy");cb(!!ok);}catch(e){cb(false);}',
    '}',
    '}',
    'var old=document.getElementById("__ml_shp_collector");if(old)old.remove();',
    'var res=extract();',
    'var box=document.createElement("div");',
    'box.id="__ml_shp_collector";',
    'box.style.cssText="position:fixed;right:16px;bottom:16px;z-index:2147483647;width:430px;max-width:calc(100vw - 24px);background:#0f172a;color:#f8fafc;border:2px solid #f97316;border-radius:14px;padding:14px;box-shadow:0 20px 50px rgba(0,0,0,.45);font:12px/1.45 system-ui,-apple-system,sans-serif;";',
    'var hd=document.createElement("div");',
    'hd.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;";',
    'var ttl=document.createElement("strong");',
    'ttl.style.cssText="font-size:13px;color:#fdba74;";',
    'ttl.textContent=CFG.en?"Mind Log — Shopee 7-Col Extractor":"Mind Log — Ekstraktor Shopee 7 Kolom";',
    'var cls=document.createElement("button");',
    'cls.type="button";cls.textContent="✕";',
    'cls.style.cssText="background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:6px;padding:2px 8px;cursor:pointer;font-weight:700;";',
    'cls.onclick=function(){box.remove();};',
    'hd.appendChild(ttl);hd.appendChild(cls);box.appendChild(hd);',
    'var st=document.createElement("div");',
    'st.style.cssText="font-size:11px;margin-bottom:8px;color:#cbd5e1;";',
    'box.appendChild(st);',
    'var ta=document.createElement("textarea");',
    'ta.rows=6;',
    'ta.style.cssText="width:100%;box-sizing:border-box;background:#020617;color:#e2e8f0;border:1px solid #334155;border-radius:8px;padding:8px;font:11px/1.4 monospace;resize:vertical;";',
    'ta.value=res.rows.join("\\n");',
    'box.appendChild(ta);',
    'var bar=document.createElement("div");',
    'bar.style.cssText="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;";',
    'function mkBtn(lbl,bg,fg){var b=document.createElement("button");b.type="button";b.textContent=lbl;b.style.cssText="border:none;border-radius:7px;padding:6px 10px;font-size:11px;font-weight:700;cursor:pointer;background:"+bg+";color:"+fg+";";return b;}',
    'var bCopy=mkBtn(CFG.en?"Copy Rows":"Salin Baris Ini","#ea580c","#fff");',
    'var qNow=loadQ();',
    'var bQueue=mkBtn((CFG.en?"+ Queue & Copy All (":"+ Antrean & Salin Semua (")+qNow.length+")","#0284c7","#fff");',
    'var bClear=mkBtn(CFG.en?"Clear Queue":"Kosongkan Antrean","#334155","#e2e8f0");',
    'bCopy.onclick=function(){copyTxt(ta.value,ta,function(ok){st.textContent=ok?(CFG.en?"Copied to clipboard! Paste into Editor Room.":"Berhasil disalin! Tempel (Ctrl+V) ke Editor Room."):(CFG.en?"Select text above and press Ctrl+C.":"Blok teks di atas lalu tekan Ctrl+C.");});};',
    'bQueue.onclick=function(){',
    'var cur=ta.value.split(/\\r?\\n/).map(function(x){return x.trim();}).filter(Boolean);',
    'var q=loadQ();var seenQ={};q.forEach(function(x){seenQ[x.split("|")[0].trim()]=1;});',
    'cur.forEach(function(x){var k=x.split("|")[0].trim();if(k&&!seenQ[k]){seenQ[k]=1;q.push(x);}});',
    'saveQ(q);',
    'ta.value=q.join("\\n");',
    'bQueue.textContent=(CFG.en?"+ Queue & Copy All (":"+ Antrean & Salin Semua (")+q.length+")";',
    'copyTxt(ta.value,ta,function(ok){st.textContent=(CFG.en?"Queue total: ":"Total antrean: ")+q.length+(ok?(CFG.en?" rows copied!":" baris tersalin!"):(CFG.en?" rows ready.":" baris siap disalin."));});',
    '};',
    'bClear.onclick=function(){saveQ([]);bQueue.textContent=(CFG.en?"+ Queue & Copy All (0)":"+ Antrean & Salin Semua (0)");st.textContent=CFG.en?"Queue cleared.":"Antrean dikosongkan.";};',
    'bar.appendChild(bCopy);bar.appendChild(bQueue);bar.appendChild(bClear);box.appendChild(bar);',
    'document.body.appendChild(box);',
    'if(res.err){st.style.color="#fca5a5";st.textContent=res.err;return;}',
    'copyTxt(ta.value,ta,function(ok){',
    'var cnt=res.rows.length;',
    'st.style.color=ok?(res.warn?"#fde68a":"#86efac"):"#fde68a";',
    'var baseMsg=ok?(CFG.en?"Extracted "+cnt+" row(s) & copied to clipboard!":"Berhasil ambil "+cnt+" baris & otomatis tersalin ke clipboard!"):(CFG.en?"Extracted "+cnt+" row(s). Click Copy Rows below.":"Berhasil ambil "+cnt+" baris. Klik Salin Baris Ini di bawah.");',
    'st.textContent=res.warn?baseMsg+" ("+res.warn+")":baseMsg;',
    '});',
    '})();',
  ].join('');
}

export function ShopeeBookmarkletBuilder({
  en = false,
  stripTrackingQueryParams = true,
  defaultCtaLabel,
}: ShopeeBookmarkletBuilderProps) {
  const [open, setOpen] = useState(true);
  const [autoKeywordsFromTitle, setAutoKeywordsFromTitle] = useState(true);
  const [defaultTags, setDefaultTags] = useState('');
  const [defaultCta, setDefaultCta] = useState('');
  const [defaultBadge, setDefaultBadge] = useState('');
  const [copiedMode, setCopiedMode] = useState<'bookmarklet' | 'console' | null>(null);
  const [dragHint, setDragHint] = useState(false);

  const dragLinkRef = useRef<HTMLAnchorElement | null>(null);

  const rawScript = useMemo(
    () =>
      buildShopeeCollectorScript({
        tags: defaultTags,
        cta: defaultCta.trim(),
        badge: defaultBadge,
        autoKw: autoKeywordsFromTitle,
        strip: stripTrackingQueryParams,
        en,
      }),
    [defaultTags, defaultCta, defaultBadge, autoKeywordsFromTitle, stripTrackingQueryParams, en]
  );

  const bookmarkletHref = useMemo(
    () => `javascript:${encodeURIComponent(rawScript)}`,
    [rawScript]
  );

  // Set attribute javascript: langsung ke DOM agar React 19 tidak memblokir link bookmarklet drag-and-drop
  useEffect(() => {
    const el = dragLinkRef.current;
    if (!el) return;
    el.setAttribute('href', bookmarkletHref);
  }, [bookmarkletHref, open]);

  const handleCopy = async (kind: 'bookmarklet' | 'console') => {
    const text = kind === 'bookmarklet' ? bookmarkletHref : rawScript;
    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const tmp = document.createElement('textarea');
        tmp.value = text;
        tmp.style.position = 'fixed';
        tmp.style.left = '-9999px';
        document.body.appendChild(tmp);
        tmp.focus();
        tmp.select();
        copied = document.execCommand('copy');
        document.body.removeChild(tmp);
      } catch {
        copied = false;
      }
    }
    setCopiedMode(copied ? kind : null);
    if (copied) {
      window.setTimeout(() => setCopiedMode(null), 3500);
    }
  };

  return (
    <div className="rounded-xl border border-violet-200/90 dark:border-violet-800/60 bg-violet-50/75 dark:bg-violet-950/20 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookmarkPlus className="w-4 h-4 text-violet-700 dark:text-violet-300 shrink-0" />
          <div>
            <h5 className="text-xs font-display font-bold text-slate-900 dark:text-white">
              {en
                ? '1-Click Shopee Bookmarklet Generator (7-Column Pipe Collector)'
                : 'Generator Bookmarklet 1-Klik Shopee (Ambil Format 7 Kolom Otomatis)'}
            </h5>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              {en
                ? 'Extract 1 product page (price, sold proof, and full product detail) or multiple search/shop cards directly from your browser tab into 7-column pipe format.'
                : 'Ambil 1 halaman produk (harga, jumlah terjual, dan detail produk lebih lengkap) atau banyak kartu sekaligus di halaman pencarian/toko Shopee langsung dari tab browser Anda.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-violet-300 dark:border-violet-700 bg-white dark:bg-slate-950 text-violet-800 dark:text-violet-200 hover:bg-violet-100/70"
        >
          {open
            ? en
              ? 'Hide Guide'
              : 'Sembunyikan'
            : en
            ? 'Open Generator & Guide'
            : 'Buka Generator & Panduan'}
        </button>
      </div>

      {open && (
        <div className="space-y-4 pt-2 border-t border-violet-200/80 dark:border-violet-800/50">
          {/* 1. Preset Isian Default untuk Bookmarklet */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="bm-default-tags"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
              >
                {en ? 'Preset tag_target (optional)' : 'Preset tag_target (opsional)'}
              </label>
              <input
                id="bm-default-tags"
                type="text"
                value={defaultTags}
                onChange={(e) => setDefaultTags(e.target.value)}
                placeholder={
                  en ? 'e.g. laptop, productivity' : 'Contoh: produktivitas, laptop'
                }
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label
                htmlFor="bm-default-cta"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
              >
                {en ? 'Preset teks_cta (blank = global)' : 'Preset teks_cta (kosong = global)'}
              </label>
              <input
                id="bm-default-cta"
                type="text"
                value={defaultCta}
                onChange={(e) => setDefaultCta(e.target.value)}
                placeholder={
                  defaultCtaLabel?.trim() ||
                  (en ? DEFAULT_SHOPEE_CTA_EN : DEFAULT_SHOPEE_CTA_ID)
                }
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label
                htmlFor="bm-default-badge"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
              >
                {en ? 'Preset label_badge (optional)' : 'Preset label_badge (opsional)'}
              </label>
              <input
                id="bm-default-badge"
                type="text"
                value={defaultBadge}
                onChange={(e) => setDefaultBadge(e.target.value)}
                placeholder={en ? 'Leave empty for site default' : 'Kosongkan = ikut global'}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <label className="inline-flex items-start gap-2 text-[11px] font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={autoKeywordsFromTitle}
              onChange={(e) => setAutoKeywordsFromTitle(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 dark:border-slate-700"
            />
            <span>
              {en
                ? 'Auto-split Shopee product title into comma-separated tag_target keywords (promo words filtered out for ≥ 65% body matching)'
                : 'Otomatis pecah judul produk Shopee menjadi keywords koma di kolom tag_target (kata promo disaring agar pencocokan ≥ 65% dengan isi artikel akurat)'}
            </span>
          </label>

          {/* 2. Tombol Seret Bookmarklet & Tombol Salin */}
          <div className="rounded-lg border border-violet-300/80 dark:border-violet-700/70 bg-white dark:bg-slate-950/85 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                ref={dragLinkRef}
                draggable
                onClick={(e) => {
                  e.preventDefault();
                  setDragHint(true);
                  window.setTimeout(() => setDragHint(false), 5000);
                }}
                title={
                  en
                    ? 'Drag this button onto your browser Bookmarks Bar'
                    : 'Seret tombol ini ke Bookmark Bar browser Anda'
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white shadow-xs cursor-grab active:cursor-grabbing select-none"
              >
                <GripVertical className="w-3.5 h-3.5 opacity-85" />
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {en ? '+ Grab Shopee (7-Col)' : '+ Ambil Shopee (7 Kolom)'}
                </span>
              </a>

              <button
                type="button"
                onClick={() => handleCopy('bookmarklet')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ClipboardCopy className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                <span>
                  {copiedMode === 'bookmarklet'
                    ? en
                      ? 'Bookmarklet Copied!'
                      : 'Kode Bookmarklet Tersalin!'
                    : en
                    ? 'Copy Bookmarklet URL'
                    : 'Salin Kode Bookmarklet'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleCopy('console')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Terminal className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span>
                  {copiedMode === 'console'
                    ? en
                      ? 'Console Script Copied!'
                      : 'Skrip Console Tersalin!'
                    : en
                    ? 'Copy Console Script (Alt)'
                    : 'Salin Skrip Console (Alternatif F12)'}
                </span>
              </button>
            </div>

            {dragHint && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                <Info className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {en
                    ? 'Drag this button onto your Bookmarks Bar (do not click it here).'
                    : 'Seret tombol oranye ke Bookmark Bar atas browser (jangan diklik di halaman ini).'}
                </span>
              </span>
            )}
          </div>

          {/* 3. Prasyarat, Cara Pasang & Cara Penggunaan */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-[11px] leading-relaxed">
            {/* PRASYARAT / PREKONDISI */}
            <div className="rounded-lg border border-amber-200/90 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/25 p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {en
                    ? '1. Prerequisites (Before Running)'
                    : '1. Prasyarat / Prekondisi Wajib'}
                </span>
              </div>
              <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                <li>
                  {en
                    ? 'Show your browser Bookmarks Bar (Ctrl+Shift+B on Windows, Cmd+Shift+B on Mac).'
                    : 'Tampilkan Bookmark Bar browser (Ctrl + Shift + B di Windows/Linux, Cmd + Shift + B di Mac).'}
                </li>
                <li>
                  {en
                    ? 'You must currently be on a loaded Shopee tab (shopee.co.id or affiliate.shopee.co.id), not a blank New Tab.'
                    : 'Tab aktif harus berada di halaman Shopee (shopee.co.id / affiliate.shopee.co.id) yang sudah selesai dimuat.'}
                </li>
                <li>
                  {en
                    ? 'On search/shop listing pages, scroll down first so lazy-loaded cards and images appear in the DOM.'
                    : 'Khusus di halaman pencarian/toko, scroll ke bawah dulu agar kartu produk & gambar lazy-load termuat.'}
                </li>
                <li>
                  {en
                    ? 'Never paste javascript: directly into the address bar (browsers strip javascript:); save as a Bookmark or use Console.'
                    : 'Jangan tempel kode ke address bar URL (browser otomatis menghapus "javascript:"); simpan lewat Bookmark atau pakai Console.'}
                </li>
                <li>
                  {en
                    ? 'Use naturally on pages you open manually to avoid triggering Shopee CAPTCHA checks.'
                    : 'Gunakan wajar pada tab yang Anda buka manual agar tidak memicu CAPTCHA/verifikasi Shopee.'}
                </li>
              </ul>
            </div>

            {/* CARA PASANG */}
            <div className="rounded-lg border border-sky-200/90 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/25 p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-sky-900 dark:text-sky-200">
                <Code2 className="w-3.5 h-3.5 shrink-0" />
                <span>{en ? '2. How to Install (Once)' : '2. Cara Pasang (Sekali Saja)'}</span>
              </div>
              <ol className="list-decimal pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                <li>
                  <strong>{en ? 'Fastest (Drag & Drop):' : 'Cara Cepat (Seret):'}</strong>{' '}
                  {en
                    ? 'Drag the orange "+ Grab Shopee (7-Col)" button above straight onto your browser Bookmarks Bar.'
                    : 'Seret tombol oranye "+ Ambil Shopee (7 Kolom)" di atas langsung ke Bookmark Bar browser Anda.'}
                </li>
                <li>
                  <strong>{en ? 'Manual Method:' : 'Cara Manual:'}</strong>{' '}
                  {en
                    ? 'Click "Copy Bookmarklet URL", press Ctrl+D to bookmark any page, click "More/Edit", rename to "Shopee 7-Col", and paste into the URL field.'
                    : 'Klik "Salin Kode Bookmarklet", tekan Ctrl+D di browser -> klik "Lainnya/Edit" -> beri nama "Shopee 7-Kolom" -> tempel kode di kolom URL lalu Simpan.'}
                </li>
                <li>
                  <strong>{en ? 'If Blocked by CSP:' : 'Alternatif DevTools:'}</strong>{' '}
                  {en
                    ? 'Click "Copy Console Script", open DevTools (F12 -> Console) on the Shopee tab, paste and press Enter.'
                    : 'Jika kebijakan browser memblokir bookmarklet, klik "Salin Skrip Console", buka F12 -> Console di tab Shopee, tempel lalu Enter.'}
                </li>
              </ol>
            </div>

            {/* CARA PENGGUNAAN */}
            <div className="rounded-lg border border-emerald-200/90 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/25 p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{en ? '3. How to Use' : '3. Cara Penggunaan'}</span>
              </div>
              <ol className="list-decimal pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                <li>
                  <strong>{en ? 'Single Product Tab:' : 'Mode 1 Produk:'}</strong>{' '}
                  {en
                    ? 'Open a Shopee product page, scroll slightly until the Product Description section appears, and click the bookmark to capture price, sold count, and up to 380 chars of clean prose (the Specification table is skipped automatically).'
                    : 'Buka 1 halaman produk Shopee, scroll sampai bagian Deskripsi Produk terlihat, lalu klik bookmark. Sistem otomatis melewati tabel Spesifikasi Produk dan mengambil harga, terjual, serta kalimat Deskripsi Produk secara rapi (maks 380 karakter).'}
                </li>
                <li>
                  <strong>{en ? 'Bulk Listing Page:' : 'Mode Massal 1 Halaman:'}</strong>{' '}
                  {en
                    ? 'Open Shopee search/shop/affiliate list, scroll down, and click the bookmark to grab up to 60 product rows at once.'
                    : 'Buka halaman pencarian/toko Shopee, scroll ke bawah, lalu klik bookmark untuk mengambil hingga 60 produk sekaligus.'}
                </li>
                <li>
                  <strong>{en ? 'Multi-Tab Queue:' : 'Antrean Banyak Tab:'}</strong>{' '}
                  {en
                    ? 'Click "+ Queue & Copy All" inside the overlay on each product tab to gather rows across tabs, then Ctrl+V below.'
                    : 'Klik "+ Antrean & Salin Semua" di panel mini pada tiap tab Shopee untuk menampung banyak produk, lalu Ctrl+V ke kotak paste di bawah.'}
                </li>
              </ol>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
