(function () {
  "use strict";

  var TOKEN_KEY = "tawatur_admin_token";
  var CHUNK = 4 * 1024 * 1024;
  var MAX_IMG = 10 * 1024 * 1024;
  var MAX_VID = 100 * 1024 * 1024;
  var STATUSES = ["جديد", "قيد المتابعة", "تم التواصل", "مكتمل", "ملغي"];

  var utils = window.TAWATUR_UTILS;
  var iconLabels = window.TAWATUR_ICONS.LABELS;
  var catLabels = window.TAWATUR_CATS;
  var socialLabels = window.TAWATUR_SOCIALS;

  var state = {
    token: sessionStorage.getItem(TOKEN_KEY) || "",
    orders: [],
    counts: {},
    expandedOrder: "",
    content: utils.cloneDefaults(),
    media: {},
    editingWorkIdx: null,
    applicants: [],
    applicantCounts: {},
    expandedApplicant: "", // null = closed, -1 = new, >=0 = edit index
  };

  var $ = function (id) { return document.getElementById(id); };
  var toastTimer = null;

  function showToast(msg, type) {
    var t = $("toast");
    if (!t) return;
    t.textContent = msg;
    t.className = "toast" + (type ? " " + type : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add("hidden"); }, 3200);
  }

  function apiFetch(path, opts) {
    opts = opts || {};
    var headers = Object.assign({}, opts.headers || {});
    if (state.token) headers["Authorization"] = "Bearer " + state.token;
    return fetch(path, Object.assign({}, opts, { headers: headers })).then(function (res) {
      if (res.status === 401 && path !== "/api/auth/login") {
        logout("انتهت الجلسة، يرجى تسجيل الدخول مجدداً.");
        throw new Error("unauthorized");
      }
      return res;
    });
  }

  function logout(msg) {
    state.token = "";
    sessionStorage.removeItem(TOKEN_KEY);
    $("appView").classList.add("hidden");
    $("loginView").classList.remove("hidden");
    $("passcodeInput").value = "";
    $("loginError").textContent = msg || "";
  }

  function enterApp() {
    $("loginView").classList.add("hidden");
    $("appView").classList.remove("hidden");
    loadAllData();
  }

  // ==================== AUTH ====================
  $("loginForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var passcode = $("passcodeInput").value;
    var btn = $("loginBtn");
    var err = $("loginError");
    err.textContent = "";
    btn.disabled = true;
    btn.textContent = "جارٍ التحقق…";

    fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode: passcode }),
    })
      .then(function (r) { return r.json().then(function (d) { return { status: r.status, data: d }; }); })
      .then(function (res) {
        if (res.status !== 200 || !res.data.token) {
          if (res.status === 429) err.textContent = "محاولات كثيرة، يرجى الانتظار قليلاً.";
          else if (res.status === 503) err.textContent = "رمز الإدارة غير مُعدّ على الخادم.";
          else err.textContent = "الرمز السري غير صحيح.";
          return;
        }
        state.token = res.data.token;
        sessionStorage.setItem(TOKEN_KEY, state.token);
        $("passcodeInput").value = "";
        enterApp();
      })
      .catch(function () {
        err.textContent = "تعذّر الاتصال بالخادم، حاول مرة أخرى.";
      })
      .finally(function () {
        btn.disabled = false;
        btn.textContent = "دخول";
      });
  });

  $("logoutBtn").addEventListener("click", function () {
    logout("");
    showToast("تم تسجيل الخروج");
  });

  // ==================== TABS ====================
  document.querySelectorAll(".tab").forEach(function (tabBtn) {
    tabBtn.addEventListener("click", function () {
      var target = tabBtn.dataset.tab;
      document.querySelectorAll(".tab").forEach(function (b) {
        var on = b.dataset.tab === target;
        b.classList.toggle("active", on);
        b.setAttribute("aria-selected", String(on));
      });
      document.querySelectorAll(".panel").forEach(function (p) {
        p.classList.toggle("hidden", p.id !== "tab-" + target);
      });
    });
  });

  // ==================== DATA LOADING ====================
  function mergeDefaults(saved) {
    var def = utils.cloneDefaults();
    if (!saved || typeof saved !== "object") return def;
    return {
      seo: Object.assign({}, def.seo, saved.seo || {}),
      hero: Object.assign({}, def.hero, saved.hero || {}),
      sections: Object.assign({}, def.sections, saved.sections || {}),
      services: Array.isArray(saved.services) && saved.services.length ? saved.services : def.services,
      bts: {
        aboutText: saved.bts && typeof saved.bts.aboutText === "string" ? saved.bts.aboutText : def.bts.aboutText,
        gallery: saved.bts && Array.isArray(saved.bts.gallery) && saved.bts.gallery.length ? saved.bts.gallery : def.bts.gallery,
        capabilities: saved.bts && Array.isArray(saved.bts.capabilities) && saved.bts.capabilities.length ? saved.bts.capabilities : def.bts.capabilities,
      },
      steps: Array.isArray(saved.steps) && saved.steps.length ? saved.steps : def.steps,
      work: Array.isArray(saved.work) ? saved.work : def.work,
      contact: {
        phone: saved.contact?.phone || "",
        email: saved.contact?.email || "",
        address: saved.contact?.address || "",
        whatsapp: saved.contact?.whatsapp || "",
        social: Object.assign({}, def.contact.social, saved.contact?.social || {}),
      },
      join: Object.assign({}, def.join, saved.join || {}),
      footer: Object.assign({}, def.footer, saved.footer || {}),
    };
  }

  function loadAllData() {
    Promise.all([loadOrders(), loadContent(), loadApplicants()]);
  }

  function loadOrders() {
    return apiFetch("/api/orders")
      .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
      .then(function (data) {
        state.orders = Array.isArray(data.orders) ? data.orders : [];
        state.counts = data.counts || {};
        renderOrders();
      })
      .catch(function (e) {
        if (e && e.message !== "unauthorized") showToast("تعذّر تحميل الطلبات", "err");
      });
  }

  function loadContent() {
    return fetch("/api/content", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
      .then(function (data) {
        state.content = mergeDefaults(data.content);
        state.media = data.media || {};
        renderContentForm();
        renderMediaTab();
        renderWorkTab();
      })
      .catch(function () {
        showToast("تعذّر تحميل المحتوى", "err");
      });
  }

  function saveContentToServer(successMsg) {
    return apiFetch("/api/content", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state.content),
    })
      .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then(function (res) {
        if (res.content) state.content = mergeDefaults(res.content);
        showToast(successMsg || "تم حفظ التعديلات ونشرها على الموقع", "ok");
      })
      .catch(function (e) {
        if (e && e.message !== "unauthorized") showToast("تعذّر حفظ التعديلات", "err");
        throw e;
      });
  }

  // ==================== CHUNKED UPLOAD ====================
  function uploadMediaFile(file, slot, onProgress) {
    var isImg = file.type && file.type.startsWith("image/");
    var isVid = file.type && file.type.startsWith("video/");
    if (!isImg && !isVid) {
      return Promise.reject(new Error("صيغة الملف غير مدعومة"));
    }
    if (isImg && file.size > MAX_IMG) {
      return Promise.reject(new Error("حجم الصورة يتجاوز 10 ميجابايت"));
    }
    if (isVid && file.size > MAX_VID) {
      return Promise.reject(new Error("حجم الفيديو يتجاوز 100 ميجابايت"));
    }

    var id = "m-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
    var totalChunks = Math.ceil(file.size / CHUNK);
    var chain = Promise.resolve();

    for (var i = 0; i < totalChunks; i++) {
      (function (idx) {
        chain = chain.then(function () {
          var start = idx * CHUNK;
          var end = Math.min(file.size, start + CHUNK);
          var slice = file.slice(start, end);
          return apiFetch("/api/media/chunk?id=" + encodeURIComponent(id) + "&i=" + idx, {
            method: "POST",
            headers: { "Content-Type": "application/octet-stream" },
            body: slice,
          }).then(function (r) {
            if (!r.ok) throw new Error("فشل رفع الجزء " + (idx + 1));
            if (onProgress) onProgress(Math.round(((idx + 1) / (totalChunks + 1)) * 100));
          });
        });
      })(i);
    }

    return chain.then(function () {
      return apiFetch("/api/media/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slot: slot || "free",
          id: id,
          type: file.type,
          size: file.size,
          chunks: totalChunks,
        }),
      });
    }).then(function (r) {
      if (!r.ok) throw new Error("فشل حفظ الملف");
      return r.json();
    }).then(function (res) {
      if (onProgress) onProgress(100);
      if (slot && slot !== "free") state.media[slot] = res;
      return res;
    });
  }

  // ==================== TWO-TAP CONFIRM HELPER ====================
  function wireTwoTap(btn, idleText, confirmText, onConfirm) {
    var armed = false;
    var timer = null;
    btn.textContent = idleText;
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (!armed) {
        armed = true;
        btn.textContent = confirmText;
        btn.classList.remove("btn-danger-ghost");
        btn.classList.add("btn-danger");
        timer = setTimeout(function () {
          armed = false;
          btn.textContent = idleText;
          btn.classList.remove("btn-danger");
          btn.classList.add("btn-danger-ghost");
        }, 3500);
      } else {
        clearTimeout(timer);
        armed = false;
        btn.disabled = true;
        onConfirm();
      }
    });
  }

  // ==================== TAB 1: ORDERS ====================
  function statusPillClass(st) {
    if (st === "جديد") return "pill pill-new";
    if (st === "قيد المتابعة") return "pill pill-progress";
    if (st === "تم التواصل") return "pill pill-contacted";
    if (st === "مكتمل") return "pill pill-done";
    if (st === "ملغي") return "pill pill-cancel";
    return "pill";
  }

  function detectContactLinks(contactStr) {
    var links = [];
    var s = String(contactStr || "").trim();
    if (!s) return links;
    var emailMatch = s.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
    if (emailMatch) {
      links.push({ label: "إرسال بريد", href: "mailto:" + emailMatch[0], ext: false });
    }
    var digits = s.replace(/[^\d+]/g, "");
    var rawDigits = digits.replace(/^\+/, "");
    if (rawDigits.length >= 8 && rawDigits.length <= 15) {
      var telHref = digits.startsWith("+") ? "tel:" + digits : "tel:" + rawDigits;
      var waDigits = rawDigits;
      if (/^05\d{8}$/.test(rawDigits)) waDigits = "966" + rawDigits.slice(1);
      else if (/^5\d{8}$/.test(rawDigits)) waDigits = "966" + rawDigits;
      links.push({ label: "اتصال", href: telHref, ext: false });
      links.push({ label: "واتساب", href: "https://wa.me/" + waDigits, ext: true });
    }
    return links;
  }

  function renderOrders() {
    var newCount = state.counts["جديد"] || 0;
    var badge = $("ordersNewBadge");
    badge.textContent = String(newCount);
    badge.classList.toggle("hidden", newCount === 0);

    // Stats cards
    var statsWrap = $("orderStats");
    statsWrap.textContent = "";
    var activeStatus = $("filterStatus").value;
    [{ key: "all", label: "الكل" }].concat(STATUSES.map(function (s) { return { key: s, label: s }; })).forEach(function (item) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "stat-card" + (activeStatus === item.key ? " active" : "");
      var n = document.createElement("div");
      n.className = "stat-num";
      n.textContent = String(state.counts[item.key] || 0);
      var l = document.createElement("div");
      l.className = "stat-lbl";
      l.textContent = item.label;
      btn.appendChild(n);
      btn.appendChild(l);
      btn.addEventListener("click", function () {
        $("filterStatus").value = item.key;
        renderOrders();
      });
      statsWrap.appendChild(btn);
    });

    // Populate service filter
    var svcSelect = $("filterService");
    var prevSvc = svcSelect.value;
    var svcSet = {};
    state.orders.forEach(function (o) { if (o.service) svcSet[o.service] = true; });
    svcSelect.textContent = "";
    var allOpt = document.createElement("option");
    allOpt.value = "all";
    allOpt.textContent = "كل الخدمات";
    svcSelect.appendChild(allOpt);
    Object.keys(svcSet).forEach(function (sv) {
      var opt = document.createElement("option");
      opt.value = sv;
      opt.textContent = sv;
      svcSelect.appendChild(opt);
    });
    if (svcSet[prevSvc]) svcSelect.value = prevSvc;

    // Filter orders
    var fStatus = $("filterStatus").value;
    var fSvc = $("filterService").value;
    var fQuery = ($("filterQuery").value || "").trim().toLowerCase();

    var filtered = state.orders.filter(function (o) {
      if (fStatus !== "all" && o.status !== fStatus) return false;
      if (fSvc !== "all" && o.service !== fSvc) return false;
      if (fQuery) {
        var hay = (o.name + " " + o.contact + " " + o.city + " " + o.message + " " + o.id).toLowerCase();
        if (hay.indexOf(fQuery) === -1) return false;
      }
      return true;
    });

    var listWrap = $("ordersList");
    listWrap.textContent = "";

    if (filtered.length === 0) {
      var empty = document.createElement("div");
      empty.className = "empty-box";
      empty.textContent = state.orders.length === 0 ? "لا توجد طلبات حتى الآن." : "لا توجد طلبات مطابقة للتصفية.";
      listWrap.appendChild(empty);
      return;
    }

    filtered.forEach(function (o) {
      var card = document.createElement("article");
      card.className = "order-card";

      var sum = document.createElement("button");
      sum.type = "button";
      sum.className = "order-summary";
      sum.setAttribute("aria-expanded", String(state.expandedOrder === o.id));

      var top = document.createElement("div");
      top.className = "order-top";
      var nm = document.createElement("span");
      nm.className = "order-name";
      nm.textContent = o.name;
      var pills = document.createElement("div");
      pills.style.display = "flex";
      pills.style.gap = "6px";
      var svcP = document.createElement("span");
      svcP.className = "pill pill-svc";
      svcP.textContent = o.service;
      var stP = document.createElement("span");
      stP.className = statusPillClass(o.status);
      stP.textContent = o.status;
      pills.appendChild(svcP);
      pills.appendChild(stP);
      top.appendChild(nm);
      top.appendChild(pills);

      var meta = document.createElement("div");
      meta.className = "order-meta";
      var cSpan = document.createElement("span");
      cSpan.textContent = o.contact;
      var tSpan = document.createElement("span");
      tSpan.textContent = o.createdAtDisplay || o.createdAtIso || "";
      var idSpan = document.createElement("span");
      idSpan.className = "order-id";
      idSpan.textContent = o.id;
      meta.appendChild(cSpan);
      meta.appendChild(tSpan);
      if (o.city) {
        var citySp = document.createElement("span");
        citySp.textContent = o.city;
        meta.appendChild(citySp);
      }
      meta.appendChild(idSpan);

      sum.appendChild(top);
      sum.appendChild(meta);
      sum.addEventListener("click", function () {
        state.expandedOrder = state.expandedOrder === o.id ? "" : o.id;
        renderOrders();
      });
      card.appendChild(sum);

      if (state.expandedOrder === o.id) {
        var det = document.createElement("div");
        det.className = "order-detail";

        // Extra info
        var infoLine = [];
        if (o.eventDate) infoLine.push("تاريخ الفعالية: " + o.eventDate);
        if (o.city) infoLine.push("المدينة: " + o.city);
        if (infoLine.length) {
          var infoP = document.createElement("div");
          infoP.className = "muted";
          infoP.textContent = infoLine.join(" • ");
          det.appendChild(infoP);
        }

        // Message
        var msgBox = document.createElement("div");
        msgBox.className = "order-msg";
        msgBox.textContent = o.message;
        det.appendChild(msgBox);

        // One-tap contact links
        var qLinks = detectContactLinks(o.contact);
        if (qLinks.length > 0) {
          var qWrap = document.createElement("div");
          qWrap.className = "quick-links";
          qLinks.forEach(function (ql) {
            var a = document.createElement("a");
            a.href = ql.href;
            a.className = "btn btn-ghost btn-xs";
            a.textContent = ql.label;
            if (ql.ext) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
            qWrap.appendChild(a);
          });
          det.appendChild(qWrap);
        }

        // Status & Note controls
        var ctrl = document.createElement("div");
        ctrl.className = "order-controls";

        var stField = document.createElement("div");
        stField.className = "field";
        var stLbl = document.createElement("label");
        stLbl.textContent = "حالة الطلب";
        var stSel = document.createElement("select");
        STATUSES.forEach(function (st) {
          var opt = document.createElement("option");
          opt.value = st;
          opt.textContent = st;
          if (st === o.status) opt.selected = true;
          stSel.appendChild(opt);
        });
        stField.appendChild(stLbl);
        stField.appendChild(stSel);

        var nField = document.createElement("div");
        nField.className = "field";
        var nLbl = document.createElement("label");
        nLbl.textContent = "ملاحظة داخلية";
        var nTa = document.createElement("textarea");
        nTa.rows = 2;
        nTa.placeholder = "أضف ملاحظة للمتابعة الداخلية…";
        nTa.value = o.note || "";
        nField.appendChild(nLbl);
        nField.appendChild(nTa);

        ctrl.appendChild(stField);
        ctrl.appendChild(nField);
        det.appendChild(ctrl);

        var acts = document.createElement("div");
        acts.className = "order-actions";
        var saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "btn btn-primary btn-sm";
        saveBtn.textContent = "حفظ التحديث";
        saveBtn.addEventListener("click", function () {
          saveBtn.disabled = true;
          apiFetch("/api/orders/" + encodeURIComponent(o.id), {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: stSel.value, note: nTa.value }),
          })
            .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
            .then(function () {
              showToast("تم تحديث الطلب", "ok");
              return loadOrders();
            })
            .catch(function (e) {
              if (e && e.message !== "unauthorized") showToast("تعذّر تحديث الطلب", "err");
            })
            .finally(function () { saveBtn.disabled = false; });
        });

        var delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn btn-danger-ghost btn-sm";
        wireTwoTap(delBtn, "حذف الطلب", "تأكيد الحذف؟", function () {
          apiFetch("/api/orders/" + encodeURIComponent(o.id), { method: "DELETE" })
            .then(function (r) { if (!r.ok) throw new Error(); })
            .then(function () {
              if (state.expandedOrder === o.id) state.expandedOrder = "";
              showToast("تم حذف الطلب", "ok");
              return loadOrders();
            })
            .catch(function (e) {
              if (e && e.message !== "unauthorized") showToast("تعذّر حذف الطلب", "err");
            });
        });

        acts.appendChild(saveBtn);
        acts.appendChild(delBtn);
        det.appendChild(acts);
        card.appendChild(det);
      }

      listWrap.appendChild(card);
    });
  }

  $("filterStatus").addEventListener("change", renderOrders);
  $("filterService").addEventListener("change", renderOrders);
  $("filterQuery").addEventListener("input", renderOrders);
  $("refreshOrdersBtn").addEventListener("click", function () {
    loadOrders().then(function () { showToast("تم تحديث الطلبات"); });
  });

  $("exportCsvBtn").addEventListener("click", function () {
    if (!state.orders.length) {
      showToast("لا توجد طلبات لتصديرها");
      return;
    }
    var headers = ["رقم الطلب", "التاريخ (توقيت الرياض)", "الحالة", "الخدمة", "الاسم", "وسيلة التواصل", "تاريخ الفعالية", "المدينة", "تفاصيل المشروع", "ملاحظة داخلية"];
    var esc = function (v) { return '"' + String(v || "").replace(/"/g, '""') + '"'; };
    var rows = [headers.map(esc).join(",")];
    state.orders.forEach(function (o) {
      rows.push([
        o.id, o.createdAtDisplay || o.createdAtIso, o.status, o.service,
        o.name, o.contact, o.eventDate, o.city, o.message, o.note,
      ].map(esc).join(","));
    });
    var blob = new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "tawatur-orders-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  });

  // ==================== TAB 2: CONTENT ====================
  function makeField(labelText, val, onChange, opts) {
    opts = opts || {};
    var wrap = document.createElement("div");
    wrap.className = "field";
    var lbl = document.createElement("label");
    lbl.textContent = labelText;
    var el;
    if (opts.type === "textarea") {
      el = document.createElement("textarea");
      el.rows = opts.rows || 3;
    } else if (opts.type === "select") {
      el = document.createElement("select");
      (opts.options || []).forEach(function (opt) {
        var o = document.createElement("option");
        o.value = opt.value;
        o.textContent = opt.label;
        if (opt.value === val) o.selected = true;
        el.appendChild(o);
      });
    } else {
      el = document.createElement("input");
      el.type = opts.type || "text";
    }
    if (opts.type !== "select") el.value = val || "";
    if (opts.placeholder) el.placeholder = opts.placeholder;
    if (opts.dir) el.dir = opts.dir;
    el.addEventListener(opts.type === "select" ? "change" : "input", function () { onChange(el.value); });
    wrap.appendChild(lbl);
    wrap.appendChild(el);
    return wrap;
  }

  function makeCard(title, extraBtn) {
    var card = document.createElement("div");
    card.className = "card";
    var head = document.createElement("div");
    head.className = "card-title";
    var sp = document.createElement("span");
    sp.textContent = title;
    head.appendChild(sp);
    if (extraBtn) head.appendChild(extraBtn);
    card.appendChild(head);
    return card;
  }

  function iconOptions() {
    return Object.keys(iconLabels).map(function (k) { return { value: k, label: iconLabels[k] }; });
  }

  function renderContentForm() {
    var wrap = $("contentFormWrap");
    wrap.textContent = "";
    var c = state.content;

    // 1. Hero
    var heroCard = makeCard("الواجهة الرئيسية");
    var hg = document.createElement("div");
    hg.className = "form-grid cols-2";
    hg.appendChild(makeField("اسم الشركة (عربي)", c.hero.brandName, function (v) { c.hero.brandName = v; }));
    hg.appendChild(makeField("اسم الشركة (إنجليزي)", c.hero.brandNameEn, function (v) { c.hero.brandNameEn = v; }, { dir: "ltr" }));
    hg.appendChild(makeField("السطر التعريفي تحت الشعار", c.hero.subtitle, function (v) { c.hero.subtitle = v; }));
    hg.appendChild(makeField("نص زر الهيدر", c.hero.headerCta, function (v) { c.hero.headerCta = v; }));
    hg.appendChild(makeField("نص الزر الرئيسي", c.hero.ctaPrimary, function (v) { c.hero.ctaPrimary = v; }));
    hg.appendChild(makeField("نص الزر الثانوي", c.hero.ctaSecondary, function (v) { c.hero.ctaSecondary = v; }));
    hg.appendChild(makeField("نص زر الشو ريل", c.hero.ctaReel, function (v) { c.hero.ctaReel = v; }));
    heroCard.appendChild(hg);
    wrap.appendChild(heroCard);

    // 2. Section Titles & Intros
    var secCard = makeCard("عناوين ومقدمات الأقسام");
    var sg = document.createElement("div");
    sg.className = "form-grid cols-2";
    sg.appendChild(makeField("عنوان قسم الخدمات", c.sections.servicesTitle, function (v) { c.sections.servicesTitle = v; }));
    sg.appendChild(makeField("مقدمة قسم الخدمات", c.sections.servicesIntro, function (v) { c.sections.servicesIntro = v; }));
    sg.appendChild(makeField("عنوان قسم الأعمال", c.sections.workTitle, function (v) { c.sections.workTitle = v; }));
    sg.appendChild(makeField("مقدمة قسم الأعمال", c.sections.workIntro, function (v) { c.sections.workIntro = v; }));
    sg.appendChild(makeField("عنوان قسم الكواليس", c.sections.btsTitle, function (v) { c.sections.btsTitle = v; }));
    sg.appendChild(makeField("مقدمة قسم الكواليس", c.sections.btsIntro, function (v) { c.sections.btsIntro = v; }));
    sg.appendChild(makeField("عنوان مراحل العمل", c.sections.processTitle, function (v) { c.sections.processTitle = v; }));
    sg.appendChild(makeField("مقدمة مراحل العمل (اختياري)", c.sections.processIntro, function (v) { c.sections.processIntro = v; }));
    sg.appendChild(makeField("عنوان قسم التواصل", c.sections.contactTitle, function (v) { c.sections.contactTitle = v; }));
    sg.appendChild(makeField("مقدمة قسم التواصل", c.sections.contactIntro, function (v) { c.sections.contactIntro = v; }));

    if (!c.join) c.join = Object.assign({}, utils.cloneDefaults().join);
    var joinCard = makeCard("قسم انضم إلينا");
    var jg = document.createElement("div");
    jg.className = "form-grid";
    jg.appendChild(makeField("عنوان قسم انضم إلينا", c.join.title, function (v) { c.join.title = v; }));
    jg.appendChild(makeField("الفقرة الأولى", c.join.text1, function (v) { c.join.text1 = v; }, { type: "textarea", rows: 3 }));
    jg.appendChild(makeField("الفقرة الثانية", c.join.text2, function (v) { c.join.text2 = v; }, { type: "textarea", rows: 3 }));
    jg.appendChild(makeField("رقم الواتساب الذي تصل عليه طلبات الانضمام", c.join.whatsapp, function (v) { c.join.whatsapp = v; }, { type: "tel", dir: "ltr", placeholder: "966568565622" }));
    joinCard.appendChild(jg);
    wrap.appendChild(joinCard);
    secCard.appendChild(sg);
    wrap.appendChild(secCard);

    // 3. Services
    var addSvcBtn = document.createElement("button");
    addSvcBtn.type = "button";
    addSvcBtn.className = "btn btn-ghost btn-xs";
    addSvcBtn.textContent = "+ إضافة خدمة";
    addSvcBtn.addEventListener("click", function () {
      c.services.push({
        id: "svc-" + Date.now().toString(36),
        title: "خدمة جديدة",
        description: "",
        items: [],
        icon: "camera",
        ctaLabel: "اطلب الخدمة",
        orderValue: "خدمة جديدة",
        image: "images/svc-video.webp",
        featured: false,
      });
      renderContentForm();
      renderMediaTab();
    });
    var svcCard = makeCard("الخدمات (" + c.services.length + ")", addSvcBtn);
    var svcStack = document.createElement("div");
    svcStack.className = "stack";
    c.services.forEach(function (sv, idx) {
      var item = document.createElement("div");
      item.className = "rep-item";
      var rh = document.createElement("div");
      rh.className = "rep-head";
      var lbl = document.createElement("strong");
      lbl.textContent = (idx + 1) + ". " + (sv.title || "خدمة");
      var btns = document.createElement("div");
      btns.className = "rep-btns";

      if (idx > 0) {
        var up = document.createElement("button");
        up.type = "button"; up.className = "btn btn-ghost btn-xs"; up.textContent = "↑";
        up.addEventListener("click", function () {
          var tmp = c.services[idx - 1]; c.services[idx - 1] = sv; c.services[idx] = tmp;
          renderContentForm(); renderMediaTab();
        });
        btns.appendChild(up);
      }
      if (idx < c.services.length - 1) {
        var dn = document.createElement("button");
        dn.type = "button"; dn.className = "btn btn-ghost btn-xs"; dn.textContent = "↓";
        dn.addEventListener("click", function () {
          var tmp = c.services[idx + 1]; c.services[idx + 1] = sv; c.services[idx] = tmp;
          renderContentForm(); renderMediaTab();
        });
        btns.appendChild(dn);
      }
      var del = document.createElement("button");
      del.type = "button"; del.className = "btn btn-danger-ghost btn-xs";
      wireTwoTap(del, "حذف", "تأكيد؟", function () {
        c.services.splice(idx, 1);
        renderContentForm(); renderMediaTab();
      });
      btns.appendChild(del);
      rh.appendChild(lbl);
      rh.appendChild(btns);
      item.appendChild(rh);

      var g = document.createElement("div");
      g.className = "form-grid cols-2";
      g.appendChild(makeField("عنوان الخدمة", sv.title, function (v) { sv.title = v; lbl.textContent = (idx + 1) + ". " + v; }));
      g.appendChild(makeField("الأيقونة", sv.icon || "camera", function (v) { sv.icon = v; }, { type: "select", options: iconOptions() }));
      g.appendChild(makeField("نص زر الطلب", sv.ctaLabel, function (v) { sv.ctaLabel = v; }));
      g.appendChild(makeField("اسم الخدمة في نموذج الطلب", sv.orderValue, function (v) { sv.orderValue = v; }));
      item.appendChild(g);
      item.appendChild(makeField("وصف الخدمة", sv.description, function (v) { sv.description = v; }, { type: "textarea", rows: 2 }));
      item.appendChild(makeField("العناصر المشمولة (سطر لكل عنصر، اختياري)", (sv.items || []).join("\n"), function (v) {
        sv.items = v.split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
      }, { type: "textarea", rows: 2, placeholder: "مثال:\nتصوير بكاميرتين 4K\nتسليم فيلم ملخص خلال 48 ساعة" }));
      svcStack.appendChild(item);
    });
    svcCard.appendChild(svcStack);
    wrap.appendChild(svcCard);

    // 4. About, BTS & Capabilities
    var addCapBtn = document.createElement("button");
    addCapBtn.type = "button";
    addCapBtn.className = "btn btn-ghost btn-xs";
    addCapBtn.textContent = "+ إضافة إمكانية";
    addCapBtn.addEventListener("click", function () {
      c.bts.capabilities.push({ icon: "camera", label: "إمكانية جديدة" });
      renderContentForm();
    });
    var btsCard = makeCard("عن الشركة والكواليس والإمكانات", addCapBtn);
    var btsStack = document.createElement("div");
    btsStack.className = "stack";
    btsStack.appendChild(makeField("نص تعريفي إضافي (اختياري)", c.bts.aboutText, function (v) { c.bts.aboutText = v; }, { type: "textarea", rows: 2 }));

    var galGrid = document.createElement("div");
    galGrid.className = "form-grid cols-2";
    c.bts.gallery.forEach(function (g, i) {
      galGrid.appendChild(makeField("عنوان صورة الكواليس " + (i + 1), g.caption, function (v) { g.caption = v; }));
    });
    btsStack.appendChild(galGrid);

    c.bts.capabilities.forEach(function (cap, idx) {
      var item = document.createElement("div");
      item.className = "rep-item";
      var g = document.createElement("div");
      g.className = "form-grid cols-2";
      g.appendChild(makeField("الإمكانية " + (idx + 1), cap.label, function (v) { cap.label = v; }));
      g.appendChild(makeField("الأيقونة", cap.icon || "camera", function (v) { cap.icon = v; }, { type: "select", options: iconOptions() }));
      item.appendChild(g);
      var bRow = document.createElement("div");
      bRow.className = "rep-btns";
      if (idx > 0) {
        var up = document.createElement("button"); up.type = "button"; up.className = "btn btn-ghost btn-xs"; up.textContent = "↑";
        up.addEventListener("click", function () { var t = c.bts.capabilities[idx - 1]; c.bts.capabilities[idx - 1] = cap; c.bts.capabilities[idx] = t; renderContentForm(); });
        bRow.appendChild(up);
      }
      if (idx < c.bts.capabilities.length - 1) {
        var dn = document.createElement("button"); dn.type = "button"; dn.className = "btn btn-ghost btn-xs"; dn.textContent = "↓";
        dn.addEventListener("click", function () { var t = c.bts.capabilities[idx + 1]; c.bts.capabilities[idx + 1] = cap; c.bts.capabilities[idx] = t; renderContentForm(); });
        bRow.appendChild(dn);
      }
      var del = document.createElement("button"); del.type = "button"; del.className = "btn btn-danger-ghost btn-xs";
      wireTwoTap(del, "حذف", "تأكيد؟", function () { c.bts.capabilities.splice(idx, 1); renderContentForm(); });
      bRow.appendChild(del);
      item.appendChild(bRow);
      btsStack.appendChild(item);
    });
    btsCard.appendChild(btsStack);
    wrap.appendChild(btsCard);

    // 5. Work Steps
    var addStepBtn = document.createElement("button");
    addStepBtn.type = "button";
    addStepBtn.className = "btn btn-ghost btn-xs";
    addStepBtn.textContent = "+ إضافة مرحلة";
    addStepBtn.addEventListener("click", function () {
      c.steps.push({ title: "مرحلة جديدة", description: "" });
      renderContentForm();
    });
    var stepsCard = makeCard("مراحل العمل (" + c.steps.length + ")", addStepBtn);
    var stepsStack = document.createElement("div");
    stepsStack.className = "stack";
    c.steps.forEach(function (st, idx) {
      var item = document.createElement("div");
      item.className = "rep-item";
      var rh = document.createElement("div");
      rh.className = "rep-head";
      var lbl = document.createElement("strong");
      lbl.textContent = "المرحلة " + String(idx + 1).padStart(2, "0");
      var btns = document.createElement("div");
      btns.className = "rep-btns";
      if (idx > 0) {
        var up = document.createElement("button"); up.type = "button"; up.className = "btn btn-ghost btn-xs"; up.textContent = "↑";
        up.addEventListener("click", function () { var t = c.steps[idx - 1]; c.steps[idx - 1] = st; c.steps[idx] = t; renderContentForm(); });
        btns.appendChild(up);
      }
      if (idx < c.steps.length - 1) {
        var dn = document.createElement("button"); dn.type = "button"; dn.className = "btn btn-ghost btn-xs"; dn.textContent = "↓";
        dn.addEventListener("click", function () { var t = c.steps[idx + 1]; c.steps[idx + 1] = st; c.steps[idx] = t; renderContentForm(); });
        btns.appendChild(dn);
      }
      var del = document.createElement("button"); del.type = "button"; del.className = "btn btn-danger-ghost btn-xs";
      wireTwoTap(del, "حذف", "تأكيد؟", function () { c.steps.splice(idx, 1); renderContentForm(); });
      btns.appendChild(del);
      rh.appendChild(lbl); rh.appendChild(btns);
      item.appendChild(rh);
      var g = document.createElement("div");
      g.className = "form-grid cols-2";
      g.appendChild(makeField("العنوان", st.title, function (v) { st.title = v; }));
      g.appendChild(makeField("الوصف", st.description, function (v) { st.description = v; }));
      item.appendChild(g);
      stepsStack.appendChild(item);
    });
    stepsCard.appendChild(stepsStack);
    wrap.appendChild(stepsCard);

    // 6. Contact & Social
    var contactCard = makeCard("بيانات التواصل وحسابات التواصل الاجتماعي");
    var cHint = document.createElement("p");
    cHint.className = "hint";
    cHint.style.margin = "0 0 12px";
    cHint.textContent = "الحقول الفارغة تُخفى تلقائياً في الموقع العام، وتختفي عبارة «يُضاف لاحقاً» بمجرد تعبئة أي بيان.";
    contactCard.appendChild(cHint);
    var cg = document.createElement("div");
    cg.className = "form-grid cols-2";
    cg.appendChild(makeField("رقم الجوال", c.contact.phone, function (v) { c.contact.phone = v; }, { type: "tel", dir: "ltr", placeholder: "+966 5X XXX XXXX" }));
    cg.appendChild(makeField("واتساب", c.contact.whatsapp, function (v) { c.contact.whatsapp = v; }, { type: "tel", dir: "ltr", placeholder: "+966 5X XXX XXXX" }));
    cg.appendChild(makeField("البريد الإلكتروني", c.contact.email, function (v) { c.contact.email = v; }, { type: "email", dir: "ltr", placeholder: "info@example.com" }));
    if (!c.join) c.join = Object.assign({}, utils.cloneDefaults().join);
    cg.appendChild(makeField("واتساب طلبات الانضمام (انضم إلينا)", c.join.whatsapp, function (v) { c.join.whatsapp = v; }, { type: "tel", dir: "ltr", placeholder: "966568565622" }));
    cg.appendChild(makeField("العنوان", c.contact.address, function (v) { c.contact.address = v; }, { placeholder: "الرياض، المملكة العربية السعودية" }));
    Object.keys(socialLabels).forEach(function (k) {
      cg.appendChild(makeField("رابط " + socialLabels[k], c.contact.social[k], function (v) { c.contact.social[k] = v; }, { type: "url", dir: "ltr", placeholder: "https://..." }));
    });
    contactCard.appendChild(cg);
    wrap.appendChild(contactCard);

    // 7. Footer & SEO
    var fCard = makeCard("التذييل وإعدادات SEO");
    var fg = document.createElement("div");
    fg.className = "form-grid cols-2";
    fg.appendChild(makeField("نص التذييل", c.footer.tagline, function (v) { c.footer.tagline = v; }));
    fg.appendChild(makeField("نص الحقوق (اختياري)", c.footer.copyright, function (v) { c.footer.copyright = v; }, { placeholder: "© 2026 تواتُر للإنتاج الإعلامي. جميع الحقوق محفوظة." }));
    fg.appendChild(makeField("عنوان الصفحة في محركات البحث (SEO Title)", c.seo.title, function (v) { c.seo.title = v; }));
    fg.appendChild(makeField("وصف الصفحة (SEO Description)", c.seo.description, function (v) { c.seo.description = v; }, { type: "textarea", rows: 2 }));
    fCard.appendChild(fg);
    wrap.appendChild(fCard);
  }

  $("saveContentBtn").addEventListener("click", function () {
    var btn = $("saveContentBtn");
    btn.disabled = true;
    btn.textContent = "جارٍ الحفظ…";
    saveContentToServer("تم حفظ التعديلات وتحديث الموقع")
      .catch(function () {})
      .finally(function () {
        btn.disabled = false;
        btn.textContent = "حفظ التعديلات";
      });
  });

  // ==================== TAB 3: MEDIA ====================
  function currentSlotUrl(slot, fallback) {
    if (state.media[slot] && state.media[slot].url) {
      return state.media[slot].url + (state.media[slot].v ? "?v=" + state.media[slot].v : "");
    }
    return fallback;
  }

  function buildMediaCard(cfg) {
    var card = document.createElement("div");
    card.className = "media-card";

    var prev = document.createElement("div");
    prev.className = "media-preview" + (cfg.dark ? " dark-bg" : "") + (cfg.cover ? " cover" : "");
    var url = currentSlotUrl(cfg.slot, cfg.fallback);
    if (cfg.kind === "video") {
      var v = document.createElement("video");
      v.src = url;
      v.controls = true;
      v.muted = true;
      v.playsInline = true;
      v.preload = "metadata";
      prev.appendChild(v);
    } else {
      var img = document.createElement("img");
      img.src = url;
      img.alt = cfg.label;
      prev.appendChild(img);
    }
    card.appendChild(prev);

    var lbl = document.createElement("div");
    lbl.className = "media-label";
    lbl.textContent = cfg.label;
    card.appendChild(lbl);

    var sub = document.createElement("div");
    sub.className = "media-sub";
    sub.textContent = state.media[cfg.slot]
      ? "مُحدّث من لوحة الإدارة (" + cfg.limitNote + ")"
      : "الملف الافتراضي (" + cfg.limitNote + ")";
    card.appendChild(sub);

    var progWrap = document.createElement("div");
    progWrap.className = "progress-wrap hidden";
    var progBar = document.createElement("div");
    progBar.className = "progress-bar";
    progWrap.appendChild(progBar);
    card.appendChild(progWrap);

    var acts = document.createElement("div");
    acts.className = "media-actions";

    var pickLbl = document.createElement("label");
    pickLbl.className = "btn btn-primary btn-xs file-label";
    pickLbl.textContent = "استبدال من الاستوديو";
    var inp = document.createElement("input");
    inp.type = "file";
    inp.accept = cfg.kind === "video" ? "video/mp4,video/webm,video/quicktime,video/*" : "image/*";
    inp.addEventListener("change", function () {
      var file = inp.files && inp.files[0];
      if (!file) return;
      progWrap.classList.remove("hidden");
      progBar.style.width = "10%";
      pickLbl.style.pointerEvents = "none";
      uploadMediaFile(file, cfg.slot, function (pct) { progBar.style.width = pct + "%"; })
        .then(function () {
          showToast("تم رفع وتحديث: " + cfg.label, "ok");
          renderMediaTab();
        })
        .catch(function (err) {
          showToast(err && err.message ? err.message : "فشل رفع الملف", "err");
          progWrap.classList.add("hidden");
          pickLbl.style.pointerEvents = "";
        });
    });
    pickLbl.appendChild(inp);
    acts.appendChild(pickLbl);

    if (state.media[cfg.slot]) {
      var rev = document.createElement("button");
      rev.type = "button";
      rev.className = "btn btn-danger-ghost btn-xs";
      wireTwoTap(rev, "استعادة الافتراضي", "تأكيد؟", function () {
        apiFetch("/api/media/slot/" + encodeURIComponent(cfg.slot), { method: "DELETE" })
          .then(function (r) { if (!r.ok) throw new Error(); })
          .then(function () {
            delete state.media[cfg.slot];
            showToast("تمت استعادة الملف الافتراضي", "ok");
            renderMediaTab();
          })
          .catch(function () { showToast("تعذّرت الاستعادة", "err"); });
      });
      acts.appendChild(rev);
    }

    card.appendChild(acts);
    return card;
  }

  function renderMediaTab() {
    var wrap = $("mediaWrap");
    wrap.textContent = "";

    var groups = [
      {
        title: "الشعارات والأيقونة",
        items: [
          { slot: "logo-ar", label: "الشعار العربي الرئيسي (الواجهة)", kind: "image", fallback: "/brand/logo-ar.png", limitNote: "حتى 10 ميجا" },
          { slot: "logo-ar-horizontal", label: "الشعار الأفقي (أعلى الصفحة)", kind: "image", fallback: "/brand/logo-ar-horizontal.png", limitNote: "حتى 10 ميجا" },
          { slot: "logo-ar-light", label: "الشعار العربي الفاتح (التذييل)", kind: "image", fallback: "/brand/logo-ar-light.png", dark: true, limitNote: "حتى 10 ميجا" },
          { slot: "logo-en-light", label: "الشعار الإنجليزي الفاتح (التذييل)", kind: "image", fallback: "/brand/logo-en-light.png", dark: true, limitNote: "حتى 10 ميجا" },
          { slot: "logo-icon", label: "أيقونة الموقع (Favicon)", kind: "image", fallback: "/brand/logo-icon.png", limitNote: "حتى 10 ميجا" },
        ],
      },
      {
        title: "الشو ريل",
        items: [
          { slot: "showreel-video", label: "فيديو الشو ريل الرئيسي", kind: "video", fallback: "/media/showreel.mp4", cover: true, limitNote: "حتى 100 ميجا" },
          { slot: "showreel-poster", label: "صورة غلاف الشو ريل (Poster)", kind: "image", fallback: "/media/showreel-poster.webp", cover: true, limitNote: "حتى 10 ميجا" },
        ],
      },
      {
        title: "صور بطاقات الخدمات",
        items: state.content.services.map(function (sv, i) {
          return {
            slot: "svc-" + i,
            label: "صورة: " + (sv.title || "خدمة " + (i + 1)),
            kind: "image",
            fallback: "/" + (sv.image || "images/svc-events.webp").replace(/^\//, ""),
            cover: true,
            limitNote: "حتى 10 ميجا",
          };
        }),
      },
      {
        title: "صور الكواليس والمعدات",
        items: state.content.bts.gallery.map(function (g, i) {
          return {
            slot: "bts-" + i,
            label: "كواليس: " + (g.caption || "صورة " + (i + 1)),
            kind: "image",
            fallback: "/" + (g.image || "images/bts-crew.webp").replace(/^\//, ""),
            cover: true,
            limitNote: "حتى 10 ميجا",
          };
        }),
      },
    ];

    groups.forEach(function (grp) {
      var card = makeCard(grp.title);
      var grid = document.createElement("div");
      grid.className = "media-grid";
      grp.items.forEach(function (it) { grid.appendChild(buildMediaCard(it)); });
      card.appendChild(grid);
      wrap.appendChild(card);
    });
  }

  // ==================== TAB 4: WORK (PORTFOLIO) ====================
  function renderWorkTab() {
    var works = state.content.work || [];
    var hasSamples = works.some(function (w) { return w.isSample; });
    var delSamplesBtn = $("deleteSamplesBtn");
    delSamplesBtn.classList.toggle("hidden", !hasSamples);

    renderWorkEditor();

    var list = $("workList");
    list.textContent = "";

    if (works.length === 0) {
      var empty = document.createElement("div");
      empty.className = "empty-box";
      empty.textContent = "لا توجد أعمال حالياً. اضغط «+ إضافة عمل» لإضافة أول عمل.";
      list.appendChild(empty);
      return;
    }

    works.forEach(function (w, idx) {
      var card = document.createElement("article");
      card.className = "work-admin-card";

      var thumb = document.createElement("div");
      thumb.className = "work-admin-thumb";
      var img = document.createElement("img");
      img.src = w.thumb ? (w.thumb.startsWith("/") || w.thumb.startsWith("http") ? w.thumb : "/" + w.thumb) : "/images/work-video-1.webp";
      img.alt = w.title;
      thumb.appendChild(img);
      card.appendChild(thumb);

      var body = document.createElement("div");
      body.className = "work-admin-body";

      var h3 = document.createElement("h3");
      h3.style.fontSize = "15px";
      h3.textContent = w.title;
      body.appendChild(h3);

      var badges = document.createElement("div");
      badges.className = "work-badges";
      var catB = document.createElement("span");
      catB.className = "pill pill-svc";
      catB.textContent = catLabels[w.category] || w.category;
      badges.appendChild(catB);

      if (w.isSample) {
        var smp = document.createElement("span");
        smp.className = "pill pill-progress";
        smp.textContent = "نموذج مؤقت";
        badges.appendChild(smp);
      }
      if (w.videoUrl) {
        var vidB = document.createElement("span");
        vidB.className = "pill pill-done";
        vidB.textContent = w.videoUrl.indexOf("/api/media/") === 0 ? "فيديو مرفوع" : "رابط فيديو";
        badges.appendChild(vidB);
      }
      body.appendChild(badges);

      var btns = document.createElement("div");
      btns.className = "rep-btns";

      if (idx > 0) {
        var up = document.createElement("button");
        up.type = "button"; up.className = "btn btn-ghost btn-xs"; up.textContent = "↑";
        up.addEventListener("click", function () {
          var t = works[idx - 1]; works[idx - 1] = w; works[idx] = t;
          saveContentToServer("تم تحديث ترتيب الأعمال").then(renderWorkTab).catch(function () {});
        });
        btns.appendChild(up);
      }
      if (idx < works.length - 1) {
        var dn = document.createElement("button");
        dn.type = "button"; dn.className = "btn btn-ghost btn-xs"; dn.textContent = "↓";
        dn.addEventListener("click", function () {
          var t = works[idx + 1]; works[idx + 1] = w; works[idx] = t;
          saveContentToServer("تم تحديث ترتيب الأعمال").then(renderWorkTab).catch(function () {});
        });
        btns.appendChild(dn);
      }

      var edit = document.createElement("button");
      edit.type = "button"; edit.className = "btn btn-ghost btn-xs"; edit.textContent = "تعديل";
      edit.addEventListener("click", function () {
        state.editingWorkIdx = idx;
        renderWorkEditor();
        $("workEditorWrap").scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
      btns.appendChild(edit);

      var del = document.createElement("button");
      del.type = "button"; del.className = "btn btn-danger-ghost btn-xs";
      wireTwoTap(del, "حذف", "تأكيد الحذف؟", function () {
        works.splice(idx, 1);
        if (state.editingWorkIdx === idx) state.editingWorkIdx = null;
        saveContentToServer("تم حذف العمل").then(renderWorkTab).catch(function () {});
      });
      btns.appendChild(del);

      body.appendChild(btns);
      card.appendChild(body);
      list.appendChild(card);
    });
  }

  function renderWorkEditor() {
    var wrap = $("workEditorWrap");
    wrap.textContent = "";
    if (state.editingWorkIdx === null) {
      wrap.classList.add("hidden");
      return;
    }
    wrap.classList.remove("hidden");
    var isNew = state.editingWorkIdx === -1;
    var existing = isNew ? null : state.content.work[state.editingWorkIdx];
    var draft = existing
      ? Object.assign({}, existing)
      : { id: "work-" + Date.now().toString(36), title: "", category: "events", thumb: "", videoUrl: "", isSample: false };

    var card = makeCard(isNew ? "إضافة عمل جديد" : "تعديل العمل");
    card.style.marginBottom = "16px";
    var form = document.createElement("div");
    form.className = "stack";

    var g = document.createElement("div");
    g.className = "form-grid cols-2";
    g.appendChild(makeField("عنوان العمل", draft.title, function (v) { draft.title = v; }, { placeholder: "مثال: تغطية مؤتمر التقنية" }));
    g.appendChild(makeField("التصنيف", draft.category, function (v) { draft.category = v; }, {
      type: "select",
      options: [
        { value: "events", label: "مؤتمرات وفعاليات" },
        { value: "podcast", label: "بودكاست" },
        { value: "video", label: "تصوير فيديو" },
      ],
    }));
    form.appendChild(g);

    form.appendChild(makeField("وصف العمل (اختياري)", draft.description || "", function (v) {
      if (v) draft.description = v.slice(0, 600);
      else delete draft.description;
    }, { type: "textarea", rows: 3 }));

    // Thumbnail uploader
    var thumbRow = document.createElement("div");
    thumbRow.className = "field";
    var thumbLbl = document.createElement("label");
    thumbLbl.textContent = "الصورة المصغّرة للعمل";
    thumbRow.appendChild(thumbLbl);
    var thumbAct = document.createElement("div");
    thumbAct.className = "media-actions";
    var thumbPick = document.createElement("label");
    thumbPick.className = "btn btn-ghost btn-xs file-label";
    thumbPick.textContent = "رفع صورة من الاستوديو";
    var thumbInp = document.createElement("input");
    thumbInp.type = "file";
    thumbInp.accept = "image/*";
    var thumbStatus = document.createElement("span");
    thumbStatus.className = "hint";
    thumbStatus.textContent = draft.thumb ? "تم اختيار صورة" : "لم تُرفع صورة بعد";
    thumbInp.addEventListener("change", function () {
      var f = thumbInp.files && thumbInp.files[0];
      if (!f) return;
      thumbStatus.textContent = "جارٍ رفع الصورة…";
      uploadMediaFile(f, "free", function (pct) { thumbStatus.textContent = "رفع الصورة " + pct + "%"; })
        .then(function (res) {
          draft.thumb = res.url;
          thumbStatus.textContent = "تم رفع الصورة بنجاح ✓";
        })
        .catch(function (err) {
          thumbStatus.textContent = err.message || "فشل الرفع";
        });
    });
    thumbPick.appendChild(thumbInp);
    thumbAct.appendChild(thumbPick);
    thumbAct.appendChild(thumbStatus);
    thumbRow.appendChild(thumbAct);
    form.appendChild(thumbRow);

    // Video URL or file upload
    var vidInputField = makeField("رابط فيديو (YouTube أو Vimeo) أو ارفع ملف فيديو أدناه", draft.videoUrl, function (v) { draft.videoUrl = v; }, { type: "url", dir: "ltr", placeholder: "https://youtu.be/... أو https://vimeo.com/..." });
    form.appendChild(vidInputField);

    var vidRow = document.createElement("div");
    vidRow.className = "media-actions";
    var vidPick = document.createElement("label");
    vidPick.className = "btn btn-ghost btn-xs file-label";
    vidPick.textContent = "رفع ملف فيديو (حتى 100 ميجا)";
    var vidInp = document.createElement("input");
    vidInp.type = "file";
    vidInp.accept = "video/mp4,video/webm,video/quicktime,video/*";
    var vidStatus = document.createElement("span");
    vidStatus.className = "hint";
    vidInp.addEventListener("change", function () {
      var f = vidInp.files && vidInp.files[0];
      if (!f) return;
      vidStatus.textContent = "جارٍ رفع الفيديو…";
      uploadMediaFile(f, "free", function (pct) { vidStatus.textContent = "رفع الفيديو " + pct + "%"; })
        .then(function (res) {
          draft.videoUrl = res.url;
          var inputEl = vidInputField.querySelector("input");
          if (inputEl) inputEl.value = res.url;
          vidStatus.textContent = "تم رفع الفيديو بنجاح ✓";
        })
        .catch(function (err) {
          vidStatus.textContent = err.message || "فشل رفع الفيديو";
        });
    });
    vidPick.appendChild(vidInp);
    vidRow.appendChild(vidPick);
    vidRow.appendChild(vidStatus);
    form.appendChild(vidRow);

    var actRow = document.createElement("div");
    actRow.className = "head-btns";
    var saveW = document.createElement("button");
    saveW.type = "button";
    saveW.className = "btn btn-primary btn-sm";
    saveW.textContent = isNew ? "إضافة ونشر العمل" : "حفظ التعديل";
    saveW.addEventListener("click", function () {
      if (!draft.title.trim()) { showToast("يرجى كتابة عنوان العمل", "err"); return; }
      draft.isSample = false; // Real item: remove «نموذج مؤقت»
      if (!draft.thumb) draft.thumb = "images/work-video-1.webp";
      saveW.disabled = true;
      if (isNew) state.content.work.unshift(draft);
      else state.content.work[state.editingWorkIdx] = draft;
      saveContentToServer(isNew ? "تمت إضافة العمل ونشره" : "تم حفظ تعديل العمل")
        .then(function () {
          state.editingWorkIdx = null;
          renderWorkTab();
        })
        .catch(function () { saveW.disabled = false; });
    });

    var cancelW = document.createElement("button");
    cancelW.type = "button";
    cancelW.className = "btn btn-ghost btn-sm";
    cancelW.textContent = "إلغاء";
    cancelW.addEventListener("click", function () {
      state.editingWorkIdx = null;
      renderWorkEditor();
    });

    actRow.appendChild(saveW);
    actRow.appendChild(cancelW);
    form.appendChild(actRow);
    card.appendChild(form);
    wrap.appendChild(card);
  }

  $("addWorkBtn").addEventListener("click", function () {
    state.editingWorkIdx = -1;
    renderWorkEditor();
  });

  wireTwoTap($("deleteSamplesBtn"), "حذف النماذج المؤقتة", "تأكيد حذف كل النماذج؟", function () {
    state.content.work = (state.content.work || []).filter(function (w) { return !w.isSample; });
    saveContentToServer("تم حذف جميع النماذج المؤقتة")
      .then(function () {
        $("deleteSamplesBtn").disabled = false;
        renderWorkTab();
      })
      .catch(function () { $("deleteSamplesBtn").disabled = false; });
  });


  // ==================== TAB: APPLICANTS ====================
  var APP_STATUSES = ["جديد", "قيد المراجعة", "مقبول", "غير مناسب"];

  function loadApplicants() {
    return apiFetch("/api/applications")
      .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
      .then(function (data) {
        state.applicants = Array.isArray(data.applications) ? data.applications : [];
        state.applicantCounts = data.counts || {};
        renderApplicants();
      })
      .catch(function (e) {
        if (e && e.message !== "unauthorized") showToast("تعذّر تحميل المتقدمين", "err");
      });
  }

  function appStatusPill(st) {
    if (st === "جديد") return "pill pill-new";
    if (st === "قيد المراجعة") return "pill pill-progress";
    if (st === "مقبول") return "pill pill-done";
    if (st === "غير مناسب") return "pill pill-cancel";
    return "pill";
  }

  function trackLabel(a) {
    return a.track === "أخرى" && a.trackOther ? "أخرى: " + a.trackOther : (a.track || "");
  }

  function fmtBytes(b) {
    b = Number(b) || 0;
    if (b >= 1048576) return (b / 1048576).toFixed(1) + " م.ب";
    return Math.max(1, Math.round(b / 1024)) + " ك.ب";
  }

  function fileLink(label, f) {
    var a = document.createElement("a");
    a.className = "btn btn-ghost btn-sm";
    a.href = f.url;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = label + ": " + f.name + " (" + fmtBytes(f.size) + ")";
    return a;
  }

  function renderApplicants() {
    var badge = $("applicantsNewBadge");
    var newCount = state.applicantCounts["جديد"] || 0;
    badge.textContent = String(newCount);
    badge.classList.toggle("hidden", newCount === 0);

    var statsWrap = $("applicantStats");
    statsWrap.textContent = "";
    var activeStatus = $("applicantFilterStatus").value;
    [{ key: "all", label: "الكل" }].concat(APP_STATUSES.map(function (s) { return { key: s, label: s }; })).forEach(function (item) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "stat-card" + (activeStatus === item.key ? " active" : "");
      var n = document.createElement("div");
      n.className = "stat-num";
      n.textContent = String(state.applicantCounts[item.key] || 0);
      var l = document.createElement("div");
      l.className = "stat-lbl";
      l.textContent = item.label;
      btn.appendChild(n);
      btn.appendChild(l);
      btn.addEventListener("click", function () {
        $("applicantFilterStatus").value = item.key;
        renderApplicants();
      });
      statsWrap.appendChild(btn);
    });

    var fStatus = $("applicantFilterStatus").value;
    var fQuery = ($("applicantFilterQuery").value || "").trim().toLowerCase();
    var filtered = state.applicants.filter(function (a) {
      if (fStatus !== "all" && a.status !== fStatus) return false;
      if (fQuery) {
        var hay = (a.name + " " + trackLabel(a) + " " + a.phone + " " + a.id).toLowerCase();
        if (hay.indexOf(fQuery) === -1) return false;
      }
      return true;
    });

    var listWrap = $("applicantsList");
    listWrap.textContent = "";
    if (!filtered.length) {
      var empty = document.createElement("div");
      empty.className = "empty-box";
      empty.textContent = state.applicants.length ? "لا يوجد متقدمون مطابقون للتصفية." : "لا توجد طلبات انضمام حتى الآن.";
      listWrap.appendChild(empty);
      return;
    }

    filtered.forEach(function (a) {
      var card = document.createElement("article");
      card.className = "order-card applicant-card";
      card.dataset.id = a.id;

      var sum = document.createElement("button");
      sum.type = "button";
      sum.className = "order-summary";
      sum.setAttribute("aria-expanded", String(state.expandedApplicant === a.id));
      var top = document.createElement("div");
      top.className = "order-top";
      var nm = document.createElement("span");
      nm.className = "order-name";
      nm.textContent = a.name;
      var pills = document.createElement("div");
      pills.style.display = "flex";
      pills.style.gap = "6px";
      pills.style.flexWrap = "wrap";
      var tp = document.createElement("span");
      tp.className = "pill pill-svc";
      tp.textContent = trackLabel(a);
      var sp = document.createElement("span");
      sp.className = appStatusPill(a.status);
      sp.textContent = a.status;
      pills.appendChild(tp);
      pills.appendChild(sp);
      top.appendChild(nm);
      top.appendChild(pills);
      var meta = document.createElement("div");
      meta.className = "order-meta";
      [a.phone, a.createdAtDisplay || a.createdAtIso || "", a.id].forEach(function (t, i) {
        var s = document.createElement("span");
        if (i === 0) s.dir = "ltr";
        if (i === 2) s.className = "order-id";
        s.textContent = t;
        meta.appendChild(s);
      });
      sum.appendChild(top);
      sum.appendChild(meta);
      sum.addEventListener("click", function () {
        state.expandedApplicant = state.expandedApplicant === a.id ? "" : a.id;
        renderApplicants();
      });
      card.appendChild(sum);

      if (state.expandedApplicant === a.id) {
        var det = document.createElement("div");
        det.className = "order-detail";

        var dl = document.createElement("dl");
        dl.className = "applicant-details";
        function row(label, valueNode) {
          var d = document.createElement("div");
          var dt = document.createElement("dt");
          dt.textContent = label;
          var dd = document.createElement("dd");
          if (typeof valueNode === "string") dd.textContent = valueNode;
          else dd.appendChild(valueNode);
          d.appendChild(dt);
          d.appendChild(dd);
          dl.appendChild(d);
        }
        row("الاسم", a.name);
        row("المسار", trackLabel(a));
        var phoneWrap = document.createElement("div");
        phoneWrap.className = "quick-links";
        var ph = document.createElement("span");
        ph.dir = "ltr";
        ph.textContent = a.phone;
        phoneWrap.appendChild(ph);
        var digits = String(a.phone || "").replace(/\D/g, "");
        var call = document.createElement("a");
        call.className = "btn btn-ghost btn-sm";
        call.href = "tel:+" + digits;
        call.textContent = "اتصال";
        var wa = document.createElement("a");
        wa.className = "btn btn-ghost btn-sm";
        wa.href = "https://wa.me/" + digits;
        wa.target = "_blank";
        wa.rel = "noopener";
        wa.textContent = "واتساب";
        phoneWrap.appendChild(call);
        phoneWrap.appendChild(wa);
        row("الرقم", phoneWrap);
        if (a.portfolio) {
          var pl = document.createElement("a");
          pl.href = a.portfolio;
          pl.target = "_blank";
          pl.rel = "noopener noreferrer";
          pl.dir = "ltr";
          pl.textContent = a.portfolio;
          row("رابط الأعمال", pl);
        } else {
          row("رابط الأعمال", "لم يُرفق");
        }
        var filesWrap = document.createElement("div");
        filesWrap.className = "quick-links";
        if (a.cv) filesWrap.appendChild(fileLink("السيرة الذاتية", a.cv));
        (a.works || []).forEach(function (w, i) { filesWrap.appendChild(fileLink("عمل " + (i + 1), w)); });
        if (!a.cv && !(a.works || []).length) filesWrap.textContent = "لا توجد ملفات مرفقة";
        row("الملفات", filesWrap);
        row("تاريخ التقديم", a.createdAtDisplay || a.createdAtIso || "");
        det.appendChild(dl);

        var stWrap = document.createElement("div");
        stWrap.className = "field";
        var stLbl = document.createElement("label");
        stLbl.textContent = "الحالة";
        var stSel = document.createElement("select");
        APP_STATUSES.forEach(function (st) {
          var o = document.createElement("option");
          o.value = st;
          o.textContent = st;
          if (st === a.status) o.selected = true;
          stSel.appendChild(o);
        });
        stWrap.appendChild(stLbl);
        stWrap.appendChild(stSel);
        det.appendChild(stWrap);

        var noteWrap = document.createElement("div");
        noteWrap.className = "field";
        var nLbl = document.createElement("label");
        nLbl.textContent = "ملاحظة داخلية (لا تظهر للمتقدم)";
        var note = document.createElement("textarea");
        note.rows = 2;
        note.value = a.note || "";
        noteWrap.appendChild(nLbl);
        noteWrap.appendChild(note);
        det.appendChild(noteWrap);

        var acts = document.createElement("div");
        acts.className = "detail-actions";
        var saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "btn btn-primary btn-sm";
        saveBtn.textContent = "حفظ";
        saveBtn.addEventListener("click", function () {
          saveBtn.disabled = true;
          apiFetch("/api/applications/" + encodeURIComponent(a.id), {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: stSel.value, note: note.value }),
          })
            .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
            .then(function () { showToast("تم حفظ التحديث"); return loadApplicants(); })
            .catch(function (e) { if (e && e.message !== "unauthorized") showToast("تعذّر الحفظ", "err"); })
            .finally(function () { saveBtn.disabled = false; });
        });
        var delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn btn-danger-ghost btn-sm";
        wireTwoTap(delBtn, "حذف الطلب", "تأكيد الحذف مع الملفات؟", function () {
          apiFetch("/api/applications/" + encodeURIComponent(a.id), { method: "DELETE" })
            .then(function (r) { if (!r.ok) throw new Error(); })
            .then(function () { showToast("تم حذف الطلب وملفاته"); return loadApplicants(); })
            .catch(function (e) { if (e && e.message !== "unauthorized") showToast("تعذّر الحذف", "err"); });
        });
        acts.appendChild(saveBtn);
        acts.appendChild(delBtn);
        det.appendChild(acts);
        card.appendChild(det);
      }
      listWrap.appendChild(card);
    });
  }

  $("applicantFilterStatus").addEventListener("change", renderApplicants);
  $("applicantFilterQuery").addEventListener("input", renderApplicants);
  $("refreshApplicantsBtn").addEventListener("click", function () {
    loadApplicants().then(function () { showToast("تم تحديث المتقدمين"); });
  });
  $("exportApplicantsBtn").addEventListener("click", function () {
    if (!state.applicants.length) {
      showToast("لا يوجد متقدمون لتصديرهم");
      return;
    }
    var headers = ["رقم الطلب", "التاريخ (توقيت الرياض)", "الحالة", "الاسم", "المسار", "الرقم", "رابط الأعمال", "السيرة الذاتية", "الأعمال المرفوعة", "ملاحظة داخلية"];
    var esc = function (v) { return '"' + String(v || "").replace(/"/g, '""') + '"'; };
    var rows = [headers.map(esc).join(",")];
    state.applicants.forEach(function (a) {
      rows.push([
        a.id, a.createdAtDisplay || a.createdAtIso, a.status, a.name, trackLabel(a), a.phone, a.portfolio,
        a.cv ? location.origin + a.cv.url : "",
        (a.works || []).map(function (w) { return location.origin + w.url; }).join(" | "),
        a.note,
      ].map(esc).join(","));
    });
    var blob = new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    var link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "tawatur-applicants-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(link);
    link.click();
    setTimeout(function () { URL.revokeObjectURL(link.href); link.remove(); }, 500);
  });

  // ==================== BOOT ====================
  if (state.token) {
    apiFetch("/api/auth/verify")
      .then(function (r) {
        if (r.ok) enterApp();
        else logout("");
      })
      .catch(function () { logout(""); });
  }
})();
