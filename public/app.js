(function () {
  "use strict";

  var utils = window.TAWATUR_UTILS;
  var icons = window.TAWATUR_ICONS;
  var cats = window.TAWATUR_CATS;
  var socials = window.TAWATUR_SOCIALS;
  var currentFilter = "all";
  var currentWork = utils.cloneDefaults().work;

  // Header scroll & mobile menu
  var header = document.getElementById("header");
  function onScroll() { if (header) header.classList.toggle("scrolled", window.scrollY > 24); }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  var menuBtn = document.getElementById("menuBtn");
  var nav = document.getElementById("nav");
  function setMenu(open) {
    if (!nav || !header || !menuBtn) return;
    nav.classList.toggle("open", open);
    header.classList.toggle("menu-open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
    menuBtn.setAttribute("aria-label", open ? "إغلاق القائمة" : "فتح القائمة");
  }
  if (menuBtn && nav) {
    menuBtn.addEventListener("click", function () { setMenu(!nav.classList.contains("open")); });
    nav.addEventListener("click", function (e) { if (e.target.closest("a")) setMenu(false); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && nav.classList.contains("open")) { setMenu(false); menuBtn.focus(); }
    });
    document.addEventListener("click", function (e) {
      if (header && !header.contains(e.target)) setMenu(false);
    });
  }

  // Hero video autoplay helper
  var heroVideo = document.getElementById("heroVideo");
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  function setupHeroVideo() {
    if (!heroVideo) return;
    heroVideo.muted = true;
    heroVideo.defaultMuted = true;
    heroVideo.setAttribute("muted", "");
    heroVideo.playsInline = true;
    var tryPlay = function () {
      if (reduced.matches) { heroVideo.pause(); return; }
      var p = heroVideo.play();
      if (p && p.catch) p.catch(function () {});
    };
    if (reduced.matches) {
      heroVideo.removeAttribute("autoplay");
      heroVideo.pause();
    } else {
      tryPlay();
      heroVideo.addEventListener("loadeddata", tryPlay, { once: true });
      heroVideo.addEventListener("canplay", tryPlay, { once: true });
      ["touchstart", "click", "scroll"].forEach(function (ev) {
        window.addEventListener(ev, function once() {
          if (heroVideo.paused) tryPlay();
          window.removeEventListener(ev, once);
        }, { passive: true });
      });
      document.addEventListener("visibilitychange", function () { if (!document.hidden && heroVideo.paused) tryPlay(); });
    }
  }
  setupHeroVideo();

  // Showreel lightbox
  var reelBtn = document.getElementById("reelBtn");
  var reelDialog = document.getElementById("reelDialog");
  var reelVideo = document.getElementById("reelVideo");
  if (reelBtn && reelDialog && reelVideo) {
    reelBtn.addEventListener("click", function () {
      reelDialog.showModal();
      document.documentElement.style.overflow = "hidden";
      reelVideo.currentTime = 0;
      var p = reelVideo.play();
      if (p && p.catch) p.catch(function () {});
    });
    var reelClose = document.getElementById("reelClose");
    if (reelClose) reelClose.addEventListener("click", function () { reelDialog.close(); });
    reelDialog.addEventListener("click", function (e) { if (e.target === reelDialog) reelDialog.close(); });
    reelDialog.addEventListener("close", function () {
      reelVideo.pause();
      document.documentElement.style.overflow = "";
      reelBtn.focus();
    });
  }

  // Portfolio lightbox (supports real uploaded video, YouTube/Vimeo embed, full image, or sample notice)
  var workDialog = document.getElementById("workDialog");
  var workDialogStage = document.getElementById("workDialogStage");
  var workDialogTitle = document.getElementById("workDialogTitle");
  var workDialogCat = document.getElementById("workDialogCat");
  var workDialogClose = document.getElementById("workDialogClose");

  function openWorkItem(item) {
    if (!workDialog || !workDialogStage) return;
    workDialogTitle.textContent = item.title || "";
    workDialogCat.textContent = cats[item.category] || "";
    workDialogStage.textContent = "";

    if (item.videoUrl) {
      var parsed = utils.parseEmbedUrl(item.videoUrl);
      if (parsed && parsed.type === "iframe") {
        var wrap = document.createElement("div");
        wrap.className = "work-embed-wrap";
        var iframe = document.createElement("iframe");
        iframe.src = parsed.src;
        iframe.title = item.title || "فيديو العمل";
        iframe.setAttribute("allow", "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen");
        iframe.setAttribute("allowfullscreen", "");
        wrap.appendChild(iframe);
        workDialogStage.appendChild(wrap);
      } else if (parsed && parsed.type === "video") {
        var vid = document.createElement("video");
        vid.controls = true;
        vid.playsInline = true;
        vid.autoplay = true;
        vid.preload = "metadata";
        if (item.thumb) vid.poster = utils.safeUrl(item.thumb);
        vid.src = parsed.src;
        workDialogStage.appendChild(vid);
      }
    } else if (!item.isSample && item.thumb) {
      var img = document.createElement("img");
      img.src = utils.safeUrl(item.thumb);
      img.alt = item.title || "";
      img.className = "work-dialog-img";
      workDialogStage.appendChild(img);
    } else {
      var note = document.createElement("p");
      note.className = "work-dialog-sample";
      note.textContent = "هذا نموذج مؤقت، وسيُضاف العمل الفعلي هنا لاحقاً.";
      workDialogStage.appendChild(note);
    }

    if (item.description) {
      var dialogDesc = document.createElement("p");
      dialogDesc.className = "work-dialog-desc";
      dialogDesc.textContent = item.description;
      workDialogStage.appendChild(dialogDesc);
    }

    workDialog.showModal();
    document.documentElement.style.overflow = "hidden";
  }

  if (workDialog) {
    if (workDialogClose) workDialogClose.addEventListener("click", function () { workDialog.close(); });
    workDialog.addEventListener("click", function (e) { if (e.target === workDialog) workDialog.close(); });
    workDialog.addEventListener("close", function () {
      if (workDialogStage) {
        var vid = workDialogStage.querySelector("video");
        if (vid) vid.pause();
        workDialogStage.textContent = "";
      }
      document.documentElement.style.overflow = "";
    });
  }

  // Portfolio filters
  var filterBtns = document.querySelectorAll(".filter");
  function applyWorkFilter(f) {
    currentFilter = f;
    filterBtns.forEach(function (b) {
      b.classList.toggle("active", b.dataset.filter === f);
      b.setAttribute("aria-pressed", String(b.dataset.filter === f));
    });
    document.querySelectorAll("#workGrid .tile").forEach(function (t) {
      t.classList.toggle("hidden", f !== "all" && t.dataset.cat !== f);
    });
  }
  filterBtns.forEach(function (btn) {
    btn.addEventListener("click", function () { applyWorkFilter(btn.dataset.filter); });
  });

  // Delegate clicks on workGrid & service links
  var workGrid = document.getElementById("workGrid");
  if (workGrid) {
    workGrid.addEventListener("click", function (e) {
      var btn = e.target.closest(".tile-btn");
      if (!btn) return;
      var idx = Number(btn.dataset.idx);
      if (Number.isInteger(idx) && currentWork[idx]) {
        openWorkItem(currentWork[idx]);
      } else {
        openWorkItem({ title: btn.dataset.media || "نموذج مؤقت", category: btn.closest(".tile")?.dataset.cat || "video", isSample: true });
      }
    });
  }

  var form = document.querySelector('form[name="contact"]');
  var statusEl = document.getElementById("formStatus");

  document.addEventListener("click", function (e) {
    var link = e.target.closest("[data-service]");
    if (!link || !form) return;
    form.querySelectorAll('input[name="service"]').forEach(function (input) {
      input.checked = input.value === link.dataset.service;
    });
  });

  // Contact form submission: primary to /api/orders (Blobs) + backup to Netlify Forms
  if (form) {
    form.addEventListener("submit", function (e) {
      if (!window.fetch || location.protocol === "file:") return;
      e.preventDefault();
      var btn = form.querySelector('button[type="submit"]');
      var fd = new FormData(form);
      var payload = {
        service: String(fd.get("service") || ""),
        name: String(fd.get("name") || ""),
        contact: String(fd.get("contact") || ""),
        "event-date": String(fd.get("event-date") || ""),
        city: String(fd.get("city") || ""),
        message: String(fd.get("message") || ""),
        "bot-field": String(fd.get("bot-field") || ""),
      };

      btn.disabled = true;
      if (statusEl) {
        statusEl.classList.remove("error");
        statusEl.textContent = "جارٍ الإرسال…";
      }

      fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
        .then(function (res) {
          if (!res.ok) throw new Error(String(res.status));
          return res.json();
        })
        .then(function () {
          // Best-effort backup to Netlify Forms for email notifications
          try {
            var encoded = new URLSearchParams(fd).toString();
            fetch("/", {
              method: "POST",
              headers: { "Content-Type": "application/x-www-form-urlencoded" },
              body: encoded,
            }).catch(function () {});
          } catch (_) {}
          form.reset();
          if (statusEl) statusEl.textContent = "شكراً لك، وصلنا طلبك وسنتواصل معك قريباً.";
        })
        .catch(function (err) {
          if (statusEl) {
            statusEl.classList.add("error");
            statusEl.textContent = err && err.message === "429"
              ? "أرسلت عدة طلبات مؤخراً، يرجى المحاولة بعد قليل."
              : "تعذّر الإرسال، حاول مرة أخرى بعد قليل.";
          }
        })
        .finally(function () {
          btn.disabled = false;
        });
    });
  }

  // ==================== DYNAMIC RENDERING ====================
  function setText(selector, val) {
    if (typeof val !== "string") return;
    var el = document.querySelector(selector);
    if (el) el.textContent = val;
  }

  function mediaUrl(media, slot, fallback) {
    if (media && media[slot] && media[slot].url) {
      return media[slot].url + (media[slot].v ? "?v=" + media[slot].v : "");
    }
    return fallback;
  }

  function renderServices(list, media) {
    var grid = document.getElementById("svcGrid");
    if (!grid || !Array.isArray(list) || list.length === 0) return;
    grid.textContent = "";
    list.forEach(function (sv, idx) {
      var art = document.createElement("article");
      art.className = "svc" + (idx === 0 || sv.featured ? " svc-main" : "");
      if (sv.id) art.id = sv.id;

      var imgSrc = mediaUrl(media, "svc-" + idx, utils.safeUrl(sv.image) || "images/svc-events.webp");
      var img = document.createElement("img");
      img.src = imgSrc;
      img.alt = sv.title || "";
      img.loading = "lazy";
      img.decoding = "async";
      art.appendChild(img);

      var body = document.createElement("div");
      body.className = "svc-body";

      var iconWrap = document.createElement("span");
      iconWrap.className = "svc-icon";
      iconWrap.setAttribute("aria-hidden", "true");
      iconWrap.appendChild(icons.makeSvg(sv.icon || "camera"));
      body.appendChild(iconWrap);

      var h3 = document.createElement("h3");
      h3.textContent = sv.title || "";
      body.appendChild(h3);

      var p = document.createElement("p");
      p.textContent = sv.description || "";
      body.appendChild(p);

      if (Array.isArray(sv.items) && sv.items.length > 0) {
        var ul = document.createElement("ul");
        ul.className = "svc-items";
        sv.items.forEach(function (it) {
          var li = document.createElement("li");
          li.textContent = it;
          ul.appendChild(li);
        });
        body.appendChild(ul);
      }

      var a = document.createElement("a");
      a.href = "#contact";
      a.className = "svc-link";
      a.dataset.service = sv.orderValue || sv.title || "";
      a.textContent = (sv.ctaLabel || "اطلب الخدمة") + " ";
      var arrow = document.createElement("span");
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "←";
      a.appendChild(arrow);
      body.appendChild(a);

      art.appendChild(body);
      grid.appendChild(art);
    });

    // Sync service radio buttons in order form
    var optWrap = document.getElementById("serviceOptions");
    if (optWrap) {
      optWrap.textContent = "";
      var seen = {};
      list.forEach(function (sv) {
        var val = sv.orderValue || sv.title;
        if (!val || seen[val]) return;
        seen[val] = true;
        var label = document.createElement("label");
        var inp = document.createElement("input");
        inp.type = "radio";
        inp.name = "service";
        inp.value = val;
        inp.required = true;
        var span = document.createElement("span");
        span.textContent = val;
        label.appendChild(inp);
        label.appendChild(span);
        optWrap.appendChild(label);
      });
      if (!seen["أخرى"]) {
        var otherLabel = document.createElement("label");
        var otherInp = document.createElement("input");
        otherInp.type = "radio";
        otherInp.name = "service";
        otherInp.value = "أخرى";
        otherInp.required = true;
        var otherSpan = document.createElement("span");
        otherSpan.textContent = "أخرى";
        otherLabel.appendChild(otherInp);
        otherLabel.appendChild(otherSpan);
        optWrap.appendChild(otherLabel);
      }
    }
  }

  function renderWork(list) {
    var grid = document.getElementById("workGrid");
    if (!grid || !Array.isArray(list)) return;
    currentWork = list;
    grid.textContent = "";

    var anySample = list.some(function (w) { return w.isSample; });
    var noteEl = document.getElementById("workIntro");
    if (noteEl) {
      var introText = noteEl.textContent || "";
      if (!anySample && introText.indexOf("مؤقت") !== -1) {
        noteEl.style.display = "none";
      } else {
        noteEl.style.display = introText.trim() ? "" : "none";
      }
    }

    if (list.length === 0) {
      var empty = document.createElement("p");
      empty.className = "work-empty";
      empty.textContent = "سيتم إضافة الأعمال قريباً.";
      grid.appendChild(empty);
      return;
    }

    list.forEach(function (w, idx) {
      var art = document.createElement("article");
      art.className = "tile" + (idx === 0 ? " tile-lg" : "");
      art.dataset.cat = w.category || "video";

      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tile-btn";
      btn.dataset.idx = String(idx);
      btn.dataset.media = w.title || "";
      btn.setAttribute("aria-label", (w.title || "") + (w.isSample ? " (نموذج مؤقت)" : ""));

      var img = document.createElement("img");
      img.src = utils.safeUrl(w.thumb) || "images/work-video-1.webp";
      img.alt = w.title || "";
      img.loading = "lazy";
      img.decoding = "async";
      btn.appendChild(img);

      var play = document.createElement("span");
      play.className = "play";
      play.setAttribute("aria-hidden", "true");
      play.innerHTML = '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
      btn.appendChild(play);

      var cap = document.createElement("span");
      cap.className = "tile-cap";
      var catSpan = document.createElement("span");
      catSpan.className = "tile-cat";
      catSpan.textContent = cats[w.category] || "";
      var titleSpan = document.createElement("span");
      titleSpan.className = "tile-title";
      titleSpan.textContent = w.title || "";
      cap.appendChild(catSpan);
      cap.appendChild(titleSpan);
      btn.appendChild(cap);

      if (w.isSample) {
        var temp = document.createElement("span");
        temp.className = "temp";
        temp.textContent = "نموذج مؤقت";
        btn.appendChild(temp);
      }

      art.appendChild(btn);
      if (w.description) {
        art.classList.add("tile-has-desc");
        var desc = document.createElement("p");
        desc.className = "tile-desc";
        desc.id = "work-desc-" + idx;
        desc.textContent = w.description;
        art.appendChild(desc);
        btn.setAttribute("aria-describedby", desc.id);
      }
      grid.appendChild(art);
    });

    applyWorkFilter(currentFilter);
  }

  function renderBts(bts, media) {
    if (!bts) return;
    var aboutEl = document.getElementById("btsAbout");
    if (aboutEl) {
      aboutEl.textContent = bts.aboutText || "";
      aboutEl.style.display = bts.aboutText ? "" : "none";
    }

    var galleryEl = document.getElementById("btsGrid");
    if (galleryEl && Array.isArray(bts.gallery) && bts.gallery.length > 0) {
      galleryEl.textContent = "";
      bts.gallery.forEach(function (g, idx) {
        var fig = document.createElement("figure");
        fig.className = "bts-item" + (idx === 0 ? " bts-lg" : "");
        var img = document.createElement("img");
        img.src = mediaUrl(media, "bts-" + idx, utils.safeUrl(g.image) || "images/bts-crew.webp");
        img.alt = g.alt || g.caption || "";
        img.loading = "lazy";
        img.decoding = "async";
        fig.appendChild(img);
        var cap = document.createElement("figcaption");
        cap.textContent = g.caption || "";
        fig.appendChild(cap);
        galleryEl.appendChild(fig);
      });
    }

    var capsEl = document.getElementById("capsList");
    if (capsEl && Array.isArray(bts.capabilities) && bts.capabilities.length > 0) {
      capsEl.textContent = "";
      bts.capabilities.forEach(function (c) {
        var li = document.createElement("li");
        li.appendChild(icons.makeSvg(c.icon || "camera"));
        var sp = document.createElement("span");
        sp.textContent = c.label || "";
        li.appendChild(sp);
        capsEl.appendChild(li);
      });
    }
  }

  function renderSteps(steps) {
    var listEl = document.getElementById("stepsList");
    if (!listEl || !Array.isArray(steps) || steps.length === 0) return;
    listEl.textContent = "";
    steps.forEach(function (st, idx) {
      var li = document.createElement("li");
      var num = document.createElement("span");
      num.className = "step-num";
      num.textContent = String(idx + 1).padStart(2, "0");
      var h3 = document.createElement("h3");
      h3.textContent = st.title || "";
      var p = document.createElement("p");
      p.textContent = st.description || "";
      li.appendChild(num);
      li.appendChild(h3);
      li.appendChild(p);
      listEl.appendChild(li);
    });
  }

  function cleanPhone(p) {
    return String(p || "").replace(/[^\d+]/g, "");
  }

  function buildContactRow(label, text, href, external) {
    var div = document.createElement("div");
    var dt = document.createElement("dt");
    dt.textContent = label;
    var dd = document.createElement("dd");
    if (href) {
      var a = document.createElement("a");
      a.href = href;
      a.textContent = text;
      a.className = "contact-link";
      if (label === "رقم الجوال" || label === "واتساب") a.dir = "ltr";
      if (external) {
        a.target = "_blank";
        a.rel = "noopener noreferrer";
      }
      dd.appendChild(a);
    } else {
      dd.textContent = text;
    }
    div.appendChild(dt);
    div.appendChild(dd);
    return div;
  }

  function renderContact(contact) {
    if (!contact) return;
    var social = contact.social || {};
    var socialEntries = Object.keys(socials)
      .map(function (k) { return { key: k, label: socials[k], url: utils.safeUrl(social[k]) }; })
      .filter(function (s) { return Boolean(s.url); });

    var hasAny = Boolean(contact.phone || contact.email || contact.address || contact.whatsapp || socialEntries.length > 0);

    var contactDl = document.getElementById("contactList");
    var footerDl = document.getElementById("footerContact");

    if (!hasAny) return; // keep initial default layout if untouched

    if (contactDl) {
      contactDl.textContent = "";
      if (contact.phone) contactDl.appendChild(buildContactRow("رقم الجوال", contact.phone, "tel:" + cleanPhone(contact.phone), false));
      if (contact.whatsapp) {
        var waNum = cleanPhone(contact.whatsapp).replace(/^\+/, "");
        contactDl.appendChild(buildContactRow("واتساب", contact.whatsapp, "https://wa.me/" + waNum, true));
      }
      if (contact.email) contactDl.appendChild(buildContactRow("البريد الإلكتروني", contact.email, "mailto:" + contact.email, false));
      if (contact.address) contactDl.appendChild(buildContactRow("العنوان", contact.address, "", false));
      if (socialEntries.length > 0) {
        var sDiv = document.createElement("div");
        var sDt = document.createElement("dt");
        sDt.textContent = "حسابات التواصل الاجتماعي";
        var sDd = document.createElement("dd");
        var sWrap = document.createElement("div");
        sWrap.className = "social-links";
        socialEntries.forEach(function (item) {
          var a = document.createElement("a");
          a.href = item.url;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.className = "social-pill";
          a.textContent = item.label;
          sWrap.appendChild(a);
        });
        sDd.appendChild(sWrap);
        sDiv.appendChild(sDt);
        sDiv.appendChild(sDd);
        contactDl.appendChild(sDiv);
      }
    }

    if (footerDl) {
      footerDl.textContent = "";
      if (contact.phone) footerDl.appendChild(buildContactRow("رقم الجوال", contact.phone, "tel:" + cleanPhone(contact.phone), false));
      if (contact.whatsapp) {
        var waNum2 = cleanPhone(contact.whatsapp).replace(/^\+/, "");
        footerDl.appendChild(buildContactRow("واتساب", contact.whatsapp, "https://wa.me/" + waNum2, true));
      }
      if (contact.email) footerDl.appendChild(buildContactRow("البريد الإلكتروني", contact.email, "mailto:" + contact.email, false));
      if (contact.address) footerDl.appendChild(buildContactRow("العنوان", contact.address, "", false));
    }
  }

  function applyMediaSlots(media) {
    if (!media || typeof media !== "object") return;
    if (media["logo-ar-horizontal"] && media["logo-ar-horizontal"].url) {
      var hl = document.querySelector(".header .logo-img");
      if (hl) hl.src = mediaUrl(media, "logo-ar-horizontal", hl.src);
    }
    if (media["logo-ar"] && media["logo-ar"].url) {
      var heroLogo = document.querySelector(".hero-logo img");
      if (heroLogo) heroLogo.src = mediaUrl(media, "logo-ar", heroLogo.src);
    }
    if (media["logo-ar-light"] && media["logo-ar-light"].url) {
      var flAr = document.querySelector(".footer-logo-ar");
      if (flAr) flAr.src = mediaUrl(media, "logo-ar-light", flAr.src);
    }
    if (media["logo-en-light"] && media["logo-en-light"].url) {
      var flEn = document.querySelector(".footer-logo-en");
      if (flEn) flEn.src = mediaUrl(media, "logo-en-light", flEn.src);
    }
    if (media["logo-icon"] && media["logo-icon"].url) {
      var iconUrl = mediaUrl(media, "logo-icon", "");
      document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]').forEach(function (lnk) {
        lnk.setAttribute("href", iconUrl);
      });
    }
    if (media["showreel-poster"] && media["showreel-poster"].url) {
      var posterUrl = mediaUrl(media, "showreel-poster", "");
      if (heroVideo) heroVideo.poster = posterUrl;
      if (reelVideo) reelVideo.poster = posterUrl;
      var hm = document.querySelector(".hero-media");
      if (hm) hm.style.backgroundImage = 'url("' + posterUrl + '")';
    }
    if (media["showreel-video"] && media["showreel-video"].url) {
      var vidUrl = mediaUrl(media, "showreel-video", "");
      if (heroVideo) {
        var hs = heroVideo.querySelector("source");
        if (hs) hs.src = vidUrl;
        heroVideo.src = vidUrl;
        heroVideo.load();
        setupHeroVideo();
      }
      if (reelVideo) {
        var rs = reelVideo.querySelector("source");
        if (rs) rs.src = vidUrl;
        reelVideo.src = vidUrl;
        reelVideo.load();
      }
    }
  }

  function applyContent(data) {
    var content = data && data.content ? data.content : null;
    var media = data && data.media ? data.media : {};

    if (content) {
      if (content.seo) {
        if (content.seo.title) {
          document.title = content.seo.title;
          var ogT = document.querySelector('meta[property="og:title"]');
          if (ogT) ogT.setAttribute("content", content.seo.title);
        }
        if (content.seo.description) {
          var md = document.querySelector('meta[name="description"]');
          if (md) md.setAttribute("content", content.seo.description);
          var ogD = document.querySelector('meta[property="og:description"]');
          if (ogD) ogD.setAttribute("content", content.seo.description);
        }
      }
      if (content.hero) {
        if (content.hero.brandName) {
          document.querySelectorAll("[data-brand]").forEach(function (el) { el.textContent = content.hero.brandName; });
        }
        if (content.hero.brandNameEn) {
          document.querySelectorAll("[data-brand-en]").forEach(function (el) { el.textContent = content.hero.brandNameEn; });
        }
        if (content.hero.subtitle) setText("#heroLine", content.hero.subtitle);
        if (content.hero.ctaPrimary) setText("#heroCtaPrimary", content.hero.ctaPrimary);
        if (content.hero.ctaSecondary) setText("#heroCtaSecondary", content.hero.ctaSecondary);
        if (content.hero.ctaReel) setText("#heroCtaReelText", content.hero.ctaReel);
        if (content.hero.headerCta) setText("#headerCta", content.hero.headerCta);
      }
      if (content.sections) {
        if (content.sections.servicesTitle) setText("#services-title", content.sections.servicesTitle);
        if (typeof content.sections.servicesIntro === "string") setText("#servicesIntro", content.sections.servicesIntro);
        if (content.sections.workTitle) setText("#work-title", content.sections.workTitle);
        if (typeof content.sections.workIntro === "string") setText("#workIntro", content.sections.workIntro);
        if (content.sections.btsTitle) setText("#bts-title", content.sections.btsTitle);
        if (typeof content.sections.btsIntro === "string") setText("#btsIntro", content.sections.btsIntro);
        if (content.sections.processTitle) setText("#process-title", content.sections.processTitle);
        var pIntro = document.getElementById("processIntro");
        if (pIntro) {
          pIntro.textContent = content.sections.processIntro || "";
          pIntro.style.display = content.sections.processIntro ? "" : "none";
        }
        if (content.sections.contactTitle) setText("#contact-title", content.sections.contactTitle);
        if (typeof content.sections.contactIntro === "string") setText("#contactIntro", content.sections.contactIntro);
      }
      if (content.join && window.__TAWATUR_JOIN__) {
        window.__TAWATUR_JOIN__.setCopy(content.join);
      }
      if (Array.isArray(content.services) && content.services.length > 0) {
        renderServices(content.services, media);
      }
      if (Array.isArray(content.work)) {
        renderWork(content.work);
      }
      if (content.bts) {
        renderBts(content.bts, media);
      }
      if (Array.isArray(content.steps) && content.steps.length > 0) {
        renderSteps(content.steps);
      }
      if (content.contact) {
        renderContact(content.contact);
      }
      if (content.footer) {
        if (content.footer.tagline) setText("#footerTagline", content.footer.tagline);
        if (content.footer.copyright) setText("#footerBottom", content.footer.copyright);
      }
    } else if (media && Object.keys(media).length > 0) {
      // Even if content hasn't been customized yet, apply media slot overrides to service & BTS images
      var defs = utils.cloneDefaults();
      var hasSvcMedia = defs.services.some(function (_, i) { return Boolean(media["svc-" + i]); });
      if (hasSvcMedia) renderServices(defs.services, media);
      var hasBtsMedia = defs.bts.gallery.some(function (_, i) { return Boolean(media["bts-" + i]); });
      if (hasBtsMedia) renderBts(defs.bts, media);
    }

    applyMediaSlots(media);
  }

  var y = document.getElementById("year");
  if (y) y.textContent = String(new Date().getFullYear());

  var contentPromise = window.__TAWATUR_CONTENT_PROMISE__ ||
    (window.fetch && location.protocol !== "file:"
      ? fetch("/api/content", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      : Promise.resolve(null));

  contentPromise
    .then(function (data) {
      if (data) applyContent(data);
      window.__TAWATUR_CONTENT_DATA__ = data || null;
      window.__TAWATUR_CONTENT_DONE__ = true;
      if (data && data.content && data.content.join && window.__TAWATUR_JOIN__) {
        window.__TAWATUR_JOIN__.setCopy(data.content.join);
      }
    })
    .finally(function () {
      document.documentElement.classList.remove("tawatur-hydrating");
    });
})();
